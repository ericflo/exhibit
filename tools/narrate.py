"""Records the narration of a film, with the time of each word.

    node src/node/exhibit.js score programs/bus.exhibit bus.score.json
    uv run --python 3.12 --with-requirements tools/narrate.txt tools/narrate.py bus.score.json out/bus --voice af_heart

Writes out/bus.m4a and out/bus.json, which belong in src/voice, and out/bus.wav. The voice is Kokoro-82M (Apache 2.0),
which runs locally. A pause in the film is silence in the recording. If a picture is still moving at the end of its
sentence, the recording waits for it.
"""
import argparse, json, re, subprocess
from pathlib import Path

import numpy as np
import soundfile as sf
import torch
from huggingface_hub import hf_hub_download
from kokoro import KModel, KPipeline

REPO, REV, RATE = "hexgrad/Kokoro-82M", "f3ff3571791e39611d31c381e3a41a3af07b4987", 24000


def fetch(name):
    return hf_hub_download(REPO, name, revision=REV, token=False)


LOUD = -16  # LUFS, so that all films are equally loud


def ffmpeg(*args):
    return subprocess.run(["ffmpeg", "-nostdin", "-hide_banner", "-y", *args], capture_output=True, text=True, check=True).stderr


def encode(wav):
    """Makes the recording as loud as the others. The limiter only works on the loudest moments."""
    gain = 0.0
    chain = lambda: f"volume={gain:.2f}dB,aresample=96000,alimiter=limit=0.8:attack=2:release=80:level=0,aresample={RATE}"
    for _ in range(4):
        said = ffmpeg("-i", str(wav), "-af", chain() + ",ebur128", "-f", "null", "-")
        gain += LOUD - float(said[said.rindex("Summary:"):].split("I:")[1].split()[0])
    ffmpeg("-i", str(wav), "-af", chain(), "-c:a", "aac", "-b:a", "56k", "-movflags", "+faststart", str(wav.with_suffix(".m4a")))


def symbols(ipa):
    """ˈɛstɪmeɪts as the model writes it: ˈɛstɪmAts. It has one letter for each diphthong, and the stress stands before the vowel."""
    for a, b in (("eɪ", "A"), ("aɪ", "I"), ("aʊ", "W"), ("ɔɪ", "Y"), ("oʊ", "O"), ("tʃ", "ʧ"), ("dʒ", "ʤ"), ("g", "ɡ"), ("r", "ɹ"), ("ɝ", "ɜɹ"), ("ɚ", "əɹ"), ("ː", ""), (".", "")):
        ipa = ipa.replace(a, b)
    return re.sub(r"([ˈˌ])([^AIWYOəɪiʊuɛæɑɔʌɜᵊᵻˈˌ]*)", r"\2\1", ipa)


def spoken_form(line):
    """The words of a line as the model gets them, a piece of text for each word"""
    out = []
    for k, word in enumerate(line["words"]):
        how = line.get("say", {}).get(str(k), {})
        before, core, after = re.fullmatch(r"(\W*)(.*?)(\W*)", word, re.S).groups()
        out.append(f"{before}[{core}](/{symbols(how['ipa'])}/){after}" if "ipa" in how else how.get("text", word))
    return out


def main():
    a = argparse.ArgumentParser()
    a.add_argument("score")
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
    script = json.loads(Path(a.score).read_text())["lines"]
    for shot in script:
        pieces = spoken_form(shot)
        line = " ".join(pieces)
        words, spoken, at = [], [], 0.15 if line else 0.0  # A film that begins with a pause has an empty first line.
        spoken.append(np.zeros(int(at * RATE), np.float32))
        for r in pipe(line, voice=pack, speed=a.speed) if line else []:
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
        spoken.append(np.zeros(int((a.gap * bool(line) + shot["pause"]) * RATE), np.float32))
        wave = np.concatenate(spoken)
        # A word of the line can be several words for the model, such as “two hundred”.
        times, k = [], 0
        for p in pieces:
            n = len([x for x in re.sub(r"\[.*?\]\(.*?\)", "x", p).split() if re.search(r"\w", x)])
            part = words[k : k + n]
            k += n
            times.append([round(part[0][1], 3), round(part[-1][2], 3)] if part else None)
        if k != len(words):
            raise SystemExit(f"{k} words written but {len(words)} heard: {line} / {[w[0] for w in words]}")
        shots.append({"words": times})
        sound.append(wave)
    # A picture stays until the next one, so a long movement goes on during the words that follow.
    for i, shot in enumerate(script):
        need = max([(shots[i]["words"][k][0] if k is not None else 0.3) + t + 0.4 for k, t in shot["moves"]], default=0)
        j, have = i, len(sound[i])
        while j + 1 < len(script) and not script[j + 1]["shows"]:
            j += 1
            have += len(sound[j])
        if need * RATE > have:
            sound[j] = np.concatenate([sound[j], np.zeros(int(need * RATE - have), np.float32)])
    clock = 0.0
    for shot, take, wave in zip(script, shots, sound):
        take["dur"] = round(len(wave) / RATE, 3)
        print(f"{clock:6.2f}s  {' '.join(shot['words'])}")
        clock += len(wave) / RATE
    sound = np.concatenate(sound)
    sound = sound / np.abs(sound).max() * 0.89
    out = Path(a.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    sf.write(out.with_suffix(".wav"), sound, RATE)
    encode(out.with_suffix(".wav"))
    out.with_suffix(".json").write_text(json.dumps({"voice": f"Kokoro-82M {a.voice}", "lines": [" ".join(s["words"]) for s in script], "shots": shots}, separators=(",", ":")))


main()
