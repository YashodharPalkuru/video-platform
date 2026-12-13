#!/usr/bin/env python3
"""Film measures of a rendered video: how the picture changes over time and how the sound sits under the voice.

  python3 film_measure.py <video.mp4> [--from s] [--to s]

Prints one JSON object. Pure standard library + ffmpeg/ffprobe on PATH. Used by `vp film` (cli/film.ts), which compares
the numbers with the reference bands in src/standard/film.ts. The same picture measure runs in a browser on reference
videos (docs/standard.md §14), so ours and theirs are measured the same way:
  one frame a second, shrunk to 32x18 (area average), mean absolute RGB difference between consecutive frames.
Also the luminance std dev of 4 frames a second at 32x18 (picture.flat), so vp film can find empty frames.
"""
import json, math, struct, subprocess, sys

W, H = 32, 18
BIG, REST = 25, 2          # levels (0-255): a new picture / a resting frame
SILENT_DB = -45.0          # dBFS of a 100 ms window counted as silence
WIN = 0.1
FLAT_FPS = 4             # samples a second for empty-frame detection


def args():
    a = sys.argv[1:]
    if not a:
        sys.exit('usage: film_measure.py <video> [--from s] [--to s]')
    o = {'file': a[0], 'from': 0.0, 'to': None}
    for i, x in enumerate(a):
        if x == '--from': o['from'] = float(a[i + 1])
        if x == '--to': o['to'] = float(a[i + 1])
    return o


def run(cmd):
    return subprocess.run(cmd, check=True, capture_output=True).stdout


def q(xs, p):
    s = sorted(xs)
    return s[min(len(s) - 1, int(len(s) * p))] if s else 0


def picture(o, dur):
    cmd = ['ffmpeg', '-v', 'error', '-ss', str(o['from']), '-t', str(dur), '-i', o['file'],
           '-vf', f'fps=1,scale={W}:{H}:flags=area', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']
    d = run(cmd)
    F = W * H * 3
    frames = [d[k * F:(k + 1) * F] for k in range(len(d) // F)]
    diffs, big, colour = [], [], []
    for k, f in enumerate(frames):
        colour.append(sum(1 for i in range(0, F, 3) if max(f[i:i + 3]) - min(f[i:i + 3]) > 40) / (W * H))
        if k:
            s = sum(abs(a - b) for a, b in zip(f, frames[k - 1])) / F
            diffs.append(s)
            if s > BIG: big.append(k)
    holds = [b - a for a, b in zip([0] + big, big + [len(frames)])]
    mins = max(len(frames), 1) / 60
    p50 = q(diffs, .5)
    return {
        'seconds': len(frames),
        'bigChangesPerMin': round(len(big) / mins, 1),
        'restShare': round(sum(1 for x in diffs if x < REST) / max(len(diffs), 1), 2),
        'motionP50': round(p50, 1), 'motionP90': round(q(diffs, .9), 1),
        'motionContrast': round(q(diffs, .9) / p50, 2) if p50 else None,
        'longestHoldS': max(holds) if holds else 0,
        'colourShare': round(sum(colour) / max(len(colour), 1), 2),
        'bigAt': big,
    }


def flatness(o, dur):
    """Luminance std dev of each 32x18 frame, 4 a second: near 0 = a plain ground with nothing on it (empty frame)."""
    d = run(['ffmpeg', '-v', 'error', '-ss', str(o['from']), '-t', str(dur), '-i', o['file'],
             '-vf', f'fps={FLAT_FPS},scale={W}:{H}:flags=area', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'])
    F = W * H * 3
    out = []
    for k in range(len(d) // F):
        f = d[k * F:(k + 1) * F]
        lum = [0.299 * f[i] + 0.587 * f[i + 1] + 0.114 * f[i + 2] for i in range(0, F, 3)]
        m = sum(lum) / len(lum)
        out.append(round(math.sqrt(sum((x - m) ** 2 for x in lum) / len(lum)), 1))
    return {'fps': FLAT_FPS, 'std': out}


def sound(o, dur):
    d = run(['ffmpeg', '-v', 'error', '-ss', str(o['from']), '-t', str(dur), '-i', o['file'], '-vn', '-ac', '1', '-ar', '8000', '-f', 's16le', '-'])
    n = len(d) // 2
    s = struct.unpack('<%dh' % n, d[:n * 2])
    w = int(8000 * WIN)
    db = []
    for i in range(0, n - w + 1, w):
        r = sum(x * x for x in s[i:i + w]) / w / 32768 / 32768
        db.append(10 * math.log10(r + 1e-12))
    gaps, run_, start = [], 0, 0
    for i, x in enumerate(db + [0]):
        if x < SILENT_DB:
            if not run_: start = i
            run_ += 1
        else:
            if run_ * WIN >= 0.6: gaps.append([round(start * WIN + o['from'], 1), round(run_ * WIN, 1)])
            run_ = 0
    merged = []
    for g in sorted(gaps):  # one loud 100 ms window (a click) does not end a silence
        if merged and g[0] - (merged[-1][0] + merged[-1][1]) <= 0.25:
            merged[-1][1] = round(g[0] + g[1] - merged[-1][0], 1)
        else:
            merged.append(list(g))
    gaps = sorted(merged, key=lambda g: -g[1])
    p50, p10 = q(db, .5), q(db, .1)
    ebu = subprocess.run(['ffmpeg', '-nostats', '-ss', str(o['from']), '-t', str(dur), '-i', o['file'], '-vn', '-af', 'ebur128', '-f', 'null', '-'],
                         capture_output=True, text=True).stderr
    def last(key):
        v = [l.split(':')[1].split()[0] for l in ebu.splitlines() if l.strip().startswith(key + ':')]
        return float(v[-1]) if v else None
    return {
        'longestSilenceS': gaps[0][1] if gaps else 0,
        'silences': gaps[:8],
        'silenceShare': round(sum(1 for x in db if x < SILENT_DB) / max(len(db), 1), 3),
        'floorGapDb': round(p50 - p10, 1),   # small = a bed (music/room) under the voice; huge = digital silence between words
        'integratedLufs': last('I'), 'loudnessRangeLu': last('LRA'),
    }


def main():
    o = args()
    total = float(run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', o['file']]))
    dur = (o['to'] if o['to'] is not None else total) - o['from']
    print(json.dumps({'file': o['file'], 'from': o['from'], 'duration': round(dur, 1), 'picture': {**picture(o, dur), 'flat': flatness(o, dur)}, 'sound': sound(o, dur)}))


if __name__ == '__main__':
    main()
