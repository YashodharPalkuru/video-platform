"""Singing reader for vp notes: the pitch and loudness of a voice every 16 ms, as JSON on stdout.
What note each moment is (Sa, the scale, where a note starts) is worked out in TypeScript (src/notes/read.ts), where it is tested.
Usage: notes.py WAV   (16 kHz, mono; src/notes/run.ts makes it from the recording)
"""
import json, sys, wave
import numpy as np
from swift_f0 import SwiftF0

with wave.open(sys.argv[1]) as w:
    rate = w.getframerate()
    y = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768
# 65 Hz (a low male Sa, an octave down) to 1100 Hz (a high female Pa, an octave up)
r = SwiftF0().detect(y, rate, fmin=65, fmax=1100)
print(json.dumps({
    'duration': round(len(y) / rate, 3),
    'step': round(float(r.timestamps[1] - r.timestamps[0]), 5) if len(r.timestamps) > 1 else 0.016,
    'start': round(float(r.timestamps[0]), 5) if len(r.timestamps) else 0,
    'hz': [round(float(v), 1) for v in r.pitch_hz],
    'sure': [round(float(v), 2) for v in r.confidence],
    'db': [round(float(max(v, -99)), 1) for v in r.loudness_db],
}))
