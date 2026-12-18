#!/usr/bin/env python3
"""Style measures of an example video, for `vp style add` / `vp style measure` (cli/style.ts). Pure standard library
plus ffmpeg/ffprobe on PATH. Prints one JSON object; saves reference frames into <out>/frames/.

  python3 style_measure.py <video> <out-dir> [--frames 8]

What it measures (each part maps onto a part of the MAKE scaffold, src/styles/scaffold.ts):
- shots: cuts from ffmpeg's scene score (> 0.3), so shot lengths (median, p25, p75, longest) and cuts a minute.
- camera: per pair of samples 0.5 s apart inside a shot (64x36 grey), the best whole-frame shift (+-4 px, coarse then
  fine) and the best zoom about the centre (0.6-1.66), against no move. A shot's move is the one that explains its
  pairs: push / pull (zoom in / out), pan / tilt (sideways / up-down), whip (faster than 0.6 frame a second), drift
  (slow, under 0.02), locked (nothing moves the whole frame). Speeds are in frame widths a second, the unit of
  style.json feel.maxSpeed. Estimates: a moving subject on a still frame can read as a small pan.
- holds: the longest run of still pairs per shot (how long a reading is left alone).
- palette: 512-bin colour count over the samples, with a role guessed for each: ground (most area), ink (most area
  that contrasts with the ground), accent (the most saturated colour on little area), second (the next).
- sound: integrated loudness and range (ffmpeg ebur128), onsets from a 20 ms energy envelope (a rise of 6 dB over the
  last 200 ms), silences (under -45 dBFS or 25 dB under the median for 0.25 s or more), how many cuts land within 0.1 s
  of an onset, and how many hits follow a silence.
- signatures: up to 4 candidate moments (a moving shot, hits inside it, a silence before it, a held end), each written
  as a timed recipe from the numbers above, for Claude to name and rewrite.
- frames: reference frames (1280 wide) at the candidates and spread over the film, for the look review.
"""
import array, json, math, os, re, shutil, statistics, subprocess, sys

FF = shutil.which('ffmpeg') or '/opt/homebrew/bin/ffmpeg'
FP = shutil.which('ffprobe') or '/opt/homebrew/bin/ffprobe'
W, H, STEP = 64, 36, 0.5
SR, WIN = 8000, 0.02


def run(cmd, binary=False):
    r = subprocess.run(cmd, capture_output=True)
    return r.stdout if binary else (r.stdout + r.stderr).decode('utf8', 'replace')


def probe(path):
    out = run([FP, '-v', 'error', '-show_entries', 'format=duration:stream=width,height,codec_type', '-of', 'json', path])
    j = json.loads(out[out.index('{'):])
    v = next((s for s in j.get('streams', []) if s.get('codec_type') == 'video'), {})
    a = any(s.get('codec_type') == 'audio' for s in j.get('streams', []))
    return float(j.get('format', {}).get('duration') or 0), v.get('width'), v.get('height'), a


def q(xs, p):
    s = sorted(xs)
    return s[min(len(s) - 1, int(len(s) * p))] if s else 0


r2 = lambda x: round(x, 2)


def cuts_of(path):
    out = run([FF, '-v', 'info', '-i', path, '-an', '-vf', "scale=160:-2,select='gt(scene,0.3)',showinfo", '-f', 'null', '-'])
    return sorted({round(float(m), 2) for m in re.findall(r'pts_time:([\d.]+)', out)})


def samples(path):
    raw = run([FF, '-v', 'error', '-i', path, '-vf', f'fps={1 / STEP},scale={W}:{H}:flags=area,format=rgb24', '-f', 'rawvideo', '-'], True)
    sz = W * H * 3
    return [raw[i * sz:(i + 1) * sz] for i in range(len(raw) // sz)]


def grey(fr):
    return [(fr[i] * 3 + fr[i + 1] * 6 + fr[i + 2]) // 10 for i in range(0, len(fr), 3)]


B = 5  # border left out of the comparison (room for the shift)


def err_shift(a, b, dx, dy):
    t, n = 0, 0
    for y in range(B, H - B, 1):
        ra, rb = (y - dy) * W, y * W
        for x in range(B, W - B, 2):
            t += abs(b[rb + x] - a[ra + x - dx]); n += 1
    return t / n


def err_zoom(a, b, s):
    cx, cy, t, n = W / 2, H / 2, 0, 0
    for y in range(B, H - B):
        sy = int(cy + (y - cy) / s)
        for x in range(B, W - B, 2):
            t += abs(b[y * W + x] - a[sy * W + int(cx + (x - cx) / s)]); n += 1
    return t / n


def pair_move(a, b):
    """(kind, dx, dy, zoom, still) for b against a: dx, dy in frame widths / heights, zoom as the scale factor."""
    e0 = err_shift(a, b, 0, 0)
    if e0 < 1.5:
        return ('still', 0, 0, 1, True)
    best = (e0, 0, 0)
    for dy in (-4, -2, 0, 2, 4):
        for dx in (-4, -2, 0, 2, 4):
            if dx or dy:
                e = err_shift(a, b, dx, dy)
                if e < best[0]: best = (e, dx, dy)
    _, bx, by = best
    for dy in (by - 1, by, by + 1):
        for dx in (bx - 1, bx, bx + 1):
            if abs(dx) <= 4 and abs(dy) <= 4 and (dx, dy) != (bx, by) and (dx or dy):
                e = err_shift(a, b, dx, dy)
                if e < best[0]: best = (e, dx, dy)
    zb = (e0, 1.0)
    for s in (0.6, 0.75, 0.87, 0.94, 0.97, 1.03, 1.07, 1.15, 1.33, 1.66):
        e = err_zoom(a, b, s) if s > 1 else err_zoom(b, a, 1 / s)  # zooming out: b magnified matches a
        if e < zb[0]: zb = (e, s)
    if min(best[0], zb[0]) > e0 * 0.85:  # nothing explains the change as a camera move: things move in a still frame
        return ('content', 0, 0, 1, e0 < 4)
    if zb[0] < best[0]:
        return ('zoom', 0, 0, zb[1], False)
    return ('shift', best[1] / W, best[2] / H, 1, False)


def shot_move(pairs):
    """A shot's move and speed (frame a second) from its pairs."""
    if not pairs:
        return 'locked', 0.0
    moving = [p for p in pairs if p[0] in ('shift', 'zoom')]
    if len(moving) < max(1, len(pairs) * 0.4):
        return 'locked', 0.0
    zooms = [math.log(p[3]) for p in moving if p[0] == 'zoom']
    shifts = [(p[1], p[2]) for p in moving if p[0] == 'shift']
    if len(zooms) >= len(shifts):
        rate = statistics.mean(zooms) / STEP  # log scale a second
        speed = abs(math.exp(rate) - 1)
        return ('push' if rate > 0 else 'pull') if speed >= 0.02 else 'drift', r2(speed)
    dx = statistics.mean(s[0] for s in shifts) / STEP
    dy = statistics.mean(s[1] for s in shifts) / STEP
    speed = math.hypot(dx, dy)
    if speed > 0.6: return 'whip', r2(speed)
    if speed < 0.02: return 'drift', r2(speed)
    return ('pan' if abs(dx) >= abs(dy) else 'tilt'), r2(speed)


def palette(frames):
    bins = {}
    for fr in frames:
        for i in range(0, len(fr), 6):
            k = (fr[i] >> 5, fr[i + 1] >> 5, fr[i + 2] >> 5)
            c = bins.get(k)
            if c: c[0] += 1; c[1] += fr[i]; c[2] += fr[i + 1]; c[3] += fr[i + 2]
            else: bins[k] = [1, fr[i], fr[i + 1], fr[i + 2]]
    total = sum(c[0] for c in bins.values()) or 1
    cols = sorted(([c[0] / total, (c[1] // c[0], c[2] // c[0], c[3] // c[0])] for c in bins.values()), reverse=True)
    lum = lambda c: 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
    sat = lambda c: (max(c) - min(c)) / max(1, max(c))
    hexs = lambda c: '#%02x%02x%02x' % c
    out, used = [], set()
    def take(c, role):
        used.add(c[1]); out.append({'hex': hexs(c[1]), 'share': round(c[0] * 100, 1), 'role': role})
    ground = cols[0]; take(ground, 'ground')
    ink = next((c for c in cols if c[1] not in used and abs(lum(c[1]) - lum(ground[1])) > 90), None)
    if ink: take(ink, 'ink')
    accent = max((c for c in cols if c[1] not in used and 0.002 <= c[0] <= 0.08 and max(c[1]) > 90), key=lambda c: sat(c[1]) * (1 + c[0]), default=None)
    if accent and sat(accent[1]) > 0.45: take(accent, 'accent')
    for c in cols:
        if len(out) >= 6: break
        if c[1] not in used and c[0] > 0.01 and all(sum(abs(c[1][j] - int(o['hex'][1 + 2 * j:3 + 2 * j], 16)) for j in range(3)) > 60 for o in out):
            take(c, 'second' if not any(o['role'] == 'second' for o in out) else 'other')
    return out


def audio(path, dur):
    raw = run([FF, '-v', 'error', '-i', path, '-vn', '-ac', '1', '-ar', str(SR), '-f', 's16le', '-'], True)
    a = array.array('h'); a.frombytes(raw[:len(raw) // 2 * 2])
    n = int(SR * WIN)
    db = []
    for i in range(0, len(a) - n, n):
        s = sum(v * v for v in a[i:i + n:2]) / (n / 2)
        db.append(10 * math.log10(s / 32768 ** 2 + 1e-12))
    if not db:
        return None
    med = statistics.median(db)
    floor = min(-45, med - 25)
    onsets, last = [], -1
    for i in range(10, len(db)):
        prev = sum(db[i - 10:i]) / 10
        if db[i] > -30 and db[i] - prev > 6 and i * WIN - last > 0.1:
            onsets.append((round(i * WIN, 2), round(db[i] - prev, 1))); last = i * WIN
    silences, start = [], None
    for i, v in enumerate(db + [0]):
        if v < floor and start is None: start = i
        elif v >= floor and start is not None:
            if (i - start) * WIN >= 0.25: silences.append([round(start * WIN, 2), round(i * WIN, 2)])
            start = None
    lo = run([FF, '-v', 'info', '-nostats', '-i', path, '-vn', '-af', 'ebur128', '-f', 'null', '-'])
    lufs = re.findall(r'I:\s+(-?[\d.]+) LUFS', lo)
    lra = re.findall(r'LRA:\s+([\d.]+) LU', lo)
    return {'lufs': float(lufs[-1]) if lufs else None, 'lra': float(lra[-1]) if lra else None, 'medianDb': round(med, 1),
            'onsets': onsets, 'silences': silences[:40]}


def main():
    a = sys.argv[1:]
    if len(a) < 2: sys.exit('usage: style_measure.py <video> <out-dir> [--frames 8]')
    path, out = a[0], a[1]
    nframes = int(a[a.index('--frames') + 1]) if '--frames' in a else 8
    dur, vw, vh, has_audio = probe(path)
    cuts = [c for c in cuts_of(path) if 0.2 < c < dur - 0.2]
    edges = [0.0] + cuts + [dur]
    shots = [(edges[i], edges[i + 1]) for i in range(len(edges) - 1) if edges[i + 1] - edges[i] > 0.04]
    lens = [e - s for s, e in shots]
    frames = samples(path)
    g = [grey(f) for f in frames]
    pairs = []  # (t, move tuple)
    cutset = cuts
    for i in range(1, len(g)):
        t0, t1 = (i - 1) * STEP, i * STEP
        if any(t0 < c <= t1 + 0.05 for c in cutset): continue
        pairs.append((t1, pair_move(g[i - 1], g[i])))
    def summary(s, e, ps):
        move, speed = shot_move([m for _, m in ps])
        run_, hold = 0, 0
        for _, m in ps:
            run_ = run_ + STEP if m[4] else 0
            hold = max(hold, run_)
        return {'start': r2(s), 'end': r2(e), 'move': move, 'speed': speed, 'hold': r2(hold), 'pairs': ps}
    per_shot = [summary(s, e, [(t, m) for t, m in pairs if s < t <= e]) for s, e in shots]
    # Moments: a short shot is one; a long take (one-take films) splits at its camera moves, each move with the
    # hold after it, so a signature inside a long take can still be found and timed.
    moments = []
    for sh in per_shot:
        if sh['end'] - sh['start'] <= 8:
            moments.append(sh); continue
        ps, i = sh['pairs'], 0
        while i < len(ps):
            if ps[i][1][0] not in ('shift', 'zoom'): i += 1; continue
            j = i
            while j + 1 < len(ps) and (ps[j + 1][1][0] in ('shift', 'zoom') or (j + 2 < len(ps) and ps[j + 2][1][0] in ('shift', 'zoom'))): j += 1
            k = j
            while k + 1 < len(ps) and ps[k + 1][1][0] not in ('shift', 'zoom') and ps[k + 1][0] - ps[j][0] < 4: k += 1
            if j - i >= 2:
                s0, e0 = max(sh['start'], ps[i][0] - STEP), min(sh['end'], ps[k][0])
                moments.append(summary(s0, e0, [p for p in ps if s0 < p[0] <= e0]))
            i = k + 1
    moves = {}
    for sh in per_shot: moves[sh['move']] = moves.get(sh['move'], 0) + (sh['end'] - sh['start'])
    speeds = [m['speed'] for m in moments if m['move'] != 'locked']
    snd = audio(path, dur) if has_audio else None
    onset_t = [o[0] for o in snd['onsets']] if snd else []
    hit_t = [o[0] for o in snd['onsets'] if o[1] >= 10] if snd else []  # hits: a rise of 10 dB or more
    near = lambda t, xs, w: any(abs(t - x) <= w for x in xs)
    sync = None
    if snd:
        hits_after_silence = [s for s in snd['silences'] if near(s[1], hit_t + cuts, 0.5)]
        strong = sorted(snd['onsets'], key=lambda o: -o[1])[:8]  # the biggest rises: candidate sync points
        sync = {'cutsOnOnsets': round(sum(1 for c in cuts if near(c, onset_t, 0.1)) / len(cuts), 2) if cuts else None,
                'onsetsPerMinute': round(len(onset_t) / dur * 60, 1) if dur else 0, 'hitsPerMinute': round(len(hit_t) / dur * 60, 1) if dur else 0,
                'silenceBeforeHit': [[r2(s[0]), r2(s[1])] for s in hits_after_silence[:8]],
                'strongest': [o[0] for o in sorted(strong)]}
    # Candidate signatures: moments long enough to read, scored by what happens in them.
    def score(sh):
        n_on = sum(1 for t in hit_t if sh['start'] <= t < sh['end'])
        sil = snd and any(abs(s[1] - sh['start']) <= 0.5 for s in snd['silences'])
        return (sh['move'] not in ('locked', 'drift')) * 2 + min(3, n_on) + (2 if sil else 0) + min(2, sh['hold'] / 1.5) + min(1, (sh['end'] - sh['start']) / 4)
    cands = sorted((m for m in moments if 1.5 <= m['end'] - m['start'] <= 20), key=score, reverse=True)
    picked = []
    for sh in cands:
        if len(picked) >= 4: break
        if all(abs(sh['start'] - p['start']) > 6 for p in picked): picked.append(sh)
    sigs = []
    for sh in sorted(picked, key=lambda x: x['start']):
        s, e = sh['start'], sh['end']
        steps = []
        sil = next((x for x in (snd['silences'] if snd else []) if abs(x[1] - s) <= 0.5), None)
        if sil: steps.append(f'{r2(sil[1] - sil[0])} s of silence, then')
        steps.append(f'0.0 s {"cut in" if near(s, cuts, 0.1) else "starts"}{" on a hit" if near(s, hit_t, 0.1) else ""}')
        moving = [t for t, m in sh['pairs'] if m[0] in ('shift', 'zoom')]
        if moving and sh['move'] != 'locked':
            steps.append(f'{r2(max(0, moving[0] - STEP - s))}-{r2(moving[-1] - s)} s {sh["move"]} at {sh["speed"]} frame/s')
        for t in [t for t in hit_t if s + 0.15 < t < e - 0.1][:3]:
            steps.append(f'{r2(t - s)} s a hit lands')
        if sh['hold'] >= 1: steps.append(f'holds still {sh["hold"]} s')
        steps.append(f'{r2(e - s)} s out')
        sigs.append({'start': s, 'end': e, 'move': sh['move'], 'recipe': '; '.join(steps)})
    # Reference frames: the candidates' middles, then spread over the film.
    times = [(c['start'] + c['end']) / 2 for c in sigs]
    k = 1
    while len(times) < nframes and dur > 0:
        t = dur * k / (nframes + 1); k += 1
        if all(abs(t - x) > 2 for x in times): times.append(t)
        if k > nframes * 3: break
    os.makedirs(os.path.join(out, 'frames'), exist_ok=True)
    saved = []
    for t in sorted(times)[:nframes]:
        name = f'frames/f-{t:06.1f}.jpg'
        subprocess.run([FF, '-v', 'error', '-y', '-ss', f'{t:.2f}', '-i', path, '-frames:v', '1', '-vf', 'scale=1280:-2', '-q:v', '3', os.path.join(out, name)])
        if os.path.exists(os.path.join(out, name)): saved.append(name)
    holds = [sh['hold'] for sh in per_shot if sh['hold'] > 0]
    print(json.dumps({
        'seconds': r2(dur), 'size': [vw, vh],
        'shots': {'count': len(shots), 'perMinute': round(len(shots) / dur * 60, 1) if dur else 0, 'median': r2(q(lens, 0.5)),
                  'p25': r2(q(lens, 0.25)), 'p75': r2(q(lens, 0.75)), 'longest': r2(max(lens, default=0)), 'cuts': cuts[:400]},
        'camera': {'share': {k: round(v / dur, 2) for k, v in sorted(moves.items(), key=lambda x: -x[1])} if dur else {},
                   'moves': [{k: v for k, v in m.items() if k != 'pairs'} for m in moments if m['move'] != 'locked'][:200],
                   'speed': {'median': r2(q(speeds, 0.5)), 'p90': r2(q(speeds, 0.9)), 'max': r2(max(speeds, default=0))},
                   'shots': [{k: v for k, v in sh.items() if k != 'pairs'} for sh in per_shot[:400]]},
        'holds': {'median': r2(q(holds, 0.5)), 'longest': r2(max(holds, default=0))},
        'palette': palette(frames),
        'sound': ({k: v for k, v in snd.items() if k != 'onsets'} | {'onsets': len(onset_t)} | (sync or {})) if snd else None,
        'signatures': sigs,
        'frames': saved,
    }))


if __name__ == '__main__':
    main()
