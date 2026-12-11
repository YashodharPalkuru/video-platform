"""Motion benchmark: how often the picture changes, comparable with the Kind of Burgundy browser benchmark.

  python3 scripts/motion_bench.py video.mp4 [--from S --to S] [--json]

Method (keep identical to the browser version):
- decode with ffmpeg, scale to 96x54, one frame every 0.2 s of media time
- per sample vs the previous: df = mean over RGB of |a-b| per pixel; frac = share of pixels with df > 20
- Metric A (frozen): a sample changes if frac > 0.01. Longest run with no change; % of time in runs > 2 s.
- Metric B (beats): event when frac > max(0.02, 2 x median frac over +-10 samples) and the previous sample
  was not an event. Events, s/event, median gap, 5 longest gaps, gaps > 2 s and > 4 s, % of time in gaps > 4 s.
"""
import json, shutil, statistics, subprocess, sys

W, H, STEP = 96, 54, 0.2


def fracs(path, t0=None, t1=None):
    cmd = [shutil.which('ffmpeg') or '/opt/homebrew/bin/ffmpeg', '-v', 'error']
    if t0 is not None: cmd += ['-ss', str(t0)]
    cmd += ['-i', path]
    if t1 is not None: cmd += ['-t', str(t1 - (t0 or 0))]
    cmd += ['-vf', f'fps={1 / STEP},scale={W}:{H}:flags=area,format=rgb24', '-f', 'rawvideo', '-']
    raw = subprocess.run(cmd, capture_output=True, check=True).stdout
    n, sz = len(raw) // (W * H * 3), W * H * 3
    frames = [raw[i * sz:(i + 1) * sz] for i in range(n)]
    out = []
    for i in range(1, n):
        a, b = frames[i], frames[i - 1]
        changed = 0
        for p in range(0, sz, 3):
            if (abs(a[p] - b[p]) + abs(a[p + 1] - b[p + 1]) + abs(a[p + 2] - b[p + 2])) / 3 > 20: changed += 1
        out.append(changed / (W * H))
    return out


def runs(flags):
    """Lengths (s) of runs with no flag, measured between flagged samples (and the ends)."""
    marks = [0] + [i + 1 for i, f in enumerate(flags) if f] + [len(flags) + 1]
    return [(m0 * STEP, (m1 - m0) * STEP) for m0, m1 in zip(marks, marks[1:])]


def bench(fr):
    T = len(fr) * STEP
    # A: frozen
    ra = runs([f > 0.01 for f in fr])
    a = {'longest_frozen_s': round(max(g for _, g in ra), 1), 'pct_time_in_frozen_over_2s': round(sum(g for _, g in ra if g > 2) / T * 100),
         'frozen_over_2s': [(round(t, 1), round(g, 1)) for t, g in ra if g > 2]}
    # B: beats
    ev, prev = [], False
    for i, f in enumerate(fr):
        win = fr[max(0, i - 10):i + 11]
        e = f > max(0.02, 2 * statistics.median(win)) and not prev
        ev.append(e); prev = e
    gaps = runs(ev)
    g = [x for _, x in gaps]
    n = sum(ev)
    b = {'events': n, 's_per_event': round(T / n, 2) if n else None, 'median_gap_s': round(statistics.median(g), 1),
         'longest_gaps': [(round(t, 1), round(x, 1)) for t, x in sorted(gaps, key=lambda z: -z[1])[:5]],
         'gaps_over_2s': sum(1 for x in g if x > 2), 'gaps_over_4s': sum(1 for x in g if x > 4),
         'pct_time_in_gaps_over_4s': round(sum(x for x in g if x > 4) / T * 100)}
    return {'seconds': round(T, 1), **a, **b}


if __name__ == '__main__':
    args = sys.argv[1:]
    get = lambda k: float(args[args.index(k) + 1]) if k in args else None
    path = args[0]
    r = bench(fracs(path, get('--from'), get('--to')))
    print(json.dumps(r) if '--json' in args else '\n'.join(f'{k}: {v}' for k, v in r.items()))
