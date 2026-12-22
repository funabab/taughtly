"""
The video's music, composed for it and made from nothing but this file: no samples, loops or
models. Run `python3 compose.py <out.wav> [variant]` with NumPy installed.

Calm, minimal electronic in D major at 100 bpm: warm pads, a soft sub bass, a plucked arpeggio
with an echo, and a few high bells, in a made-up room. It is timed to the film: a quiet start,
a lift on the title card, a steady pulse under the product, and a resolve on the end card.
"""

import sys
import wave

import numpy as np

RATE = 48000
BPM = 100
BEAT = 60 / BPM
BAR = 4 * BEAT
LENGTH = 128.0  # the film is 126.4 s; the tail is faded in the edit
VARIANT = sys.argv[2] if len(sys.argv) > 2 else "pulse"

rng = np.random.default_rng(7)  # the same music every time
n = int(LENGTH * RATE)
t = np.arange(n) / RATE


def hz(midi):
    return 440.0 * 2 ** ((midi - 69) / 12)


# The chords, one per two bars: Dmaj9, Bm9, Gmaj9 (#11), Asus4 to A.
D, B, G, A = 50, 47, 43, 45
CHORDS = [
    [D, D + 7, D + 11, D + 14, D + 16],
    [B, B + 7, B + 10, B + 14, B + 17],
    [G, G + 7, G + 11, G + 14, G + 18],
    [A, A + 7, A + 12, A + 14, A + 17],
]
ROOTS = [D - 12, B - 12, G - 12, A - 12]
SPAN = 2 * BAR


def chord_at(time):
    return int(time // SPAN) % len(CHORDS)


def envelope(length, attack, release):
    """Rises over `attack` seconds and falls over `release`, as a smooth curve."""
    count = int(length * RATE)
    env = np.ones(count)
    a = max(1, int(attack * RATE))
    r = max(1, int(release * RATE))
    env[:a] = np.sin(np.linspace(0, np.pi / 2, a)) ** 2
    env[-r:] *= np.cos(np.linspace(0, np.pi / 2, r)) ** 2
    return env


def tone(freq, length, harmonics, tilt, detune=0.0, phase=None):
    """A band-limited saw-like tone: harmonics fall off by `tilt`, nothing above 9 kHz."""
    count = int(length * RATE)
    time = np.arange(count) / RATE
    out = np.zeros(count)
    start = rng.uniform(0, 2 * np.pi) if phase is None else phase
    for h in range(1, harmonics + 1):
        f = freq * h * (1 + detune)
        if f > 9000:
            break
        out += np.sin(2 * np.pi * f * time + start * h) / h**tilt
    return out


def place(track, sound, at):
    i = int(at * RATE)
    if i < 0:
        sound, i = sound[-i:], 0
    j = min(len(track), i + len(sound))
    if j > i:
        track[i:j] += sound[: j - i]


left = np.zeros(n)
right = np.zeros(n)


def add(sound, at, pan=0.0, gain=1.0):
    """Puts a mono sound in the stereo field: pan from -1 (left) to 1 (right)."""
    place(left, sound * gain * np.cos((pan + 1) * np.pi / 4), at)
    place(right, sound * gain * np.sin((pan + 1) * np.pi / 4), at)


# Where the film changes. Seconds in the film.
TITLE = 21.2
BODY = 25.6
END = 117.6

# Pads: every chord note as three slightly detuned voices, spread wide, overlapping the next chord.
for k in range(int(LENGTH // SPAN) + 1):
    at = k * SPAN
    chord = CHORDS[k % 4]
    length = SPAN + 2.0
    # Brighter in the middle of the film, darker at the start and the end.
    bright = 2.1 if at < TITLE - 2 or at > END else 1.8
    for v, note in enumerate(chord):
        for d, pan in ((-0.0035, -0.7), (0.0, 0.0), (0.0035, 0.7)):
            s = tone(hz(note), length, 16, bright, detune=d)
            s *= envelope(length, 1.6, 2.2)
            add(s, at - 0.4, pan=pan * (0.6 + 0.1 * v), gain=0.035)

# Sub bass: a soft sine on the root, from the first chord.
for k in range(int(LENGTH // SPAN) + 1):
    at = k * SPAN
    length = SPAN + 0.6
    s = tone(hz(ROOTS[k % 4]), length, 2, 2.0, phase=0) * envelope(length, 0.5, 0.9)
    add(s, at, gain=0.22 if at >= 6 else 0.22 * at / 6)

# The arpeggio: soft plucks on eighth notes from the title on, up and down the chord.
ORDER = [0, 2, 3, 4, 3, 2, 1, 2]
step = BEAT / 2
for i in range(int((END + 4 * BAR - TITLE) / step)):
    at = TITLE + i * step
    if at >= LENGTH - 1:
        break
    chord = CHORDS[chord_at(at)]
    note = chord[ORDER[i % 8]] + 12
    pluck_len = 1.2
    s = tone(hz(note), pluck_len, 12, 1.4)
    decay = np.exp(-np.arange(len(s)) / RATE / 0.22)
    s *= decay * envelope(pluck_len, 0.004, 0.05)
    # Accent on the beat, softer in between; quieter while it fades in over two bars.
    gain = 0.16 * (1.0 if i % 2 == 0 else 0.7) * min(1.0, (at - TITLE) / (2 * BAR))
    if VARIANT == "air" and at > BODY:
        gain *= 0.6
    add(s, at, pan=0.35 * np.sin(i * 0.7), gain=gain)
    # A dotted-eighth echo, panned the other way.
    add(s * 0.5, at + 0.75 * BEAT, pan=-0.45 * np.sin(i * 0.7), gain=gain)
    add(s * 0.25, at + 1.5 * BEAT, pan=0.45 * np.sin(i * 0.7), gain=gain)

# Bells: high soft notes on the title and the end card, and now and then in between.
BELLS = [(TITLE, 0), (TITLE + BEAT * 1.5, 2), (TITLE + BEAT * 3, 4), (END, 0), (END + BEAT * 2, 4),
         (END + BEAT * 4, 3), (END + BEAT * 8, 0)]
BELLS += [(BODY + k * 4 * SPAN, 4) for k in range(1, 6)]
for at, index in BELLS:
    note = CHORDS[chord_at(at)][index] + 24
    length = 4.0
    s = (tone(hz(note), length, 1, 1, phase=0) + 0.25 * tone(hz(note) * 2.76, length, 1, 1, phase=0))
    s *= np.exp(-np.arange(len(s)) / RATE / 1.1) * envelope(length, 0.003, 0.3)
    add(s, at, pan=rng.uniform(-0.5, 0.5), gain=0.1)

# A gentle pulse under the product: the pads breathe on each beat, as if pushed by a soft kick.
if VARIANT == "pulse":
    beat_phase = ((t - BODY) % BEAT) / BEAT
    duck = 1 - 0.22 * np.exp(-beat_phase * 6)
    duck = np.where((t > BODY) & (t < END), duck, 1.0)
    left *= duck
    right *= duck


def reverb(signal, seconds, seed):
    """A made-up room: decaying noise, darker as it fades, applied by FFT."""
    count = int(seconds * RATE)
    local = np.random.default_rng(seed)
    ir = local.standard_normal(count) * np.exp(-np.arange(count) / RATE / (seconds / 5))
    # Darken the tail: a running average whose window grows along it.
    ir = np.convolve(ir, np.ones(24) / 24, mode="same")
    ir[0] = 0
    size = 1 << int(np.ceil(np.log2(len(signal) + count)))
    out = np.fft.irfft(np.fft.rfft(signal, size) * np.fft.rfft(ir, size), size)[: len(signal)]
    return out / np.max(np.abs(ir)) / 40


wet_l = reverb(left, 4.5, 1)
wet_r = reverb(right, 4.5, 2)
left = left + wet_l * 0.9
right = right + wet_r * 0.9

# Fade in over the first 3 s; the edit fades the end.
fade = np.clip(t / 3.0, 0, 1) ** 2
left *= fade
right *= fade

mix = np.stack([left, right], axis=1)
mix /= np.max(np.abs(mix)) / 0.89
mix = np.tanh(mix * 1.1) / np.tanh(1.1)  # a soft limit on the loudest moments

with wave.open(sys.argv[1], "wb") as out:
    out.setnchannels(2)
    out.setsampwidth(2)
    out.setframerate(RATE)
    out.writeframes((mix * 32767).astype("<i2").tobytes())
print(f"Wrote {sys.argv[1]}: {LENGTH} s, {VARIANT}")
