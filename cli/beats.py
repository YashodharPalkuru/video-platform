"""Beat finder for vp beats: raw beat, onset and loudness times of one audio file, as JSON on stdout.
The even-grid fit, downbeats and snapping are done in TypeScript (src/beats/grid.ts), where they are tested.
Usage: beats.py AUDIO
"""
import json, sys
import numpy as np
import librosa

path = sys.argv[1]
y, sr = librosa.load(path, sr=22050, mono=True)
dur = float(len(y) / sr)
onset_env = librosa.onset.onset_strength(y=y, sr=sr)
tempo, beats = librosa.beat.beat_track(onset_envelope=onset_env, sr=sr, tightness=400, units='time')
onsets = librosa.onset.onset_detect(onset_envelope=onset_env, sr=sr, units='time')
# Strength of the music at each beat (onset envelope peak near it), so bar starts can be found from accents.
times = librosa.times_like(onset_env, sr=sr)
strength = [float(onset_env[max(0, min(len(onset_env) - 1, int(np.searchsorted(times, b))))]) for b in beats]
rms = librosa.feature.rms(y=y)[0]
print(json.dumps({
    'duration': round(dur, 3),
    'tempo': round(float(np.atleast_1d(tempo)[0]), 2),
    'beats': [round(float(b), 4) for b in beats],
    'strength': [round(s, 3) for s in strength],
    'onsets': [round(float(o), 4) for o in onsets],
    'loudness': [round(float(v), 4) for v in rms[:: max(1, len(rms) // 200)]],
}))
