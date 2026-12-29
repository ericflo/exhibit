"""Records the narration of a film, with the time of each word.

    node tools/lines.mjs programs/bus.exhibit > lines.json
    uv run --python 3.12 --with-requirements tools/narrate.txt tools/narrate.py lines.json out/bus --voice af_heart

Writes out/bus.wav and out/bus.json. The voice is Kokoro-82M (Apache 2.0), which runs locally.
If a picture is still moving at the end of its sentence, the recording has a pause there.
"""
import argparse, json, re
from pathlib import Path

import numpy as np
import soundfile as sf
import torch
from huggingface_hub import hf_hub_download
from kokoro import KModel, KPipeline

REPO, REV, RATE = "hexgrad/Kokoro-82M", "f3ff3571791e39611d31c381e3a41a3af07b4987", 24000


def fetch(name):
    return hf_hub_download(REPO, name, revision=REV, token=False)


def main():
    a = argparse.ArgumentParser()
    a.add_argument("lines")
    a.add_argument("out")
    a.add_argument("--voice", default="af_heart")
    a.add_argument("--speed", type=float, default=1.0)
    a.add_argument("--gap", type=float, default=0.55, help="silence after each line, in seconds")
    a = a.parse_args()
    model = KModel(repo_id=REPO, config=fetch("config.json"), model=fetch("kokoro-v1_0.pth")).eval()
    pipe = KPipeline(lang_code=a.voice[0], repo_id=REPO, model=model)
    pack = torch.load(fetch(f"voices/{a.voice}.pt"), map_location="cpu", weights_only=True)
    torch.manual_seed(0)
    sound, shots = [], []
    script = json.loads(Path(a.lines).read_text())
    for shot in script:
        line = shot["say"]
        words, spoken, at = [], [], 0.15
        spoken.append(np.zeros(int(at * RATE), np.float32))
        for r in pipe(line, voice=pack, speed=a.speed):
            word, start, end = "", None, None
            for t in r.tokens:
                word += t.text
                if t.start_ts is not None and start is None:
                    start = t.start_ts
                if t.end_ts is not None:
                    end = t.end_ts
                if t.whitespace:
                    if re.search(r"\w", word):
                        words.append([word, at + (start or 0), at + (end or 0)])
                    word, start, end = "", None, None
            if re.search(r"\w", word):
                words.append([word, at + (start or 0), at + (end or 0)])
            wave = r.audio.numpy()
            spoken.append(wave)
            at += len(wave) / RATE
        spoken.append(np.zeros(int(a.gap * RATE), np.float32))
        wave = np.concatenate(spoken)
        said = [w for w in line.split() if re.search(r"\w", w)]
        if len(said) != len(words):
            raise SystemExit(f"{len(said)} words written but {len(words)} heard: {said} / {[w[0] for w in words]}")
        shots.append({"words": [[round(s, 3), round(e, 3)] for _, s, e in words]})
        sound.append(wave)
    # A picture stays until the next one, so a long movement goes on during the words that follow.
    for i, shot in enumerate(script):
        need = max([(shots[i]["words"][k][0] if k is not None else 0.3) + t + 0.4 for k, t in shot["waits"]], default=0)
        j, have = i, len(sound[i])
        while j + 1 < len(script) and not script[j + 1]["shows"]:
            j += 1
            have += len(sound[j])
        if need * RATE > have:
            sound[j] = np.concatenate([sound[j], np.zeros(int(need * RATE - have), np.float32)])
    clock = 0.0
    for shot, take, wave in zip(script, shots, sound):
        take["dur"] = round(len(wave) / RATE, 3)
        print(f"{clock:6.2f}s  {shot['say']}")
        clock += len(wave) / RATE
    sound = np.concatenate(sound)
    sound = sound / np.abs(sound).max() * 0.89
    out = Path(a.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    sf.write(out.with_suffix(".wav"), sound, RATE)
    out.with_suffix(".json").write_text(json.dumps({"voice": f"Kokoro-82M {a.voice}", "lines": [s["say"] for s in script], "shots": shots}))


main()
