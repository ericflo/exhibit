"""Records the narration of a film with Kokoro-82M (Apache 2.0), a voice that runs on any computer. A script for another voice can
look much the same, because the score has everything that it needs.

    node src/node/exhibit.js score programs/bus.exhibit score.json
    uv run --python 3.12 --with-requirements tools/narrate.txt tools/narrate.py score.json recordings af_heart
    node src/node/exhibit.js mix programs/bus.exhibit recordings/af_heart.json bus.m4a

This one writes a sound file for each sentence, and recordings/af_heart.json, a list that says what is in them and when each word is
said. The mix lays the sentences out in time, adds the music and the sounds, and writes bus.json with the times of the words.
Other speakers of a film get a voice by their name, as in af_heart ai=am_puck.
"""
import json, re, sys
from pathlib import Path

import soundfile as sf
import torch
from huggingface_hub import hf_hub_download
from kokoro import KModel, KPipeline

REPO, REV, RATE = "hexgrad/Kokoro-82M", "f3ff3571791e39611d31c381e3a41a3af07b4987", 24000


def fetch(name):
    return hf_hub_download(REPO, name, revision=REV, token=False)


def symbols(ipa):
    """ˈɛstɪmeɪts as the model writes it: ˈɛstɪmAts. It has one letter for each diphthong, and the stress stands before the vowel."""
    for a, b in (("eɪ", "A"), ("aɪ", "I"), ("aʊ", "W"), ("ɔɪ", "Y"), ("oʊ", "O"), ("tʃ", "ʧ"), ("dʒ", "ʤ"), ("g", "ɡ"), ("r", "ɹ"), ("ɝ", "ɜɹ"), ("ɚ", "əɹ"), ("ː", ""), (".", "")):
        ipa = ipa.replace(a, b)
    return re.sub(r"([ˈˌ])([^AIWYOəɪiʊuɛæɑɔʌɜᵊᵻˈˌ]*)", r"\2\1", ipa)


def written(line):
    """The words of a sentence as the model gets them, a piece of text for each word"""
    pieces = []
    for k, word in enumerate(line["words"]):
        how = line.get("say", {}).get(str(k), {})
        before, core, after = re.fullmatch(r"(\W*)(.*?)(\W*)", word, re.S).groups()
        pieces.append(f"{before}[{core}](/{symbols(how['ipa'])}/){after}" if "ipa" in how else how.get("text", word))
    return pieces


def read(pipe, pieces, voice, pace):
    """The sound of a sentence, and when each of its words begins and ends"""
    waves, heard, at = [], [], 0.0
    for part in pipe(" ".join(pieces), voice=voice, speed=pace):  # A long sentence comes in several parts.
        word = []
        for token in part.tokens:
            word.append(token)
            if token.whitespace or token is part.tokens[-1]:
                times = [at + t for x in word for t in (x.start_ts, x.end_ts) if t is not None]
                if re.search(r"\w", "".join(x.text for x in word)):
                    heard.append((min(times), max(times)))
                word = []
        waves.append(part.audio)
        at += len(part.audio) / RATE
    # A word of the film can be several words for the model, such as “two hundred”.
    counts = [len([w for w in re.sub(r"\[.*?\]\(.*?\)", "x", p).split() if re.search(r"\w", w)]) for p in pieces]
    if sum(counts) != len(heard):
        sys.exit(f"The model says {len(heard)} words, and {sum(counts)} are written: {' '.join(pieces)}")
    rest = iter(heard)
    words = [[next(rest) for _ in range(n)] for n in counts]
    return torch.cat(waves).numpy(), [[round(w[0][0], 3), round(w[-1][1], 3)] for w in words]


def main():
    if len(sys.argv) < 4:
        sys.exit(__doc__)
    score, out, name, *others = sys.argv[1:]
    score, out, others = json.loads(Path(score).read_text()), Path(out), dict(x.split("=") for x in others)
    out.mkdir(parents=True, exist_ok=True)
    torch.manual_seed(0)
    model = KModel(repo_id=REPO, config=fetch("config.json"), model=fetch("kokoro-v1_0.pth")).eval()
    pipes = {v[0]: KPipeline(lang_code=v[0], repo_id=REPO, model=model) for v in (name, *others.values())}
    recordings = []
    for i, line in enumerate(score["lines"]):
        if not line["words"]:
            continue  # The film begins with a pause.
        voice, how = others.get(line["speaker"], name), {**score["speakers"][line["speaker"]], **line}
        pack = torch.load(fetch(f"voices/{voice}.pt"), weights_only=True)
        sound, words = read(pipes[voice[0]], written(line), pack, how.get("pace", 1))
        file = f"{voice}-{i}.wav"
        sf.write(out / file, sound, RATE)
        recordings.append({"file": file, "lines": [i, i], "words": [[w, *t] for w, t in zip(line["words"], words)]})
        print(" ".join(line["words"]))
    (out / f"{name}.json").write_text(json.dumps({"voice": f"Kokoro-82M {name}", "recordings": recordings}, ensure_ascii=False))


main()
