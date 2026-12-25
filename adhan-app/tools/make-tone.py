"""Synthesise public/audio/tone.mp3, a soft flute-like tone, as a WAV: make-tone.py <out.wav>"""

import math
import struct
import sys
import wave

RATE = 44100
NOTES = [
    (293.66, 0, 3.2), (349.23, 2.4, 2.6), (329.63, 4.4, 2.4), (293.66, 6.2, 3.4),
    (220.0, 9.0, 4.6), (293.66, 9.0, 4.6),
]  # fmt: skip

samples = [0.0] * (15 * RATE)
for pitch, start, length in NOTES:
    phase = 0.0
    for i in range(int(length * RATE)):
        t = i / RATE
        envelope = min(1, t / 0.35) * min(1, (length - t) / 0.9)
        phase += (
            2
            * math.pi
            * pitch
            * (1 + 0.004 * math.sin(28.9 * t) * min(1, t / 1.2))
            / RATE
        )
        wave_form = (
            math.sin(phase) + 0.22 * math.sin(2 * phase) + 0.07 * math.sin(3 * phase)
        )
        samples[int(start * RATE) + i] += envelope * wave_form
echo = int(0.31 * RATE)
for i in range(echo, len(samples)):
    samples[i] += 0.25 * samples[i - echo]

peak = max(map(abs, samples))
with wave.open(sys.argv[1], "wb") as out:
    out.setnchannels(1)
    out.setsampwidth(2)
    out.setframerate(RATE)
    out.writeframes(b"".join(struct.pack("<h", int(x / peak * 26000)) for x in samples))
