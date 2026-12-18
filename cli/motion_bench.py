"""Motion benchmark: how often the picture changes (frozen stretches, big beats, framing).

  python3 cli/motion_bench.py video.mp4 [--from S --to S] [--json]
  python3 cli/motion_bench.py video.mp4 --framing [--every 1.5]   (p25/median/p75 of coverage, margins, centroid, empty_panel)
  python3 cli/motion_bench.py video.mp4 --richness [--every 1]    (ground changes/min, distinct grounds, longest ground)
  python3 cli/motion_bench.py video.mp4 --content-only             (pace counting content changes only: finds tone-only motion)
  python3 cli/motion_bench.py video.mp4 --json --runs 1.5 2.8      (also every frozen run > 1.5 s and gap > 2.8 s, for vp qa)

Method (keep identical to the browser version):
- decode with ffmpeg, scale to 96x54, one frame every 0.2 s of media time
- per sample vs the previous: df = mean over RGB of |a-b| per pixel; frac = share of pixels with df > 20
- --content-only (diagnosis): count only pixels that are content in either sample (mean |RGB - that sample's
  background| > 60) or any pixel when the background itself changed. Shows how much "motion" is tone-only. Not the
  standard's count: meaningful tonal motion (a filled sphere growing) would be missed. Tone-only DECORATION is caught
  by the framing measure empty_panel instead.
- Metric A (frozen): a sample changes if frac > 0.01. Longest run with no change; % of time in runs > 2 s.
- Metric B (beats): event when frac > max(0.02, 2 x median frac over +-10 samples) and the previous sample
  was not an event. Events, s/event, median gap, 5 longest gaps, gaps > 2 s and > 4 s, % of time in gaps > 4 s.
- Camera motion counts as change for gaps: a steady zoom or pan changes the frame evenly every sample, so no sample
  stands out from its neighbours and Metric B alone saw a "gap". A sample is camera motion when content pixels
  (mean |RGB - background| > 60 in either sample) changed on > 2% of the frame and in at least 6 of the 9 tiles of a
  3x3 grid (motion across the frame, not one object looping). A run of >= 5 such samples (1 s) breaks gaps like a
  beat does (camera_s = time in such runs). A held frame, a ticking counter or a faint drifting texture does not.
"""
import json, shutil, statistics, subprocess, sys

W, H, STEP = 96, 54, 0.2


def bg_of(fr, w, h):
    px = lambda x, y: fr[(y * w + x) * 3:(y * w + x) * 3 + 3]
    border = [px(x, y) for y in (1, h - 2) for x in range(0, w, 4)] + [px(x, y) for x in (1, w - 2) for y in range(0, h, 4)]
    return [statistics.median(p[c] for p in border) for c in range(3)]


CAM_FRAC, CAM_TILES, CAM_RUN = 0.02, 6, 5


def samples(path, t0=None, t1=None, content_only=False):
    """Per sample vs the previous: (frac, cam). frac as the method says; cam = content changed on > CAM_FRAC of the
    frame and in >= CAM_TILES of the 3x3 tiles (a candidate camera-motion sample; runs are judged in camera_flags)."""
    cmd = [shutil.which('ffmpeg') or '/opt/homebrew/bin/ffmpeg', '-v', 'error']
    if t0 is not None: cmd += ['-ss', str(t0)]
    cmd += ['-i', path]
    if t1 is not None: cmd += ['-t', str(t1 - (t0 or 0))]
    cmd += ['-vf', f'fps={1 / STEP},scale={W}:{H}:flags=area,format=rgb24', '-f', 'rawvideo', '-']
    raw = subprocess.run(cmd, capture_output=True, check=True).stdout
    n, sz = len(raw) // (W * H * 3), W * H * 3
    frames = [raw[i * sz:(i + 1) * sz] for i in range(n)]
    bgs = [bg_of(f, W, H) for f in frames]
    tile_px = (W // 3) * (H // 3)
    out = []
    for i in range(1, n):
        a, b = frames[i], frames[i - 1]
        ba, bb = bgs[i], bgs[i - 1]
        ground_changed = not content_only or sum(abs(ba[c] - bb[c]) for c in range(3)) / 3 > 20
        changed, content, tiles = 0, 0, [0] * 9
        for p in range(0, sz, 3):
            if (abs(a[p] - b[p]) + abs(a[p + 1] - b[p + 1]) + abs(a[p + 2] - b[p + 2])) / 3 <= 20: continue
            is_content = (abs(a[p] - ba[0]) + abs(a[p + 1] - ba[1]) + abs(a[p + 2] - ba[2])) / 3 > 60 \
                or (abs(b[p] - bb[0]) + abs(b[p + 1] - bb[1]) + abs(b[p + 2] - bb[2])) / 3 > 60
            if ground_changed or is_content: changed += 1
            if is_content:
                content += 1
                px = p // 3
                tiles[min(2, (px // W) * 3 // H) * 3 + min(2, (px % W) * 3 // W)] += 1
        cam = content / (W * H) > CAM_FRAC and sum(1 for t in tiles if t / tile_px > 0.005) >= CAM_TILES
        out.append((changed / (W * H), cam))
    return out


def fracs(path, t0=None, t1=None, content_only=False):
    return [f for f, _ in samples(path, t0, t1, content_only)]


def camera_flags(cam):
    """Samples inside a run of >= CAM_RUN camera-motion samples."""
    out, i = [False] * len(cam), 0
    while i < len(cam):
        j = i
        while j < len(cam) and cam[j]: j += 1
        if j - i >= CAM_RUN: out[i:j] = [True] * (j - i)
        i = max(j, i + 1)
    return out


def runs(flags):
    """Lengths (s) of runs with no flag, measured between flagged samples (and the ends)."""
    marks = [0] + [i + 1 for i, f in enumerate(flags) if f] + [len(flags) + 1]
    return [(m0 * STEP, (m1 - m0) * STEP) for m0, m1 in zip(marks, marks[1:])]


def bench(fr, frozen_over=None, gap_over=None, cam=None):
    T = len(fr) * STEP
    moving = camera_flags(cam) if cam else [False] * len(fr)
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
    gaps = runs([e or m for e, m in zip(ev, moving)])
    g = [x for _, x in gaps]
    n = sum(ev)
    b = {'events': n, 's_per_event': round(T / n, 2) if n else None, 'median_gap_s': round(statistics.median(g), 1),
         'longest_gaps': [(round(t, 1), round(x, 1)) for t, x in sorted(gaps, key=lambda z: -z[1])[:5]],
         'gaps_over_2s': sum(1 for x in g if x > 2), 'gaps_over_4s': sum(1 for x in g if x > 4),
         'pct_time_in_gaps_over_4s': round(sum(x for x in g if x > 4) / T * 100), 'camera_s': round(sum(moving) * STEP, 1)}
    extra = {}
    if frozen_over is not None: extra['frozen_runs'] = [(round(t, 1), round(x, 1)) for t, x in ra if x > frozen_over]
    if gap_over is not None: extra['gap_runs'] = [(round(t, 1), round(x, 1)) for t, x in gaps if x > gap_over]
    return {'seconds': round(T, 1), **a, **b, **extra}


def framing(path, every=1.5, w=192, h=108):
    """Framing: where content sits. One frame every `every` s at w x h. Background = per-channel median of border
    pixels (every 4th pixel on rows 1 and h-2, columns 1 and w-2); content = mean |RGB - bg| > 60.
    Per frame: coverage, margins (1st/99th percentile of content x/y to the edge, fraction of w/h), centroid."""
    cmd = [shutil.which('ffmpeg') or '/opt/homebrew/bin/ffmpeg', '-v', 'error', '-i', path, '-vf', ('' if path.lower().endswith(('.png', '.jpg', '.jpeg', '.webp')) else f'fps={1 / every},') + f'scale={w}:{h}:flags=area,format=rgb24', '-f', 'rawvideo', '-']
    raw = subprocess.run(cmd, capture_output=True, check=True).stdout
    sz = w * h * 3
    keys = ['coverage', 'left', 'right', 'top', 'bottom', 'cx', 'cy', 'empty_panel']
    rows = []
    for i in range(len(raw) // sz):
        fr = raw[i * sz:(i + 1) * sz]
        px = lambda x, y: fr[(y * w + x) * 3:(y * w + x) * 3 + 3]
        border = [px(x, y) for y in (1, h - 2) for x in range(0, w, 4)] + [px(x, y) for x in (1, w - 2) for y in range(0, h, 4)]
        bg = [statistics.median(p[c] for p in border) for c in range(3)]
        xs, ys = [], []
        for y in range(h):
            for x in range(w):
                p = px(x, y)
                if (abs(p[0] - bg[0]) + abs(p[1] - bg[1]) + abs(p[2] - bg[2])) / 3 > 60: xs.append(x); ys.append(y)
        if len(xs) < 20: continue
        ep = empty_panel(fr, w, h, bg)
        xs.sort(); ys.sort(); q = lambda a, f: a[min(len(a) - 1, int(len(a) * f))]
        rows.append({'coverage': len(xs) / (w * h), 'left': q(xs, .01) / w, 'right': (w - 1 - q(xs, .99)) / w, 'top': q(ys, .01) / h,
                     'bottom': (h - 1 - q(ys, .99)) / h, 'cx': sum(xs) / len(xs) / w, 'cy': sum(ys) / len(ys) / h, 'empty_panel': ep})
    pct = lambda a, f: sorted(a)[min(len(a) - 1, int(len(a) * f))]
    if not rows: return {'frames': 0}
    return {'frames': len(rows), **{k: [round(pct([r[k] for r in rows], f), 2) for f in (.25, .5, .75)] for k in keys}}


def empty_panel(fr, w, h, bg, cell=6):
    """Largest content-free tonal panel with no outline, as a share of the frame. Cells of cell x cell px: 'content'
    when any pixel differs from the background by > 60, 'tonal' when 80%+ differ by 12-60 and none by > 60. Groups of
    4-connected tonal cells; a group counts as empty decoration when under 75% of the cells around it are content
    (an outlined shape, such as a drawn sphere or a card with a border, is a meaningful shape, not decoration)."""
    cw, chh = w // cell, h // cell
    kind = [[0] * cw for _ in range(chh)]  # 0 bg, 1 tonal, 2 content
    for cy in range(chh):
        for cx in range(cw):
            t = 0; content = False
            for y in range(cy * cell, cy * cell + cell):
                for x in range(cx * cell, cx * cell + cell):
                    o = (y * w + x) * 3
                    d = (abs(fr[o] - bg[0]) + abs(fr[o + 1] - bg[1]) + abs(fr[o + 2] - bg[2])) / 3
                    if d > 60: content = True; break
                    if d > 12: t += 1
                if content: break
            kind[cy][cx] = 2 if content else 1 if t >= 0.8 * cell * cell else 0
    seen, best = set(), 0
    for cy in range(chh):
        for cx in range(cw):
            if kind[cy][cx] != 1 or (cx, cy) in seen: continue
            stack, n, rim = [(cx, cy)], 0, {}
            seen.add((cx, cy))
            while stack:
                x, y = stack.pop(); n += 1
                for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                    if not (0 <= nx < cw and 0 <= ny < chh): continue
                    if kind[ny][nx] == 1:
                        if (nx, ny) not in seen: seen.add((nx, ny)); stack.append((nx, ny))
                    else: rim[(nx, ny)] = kind[ny][nx]
            outlined = rim and sum(1 for k in rim.values() if k == 2) / len(rim) >= 0.75
            if not outlined: best = max(best, n)
    return best / (cw * chh)


def richness(path, every=1.0, w=192, h=104):
    """Ground rotation as seen in the render, one frame per `every` s. Ground = border median colour; a change = mean
    |RGB| > 40 from the previous frame's ground (cuts between grounds, not motion); distinct = grounds 40+ apart.
    Media share is measured on the storyboard (vp variety), not here: treated photos are mapped onto brand colours by
    design, so pixels cannot tell a photo from a drawing reliably (tried 12 Dec: colour count and mid-tone tests did
    not separate them)."""
    cmd = [shutil.which('ffmpeg') or '/opt/homebrew/bin/ffmpeg', '-v', 'error', '-i', path, '-vf', f'fps={1 / every},scale={w}:{h}:flags=area,format=rgb24', '-f', 'rawvideo', '-']
    raw = subprocess.run(cmd, capture_output=True, check=True).stdout
    sz = w * h * 3; n = len(raw) // sz
    if n == 0: return {'frames': 0}
    d = lambda a, b: sum(abs(a[c] - b[c]) for c in range(3)) / 3
    grounds, changes, prev, run, longest = [], 0, None, 0, 0
    for i in range(n):
        fr = raw[i * sz:(i + 1) * sz]
        bg = bg_of(fr, w, h)
        if prev is not None and d(bg, prev) > 40: changes += 1; longest = max(longest, run); run = 0
        run += 1; prev = bg
        if all(d(bg, g) > 40 for g in grounds): grounds.append(bg)
    longest = max(longest, run)
    mins = n * every / 60
    return {'frames': n, 'ground_changes_per_min': round(changes / mins, 2) if mins else 0,
            'distinct_grounds': len(grounds), 'longest_ground_s': round(longest * every, 1)}


if __name__ == '__main__':
    args = sys.argv[1:]
    get = lambda k: float(args[args.index(k) + 1]) if k in args else None
    path = args[0]
    if '--richness' in args:
        r = richness(path, get('--every') or 1.0)
        print(json.dumps(r) if '--json' in args else '\n'.join(f'{k}: {v}' for k, v in r.items()))
        sys.exit(0)
    if '--framing' in args:
        r = framing(path, get('--every') or 1.5)
        print(json.dumps(r) if '--json' in args else '\n'.join(f'{k}: {v}' for k, v in r.items()))
        sys.exit(0)
    runs_at = args.index('--runs') if '--runs' in args else None
    lim = (float(args[runs_at + 1]), float(args[runs_at + 2])) if runs_at is not None else (None, None)
    smp = samples(path, get('--from'), get('--to'), '--content-only' in args)
    r = bench([f for f, _ in smp], *lim, cam=[c for _, c in smp])
    print(json.dumps(r) if '--json' in args else '\n'.join(f'{k}: {v}' for k, v in r.items()))
