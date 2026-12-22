"""Speaks a clip's narration with Kokoro-82M, on this computer, and writes its captions.

Usage: python narrate.py <name> [voice]

Reads `narration` from clips/<name>.json: pairs of [second, words]. Writes
renders/<name>-voice.wav, the whole voice track laid out at those seconds, and
../../apps/web/public/clips/<name>.vtt, one cue per line, timed to the speech.

Model: hexgrad/Kokoro-82M (Apache-2.0), stock voice af_heart by default. Nothing is sent to a
cloud service; the weights are downloaded once from Hugging Face. See README.md for setup.
"""

import json
import sys
from pathlib import Path

import numpy as np
import soundfile as sf
from kokoro import KPipeline

RATE = 24000
# A line must finish this long before the next one starts.
GAP = 0.25

here = Path(__file__).parent
name = sys.argv[1]
voice = sys.argv[2] if len(sys.argv) > 2 else "af_heart"
clip = json.loads((here / "clips" / f"{name}.json").read_text())
lines = clip["narration"]
length = max(shot["to"] for shot in clip["shots"])

pipeline = KPipeline(lang_code="a", repo_id="hexgrad/Kokoro-82M")


def speak(text: str, speed: float) -> np.ndarray:
    return np.concatenate([audio for _, _, audio in pipeline(text, voice=voice, speed=speed)])


track = np.zeros(int(length * RATE), dtype=np.float32)
cues = []
problems = []
for index, (start, text) in enumerate(lines):
    until = lines[index + 1][0] - GAP if index + 1 < len(lines) else length - 0.5
    # Speak a little faster rather than run into the next line, but never faster than 1.15.
    for speed in (1.0, 1.08, 1.15):
        audio = speak(text, speed)
        if start + len(audio) / RATE <= until:
            break
    end = start + len(audio) / RATE
    if end > until:
        problems.append(f"Line {index + 1} ends at {end:.2f} s, after {until:.2f} s: shorten it.")
    at = int(start * RATE)
    track[at : at + len(audio)] += audio[: len(track) - at]
    cues.append((start, end, text))
    print(f"{start:6.2f}-{end:6.2f} s at {speed}: {text}")


def stamp(seconds: float) -> str:
    minutes, rest = divmod(seconds, 60)
    return f"00:{int(minutes):02d}:{rest:06.3f}"


(here / "renders").mkdir(exist_ok=True)
sf.write(here / "renders" / f"{name}-voice.wav", track, RATE)
vtt = ["WEBVTT", ""]
for number, (start, end, text) in enumerate(cues, 1):
    after = cues[number][0] if number < len(cues) else length
    vtt += [str(number), f"{stamp(start)} --> {stamp(min(end + 0.3, after))}", text, ""]
(here / ".." / ".." / "apps" / "web" / "public" / "clips" / f"{name}.vtt").write_text("\n".join(vtt))
for problem in problems:
    print(f"Fix: {problem}", file=sys.stderr)
sys.exit(1 if problems else 0)
