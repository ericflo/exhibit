#!/usr/bin/env python3
"""Puts a snapshot of the source into dist/_source, so that each revision of the site can be restored."""
import gzip
import hashlib
import io
import json
import os
from pathlib import Path
import re
import shutil
import tarfile
import tempfile

ROOT = Path(__file__).resolve().parents[1]
CONFIG = json.loads((ROOT / 'neuralcolumn-source.json').read_text())
OUTPUT = ROOT / CONFIG['outputDirectory']
SKIP = {'node_modules', '.git', '.hg', '.svn', '__pycache__', '_source',
        'test-results', 'playwright-report', 'coverage', '.cache'}
SAFE_DOTFILES = {'.gitignore', '.woodpecker.yaml'}
SECRETS = re.compile(rb'(?:nca_|nck_|sk-or-v1-|sk-proj-)[A-Za-z0-9_-]{20,}|'
                     rb'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----')
BEGIN = '# BEGIN NeuralColumn source convention v1'
END = '# END NeuralColumn source convention v1'
RULES = '''/_source/*
  X-Robots-Tag: noindex, nofollow, noarchive
  Cache-Control: no-cache
  Content-Type: application/octet-stream
  Content-Disposition: attachment
  Content-Security-Policy: sandbox
/AGENTS.md
  X-Robots-Tag: noindex, nofollow, noarchive
  Cache-Control: no-cache
  Content-Type: text/plain; charset=utf-8
'''

def digest(data):
    return hashlib.sha256(data).hexdigest()

def excluded(relative):
    return (any(p in SKIP for p in relative.parts)
            or any(p.startswith('.') and p not in SAFE_DOTFILES for p in relative.parts)
            or relative.name.endswith(('.log', '.pyc')))

def collect(path):
    relative = path.relative_to(ROOT)
    if excluded(relative):
        return
    if path.is_symlink():
        raise SystemExit(f'Source symlink must be made self-contained: {relative}')
    if path.is_dir():
        for child in sorted(path.iterdir()):
            yield from collect(child)
    elif path.is_file():
        data = path.read_bytes()
        if SECRETS.search(data):
            raise SystemExit(f'Possible credential in {relative}; remove it before packaging.')
        yield relative.as_posix(), data, 0o755 if path.stat().st_mode & 0o111 else 0o644
    else:
        raise SystemExit(f'Missing source input: {relative}')

def main():
    if not (OUTPUT / 'index.html').is_file():
        raise SystemExit('Build the application before packaging its source.')
    # These headers only apply to the source files. The site's own rules stay as they are.
    headers = OUTPUT / '_headers'
    original = headers.read_text() if headers.exists() else ''
    base = re.sub(r'\n?' + re.escape(BEGIN) + r'.*?' + re.escape(END) + r'\n?',
                  '', original, flags=re.S)
    headers.write_text(base.rstrip() + '\n\n' + BEGIN + '\n' + RULES + END + '\n')
    shutil.copyfile(ROOT / 'AGENTS.md', OUTPUT / 'AGENTS.md')

    files = {}
    for name in CONFIG['include']:
        path = ROOT / name
        if Path(name).is_absolute() or '..' in Path(name).parts:
            raise SystemExit(f'Invalid source input: {name}')
        for relative, data, mode in collect(path):
            files[relative] = (data, mode)
    # Every local dependency must also be in this snapshot.
    package = json.loads(files['package.json'][0])
    for group in ['dependencies', 'devDependencies', 'optionalDependencies']:
        for name, spec in package.get(group, {}).items():
            if spec.startswith('file:'):
                dependency = spec[5:].removeprefix('./').rstrip('/')
                if '..' in Path(dependency).parts or not any(
                        p == dependency or p.startswith(dependency + '/') for p in files):
                    raise SystemExit(f'Local dependency is not packaged: {name}')

    # Stage outside the project so neither retries nor a snapshot can include itself.
    with tempfile.TemporaryDirectory(prefix='neuralcolumn-source-') as temp:
        stage = Path(temp)
        inventory = []
        for relative, (data, mode) in sorted(files.items()):
            # NeuralColumn rejects dotfiles. They still live, unchanged, in project.tar.gz.
            hosted = None if any(p.startswith('.') for p in Path(relative).parts) else relative
            if hosted:
                if hosted in {'manifest.json', 'project.tar.gz', 'CONVENTION.md'}:
                    raise SystemExit(f'Reserved source filename: {hosted}')
                target = stage / hosted
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(data)
            inventory.append({'path': relative, 'sha256': digest(data), 'size': len(data),
                              'mode': oct(mode), 'hostedPath': '_source/' + hosted if hosted else None})
        archive = stage / 'project.tar.gz'
        with archive.open('wb') as raw:
            with gzip.GzipFile(fileobj=raw, mode='wb', filename='', mtime=0) as zipped:
                with tarfile.open(fileobj=zipped, mode='w', format=tarfile.PAX_FORMAT) as tar:
                    for relative, (data, mode) in sorted(files.items()):
                        info = tarfile.TarInfo(relative)
                        info.size, info.mode, info.mtime = len(data), mode, 0
                        tar.addfile(info, io.BytesIO(data))
        shutil.copyfile(ROOT / 'SOURCE.md', stage / 'CONVENTION.md')
        artifacts = []
        for path in sorted(OUTPUT.rglob('*')):
            if not path.is_file() or '_source' in path.relative_to(OUTPUT).parts:
                continue
            data = path.read_bytes()
            artifacts.append({'path': path.relative_to(OUTPUT).as_posix(),
                              'sha256': digest(data), 'size': len(data)})
        manifest = {
            'convention': 'neuralcolumn-source', 'version': 1,
            'site': CONFIG['site'], 'outputDirectory': CONFIG['outputDirectory'],
            'install': 'npm ci', 'build': 'npm run build', 'deploy': 'npm run deploy',
            'archive': {'path': '_source/project.tar.gz', 'sha256': digest(archive.read_bytes())},
            'files': inventory, 'artifacts': artifacts,
        }
        (stage / 'manifest.json').write_text(json.dumps(manifest, indent=2) + '\n')
        # Swap only after the entire snapshot and its inventory exist.
        previous = OUTPUT / '_source'
        shutil.rmtree(previous, ignore_errors=True)
        shutil.copytree(stage, previous)
    print(f'Packaged {len(files)} source files in {CONFIG["outputDirectory"]}/_source/')

if __name__ == '__main__':
    main()
