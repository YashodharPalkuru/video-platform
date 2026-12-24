"""Explainer render engine: one image per shot, motion, particle flows, labels and captions, timed to the voice.

Called by `vp explainer build|sheet|shorts` (cli/explainer.ts), never by hand. Needs Pillow and ffmpeg.

  build.py build  --dir VIDEO_DIR --out OUT.mp4 [--draft] [--music F] [--whoosh F] [--srt OUT.srt] [--end-card S] [--until SHOT] [--keep DIR]
                                                         --keep: shots drawn before and not changed since are used again
  build.py endcard --dir VIDEO_DIR --in BUILT.mp4 --out OUT.mp4 [--music F] [--whoosh F] [--end-card S]
                                                         add the end card to a built video (its frames are reused)
  build.py sheet  --dir VIDEO_DIR --out SHEET.png          16 frames in a 4x4 grid, shot ids on them (a self-check)
  build.py short  --dir VIDEO_DIR --plan PLAN.json --out SHORT.mp4 [--music F]   one tall 1080x1920 Short (src/explainer/shorts.ts plans it)

VIDEO_DIR holds shots.json (the spec, src/explainer/shots.ts), voice/shot-times.json and voice/alignment.json.
Frames are drawn in Python and piped to ffmpeg as raw video, so nothing large is written to disk.
"""
import json, math, os, re, shutil, subprocess, sys, tempfile, importlib.util
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont, features
import drawn
import host as host_layer

A = sys.argv
mode = A[1]
def arg(k, d=None):
    return A[A.index('--' + k) + 1] if '--' + k in A else d
flag = lambda k: '--' + k in A
D = arg('dir').rstrip('/') + '/'
SPEC = json.load(open(D + 'shots.json'))
DRAFT = flag('draft')
W, H = (n // 2 if DRAFT else n for n in SPEC.get('size', [1920, 1080]))
TALL = H > W  # a Short: the words being said are drawn on the picture
S = max(W, H) / 1920  # every size in the spec is for a 1920 x 1080 frame, or 1080 x 1920 for a Short
FPS = 15 if DRAFT else SPEC.get('fps', 30)

COLORS = {'blue': (120, 220, 255), 'orange': (255, 140, 50), 'white': (240, 240, 242), 'grey': (150, 160, 175), 'gray': (150, 160, 175),
          'red': (230, 70, 55), 'green': (90, 200, 120), 'yellow': (255, 235, 120), 'warm': (255, 190, 120)}
def col(c):
    if isinstance(c, list): return tuple(c[:3])
    return COLORS.get(c, COLORS['white'])

FONT_FILES = ['/System/Library/Fonts/HelveticaNeue.ttc', '/System/Library/Fonts/Helvetica.ttc', '/Library/Fonts/Arial.ttf',
              'C:/Windows/Fonts/arialbd.ttf', 'C:/Windows/Fonts/arial.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf']
_FONT = next((f for f in FONT_FILES if os.path.exists(f)), None)
# Scripts the system fonts above have no letters for: the Noto fonts beside this file (SIL OFL, fonts/OFL.txt).
_FONTS_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fonts')
SCRIPTS = {'te': ('NotoSansTelugu-Bold.ttf', 0x0C00, 0x0C7F), 'hi': ('NotoSansDevanagari-Bold.ttf', 0x0900, 0x097F)}
def script_of(text):
    """'te' or 'hi' when the text has letters of that script (the one with more letters wins), else None."""
    n = {k: sum(lo <= ord(c) <= hi for c in str(text or '')) for k, (_, lo, hi) in SCRIPTS.items()}
    k = max(n, key=n.get)
    return k if n[k] else None

_fonts = {}
def font_px(px, text=''):
    """A font of exactly px pixels that can draw this text."""
    k = script_of(text)
    if (px, k) not in _fonts:
        if k:
            # These scripts join letters into new shapes, which Pillow does only through Raqm (it needs FriBiDi).
            if not features.check('raqm'):
                sys.exit(f'cannot draw "{str(text)[:40]}": joining the letters of this script needs FriBiDi. Install it (Mac: brew install fribidi) and build again')
            _fonts[(px, k)] = ImageFont.truetype(os.path.join(_FONTS_DIR, SCRIPTS[k][0]), px, layout_engine=ImageFont.Layout.RAQM)
        else:
            _fonts[(px, k)] = ImageFont.truetype(_FONT, px) if _FONT else ImageFont.load_default(px)
    return _fonts[(px, k)]
def F(px, text=''):
    """A font for a size at full HD; overlays.py passes the text too when it may be Telugu or Hindi."""
    return font_px(max(8, int(px * S)), text)

ease = lambda u: 0 if u <= 0 else 1 if u >= 1 else 1 - (1 - u) ** 3

# ---------- timing ----------
times = {str(r[0]): (r[1], r[2]) for r in json.load(open(D + "voice/shot-times.json"))}
# Cuts moved onto the music's beat (vp explainer build writes it when the soundtrack has a beat grid): shot id -> start.
CUTS = json.load(open(arg('cuts'))) if arg('cuts') and os.path.exists(arg('cuts')) else {}
shots = SPEC['shots']
TAIL = SPEC.get('tail', 1.5)
spans = []
for k, sh in enumerate(shots):
    sid = str(sh['id'])
    if sid not in times: sys.exit(f'shot {sid} has no time in voice/shot-times.json: run vp explainer voice again after changing shots')
    start = 0.0 if k == 0 else CUTS.get(sid, times[sid][0])
    nxt = str(shots[k + 1]['id']) if k + 1 < len(shots) else None
    end = CUTS.get(nxt, times[nxt][0]) if nxt else times[sid][1] + TAIL
    spans.append((start, end))
# --until ID: only up to the end of that shot (vp explainer opening); nothing after it has to exist.
if arg('until'):
    k = next((i for i, sh in enumerate(shots) if str(sh['id']) == arg('until')), None)
    if k is None: sys.exit(f"--until {arg('until')}: no such shot")
    shots, spans = shots[:k + 1], spans[:k + 1]
BODY = spans[-1][1]
# The end card: seconds after the last shot for YouTube's end screen (Subscribe and a next video sit on it; YouTube
# allows 5-20 s). The channel sets the length (explainer.endCard, 0 = none); shots.json `next` is its "Next" line.
END = float(arg('end-card', 0) or 0)
TOTAL = BODY + END

# ---------- pictures ----------
_imgs = {}
def picture(name):
    """A shot's background at 2x the frame (room to zoom without blur): a file, "grid" (navy blueprint grid) or a colour."""
    if name in _imgs: return _imgs[name]
    big = (W * 2, H * 2)
    if not name or name == 'grid':
        im = Image.new('RGB', big, (6, 16, 34)); d = ImageDraw.Draw(im)
        step = int(120 * S)
        for x in range(0, big[0], step): d.line([(x, 0), (x, big[1])], fill=(14, 32, 60), width=2)
        for y in range(0, big[1], step): d.line([(0, y), (big[0], y)], fill=(14, 32, 60), width=2)
    elif re.match(r'^#[0-9a-fA-F]{6}$', name):
        im = Image.new('RGB', big, tuple(int(name[i:i + 2], 16) for i in (1, 3, 5)))
    else:
        p = name if os.path.isabs(name) else D + name
        if not os.path.exists(p): sys.exit(f'missing image {name}: run vp explainer images')
        src = Image.open(p).convert('RGB')
        # cover the frame (crop the long side), then 2x
        r = max(big[0] / src.width, big[1] / src.height)
        src = src.resize((math.ceil(src.width * r), math.ceil(src.height * r)), Image.LANCZOS)
        x0, y0 = (src.width - big[0]) // 2, (src.height - big[1]) // 2
        im = src.crop((x0, y0, x0 + big[0], y0 + big[1]))
    _imgs[name] = im
    return im

def framed(im, z, fx, fy):
    """Crop a zoom z (1 = whole picture) around focus (fx, fy), kept inside the picture."""
    cw, ch = im.width / z, im.height / z
    x0 = min(max(fx * im.width - cw / 2, 0), im.width - cw)
    y0 = min(max(fy * im.height - ch / 2, 0), im.height - ch)
    return im.resize((W, H), Image.BILINEAR, box=(x0, y0, x0 + cw, y0 + ch))

SCENE_FPS = 30
_scenes = {}
def scene_frame(sid, t):
    """A shot's rendered scene (vp explainer scenes): PNG frames at 30 fps in scenes/<id>/, held on the last frame."""
    if sid not in _scenes:
        p = D + 'scenes/' + sid + '/'
        fr = sorted(p + f for f in os.listdir(p) if f.endswith('.png')) if os.path.isdir(p) else []
        # The review stills show the painted picture until a scene is rendered; only a build needs the frames.
        if not fr and mode != 'previews': sys.exit(f'shot uses scene "{sid}" but {p} has no frames: run vp explainer scenes')
        _scenes[sid] = fr
    fr = _scenes[sid]
    if not fr: return None
    im = Image.open(fr[min(int(t * SCENE_FPS), len(fr) - 1)])
    im = im.convert('RGBA') if im.mode in ('RGBA', 'LA', 'P') else im.convert('RGB')
    return im if im.size == (W, H) else im.resize((W, H), Image.BILINEAR)

def background(sh, t, dur):
    if sh.get('scene'):
        # The scene has its own camera: no push. Transparent frames sit on the painted picture (or the dark grid).
        sc = scene_frame(sh['scene'], t)
        img = sh.get('image') if sh.get('image') and (sh['image'] in ('grid',) or sh['image'].startswith('#') or os.path.exists(D + sh['image'])) else None
        if sc is None: return framed(picture(img), 1.0, 0.5, 0.5)
        if sc.mode == 'RGB': return sc
        base = framed(picture(img), 1.0, 0.5, 0.5).convert('RGBA')
        base.alpha_composite(sc)
        return base.convert('RGB')
    m = sh.get('motion') or {}
    u = t / max(dur, 0.01)
    z0, z1 = m.get('zoom', [1.0, 1.08])  # never a dead still: a slow push by default
    p0 = m.get('focus', [0.5, 0.5]); p1 = m.get('to', p0)
    e = u if m.get('ease', 'in-out') == 'linear' else 0.5 - 0.5 * math.cos(math.pi * min(max(u, 0), 1))
    z = z0 + (z1 - z0) * e; fx = p0[0] + (p1[0] - p0[0]) * e; fy = p0[1] + (p1[1] - p0[1]) * e
    frame = framed(picture(sh.get('image')), z, fx, fy)
    rv = sh.get('reveal')
    if rv:
        a = ease((t - rv.get('at', 1.0)) / rv.get('dur', 1.2)) if rv.get('ease', True) else min(max((t - rv.get('at', 1.0)) / rv.get('dur', 1.2), 0), 1)
        if a > 0: frame = Image.blend(frame, framed(picture(rv['image']), z, fx, fy), a)
    return frame

# ---------- overlays ----------
def P(path): return [(x * W, y * H) for x, y in path]
def along(pts, s):
    segs = list(zip(pts, pts[1:])); L = [math.dist(a, b) for a, b in segs]; tot = sum(L) or 1; s = s % tot
    for (a, b), l in zip(segs, L):
        if s <= l and l > 0: r = s / l; return (a[0] + (b[0] - a[0]) * r, a[1] + (b[1] - a[1]) * r), tot
        s -= l
    return pts[-1], tot

def flow(d, t, f):
    """Particles running along paths (normalised 0-1 points): the process, happening."""
    if t < f.get('from', 0) or t > f.get('until', 1e9): return
    c = col(f.get('color', 'blue'))
    if f.get('then') and t >= f['then'].get('at', 1e9): c = col(f['then']['color'])
    n = f.get('count', 12); speed = f.get('speed', 320) * S; r = f.get('size', 7) * S; trail = f.get('trail', 5)
    fade = ease((t - f.get('from', 0)) / 0.5)
    for pi, path in enumerate(f['paths']):
        pts = P(path); _, tot = along(pts, 0)
        for k in range(n):
            base = k * tot / n + pi * 37 * S
            for j in range(trail, -1, -1):
                (x, y), _ = along(pts, base + t * speed - j * 14 * S)
                a = int(255 * fade * (1 - j / (trail + 1))); rr = r * (1 - j / (trail + 2))
                d.ellipse([x - rr, y - rr, x + rr, y + rr], fill=c + (a,))

def tag(d, t, g):
    """A label on the picture, 84 px by default (readable on a phone)."""
    if t < g.get('at', 0) or t > g.get('until', 1e9): return
    a = ease((t - g.get('at', 0)) / 0.35)
    x, y = g['x'] * W, g['y'] * H
    f = F(g.get('size', 84), g['text']); c = col(g.get('color', 'white'))
    b = d.textbbox((x, y), g['text'], font=f, anchor='mm')
    d.rounded_rectangle([b[0] - 26 * S, b[1] - 16 * S, b[2] + 26 * S, b[3] + 16 * S], int(18 * S), fill=(14, 17, 22, int(215 * a)))
    d.text((x, y), g['text'], font=f, fill=c + (int(255 * a),), anchor='mm')
    if g.get('point'):
        px, py = g['point'][0] * W, g['point'][1] * H
        d.line([(x, b[3] + 16 * S), (px, py)], fill=c + (int(220 * a),), width=max(2, int(5 * S)))
        d.ellipse([px - 9 * S, py - 9 * S, px + 9 * S, py + 9 * S], fill=c + (int(255 * a),))

def caption(d, text, size=84):
    if not text: return
    f = F(size, text); x, y = 110 * S, H - 150 * S
    b = d.textbbox((x, y), text, font=f)
    d.rounded_rectangle([b[0] - 36 * S, b[1] - 24 * S, b[2] + 36 * S, b[3] + 28 * S], int(20 * S), fill=(14, 17, 22, 215))
    d.text((x, y), text, font=f, fill=COLORS['white'])

# A video may add its own drawing (bars, stacks, arrows): overlays.py next to shots.json, functions (d, t, ctx).
_custom = None
def custom(name):
    global _custom
    if _custom is None:
        p = D + 'overlays.py'
        if not os.path.exists(p): sys.exit(f'shot uses overlay "{name}" but {p} does not exist')
        spec = importlib.util.spec_from_file_location('overlays', p); _custom = importlib.util.module_from_spec(spec); spec.loader.exec_module(_custom)
    fn = getattr(_custom, name, None)
    if not fn: sys.exit(f'overlays.py has no function {name}')
    return fn
CTX = {'W': W, 'H': H, 'S': S, 'F': F, 'ease': ease, 'col': col, 'flow': flow, 'tag': tag, 'COLORS': COLORS}

# The end card's own words, in the language the narration is written in.
CARD_WORDS = {None: ('Watch next', 'Thanks for watching', 'Next video', 'Subscribe'),
              'te': ('తర్వాత చూడండి', 'చూసినందుకు ధన్యవాదాలు', 'తర్వాతి వీడియో', 'సబ్‌స్క్రైబ్ చేయండి'),
              'hi': ('आगे देखें', 'देखने के लिए धन्यवाद', 'अगला वीडियो', 'सब्सक्राइब करें')}
_card = {}
def end_card(t, last=None):
    """t seconds into the end card: the last picture blurs and dims (0.8 s), then the Next line and two marked areas
    where YouTube's end-screen elements go (a video on the left, Subscribe on the right)."""
    if 'base' not in _card:
        lastim = last if last is not None else frame_at(BODY - 1 / FPS, cap=False, card=False)[0]
        # zoomed a little before blurring, so the blur doesn't pull a dark rim in from the frame's edges
        z = lastim.resize((int(W * 1.12), int(H * 1.12))).crop((int(W * 0.06), int(H * 0.06), int(W * 0.06) + W, int(H * 0.06) + H))
        blur = z.filter(ImageFilter.GaussianBlur(28 * S))
        _card['last'] = lastim
        _card['base'] = Image.blend(blur, Image.new('RGB', (W, H), (8, 9, 12)), 0.55)
    u = ease(t / 0.8)
    im = Image.blend(_card['last'], _card['base'], u).convert('RGBA')
    a = int(255 * ease((t - 0.6) / 0.8))
    if a <= 0: return im.convert('RGB')
    lay = Image.new('RGBA', (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(lay, 'RGBA')
    ink = (240, 240, 242, a); soft = (240, 240, 242, int(a * 0.55))
    nxt = SPEC.get('next')
    w_next, w_thanks, w_video, w_sub = CARD_WORDS[script_of(' '.join(sh['line'] for sh in shots))]
    head = w_next if nxt else w_thanks
    d.text((W / 2, H * 0.17), head, font=F(64, head), fill=ink, anchor='mm')
    if nxt: d.text((W / 2, H * 0.17 + 70 * S), wrap(nxt, 48), font=F(34, nxt), fill=soft, anchor='ma', align='center')
    # YouTube's end-screen grid: a 16:9 video about 37% of the width, a round Subscribe about 15% of the height.
    vw = W * 0.37; vh = vw * 9 / 16; vx = W * 0.12; vy = H * 0.44
    d.rounded_rectangle((vx, vy, vx + vw, vy + vh), radius=14 * S, outline=soft, width=max(2, int(3 * S)))
    d.text((vx + vw / 2, vy + vh + 26 * S), w_video, font=F(28, w_video), fill=soft, anchor='ma')
    r = H * 0.115; cx = W * 0.72; cy = vy + vh / 2
    d.ellipse((cx - r, cy - r, cx + r, cy + r), outline=soft, width=max(2, int(3 * S)))
    d.text((cx, cy + r + 26 * S), w_sub, font=F(28, w_sub), fill=soft, anchor='ma')
    im.alpha_composite(lay)
    return im.convert('RGB')

# ---------- finish: grain and vignette over painted shots (scenes carry their own) ----------
FIN = SPEC.get('finish') or {}
GRAIN = FIN.get('grain', 0.05); VIG = FIN.get('vignette', 0.3)
_grain, _vig = [], None
def finish(im, frame_no):
    global _vig
    if VIG:
        if _vig is None:
            m = Image.radial_gradient('L').resize((W, H), Image.BILINEAR)  # 0 centre -> 255 edge
            m = m.point(lambda v: 255 - int(min(255, max(0, (v - 150) * 2.4)) * VIG))
            _vig = Image.merge('RGB', (m, m, m))
        im = ImageChops.multiply(im, _vig)
    if GRAIN:
        if not _grain:
            for i in range(4):
                n = Image.effect_noise((W // 2, H // 2), 255 * GRAIN * 1.6).resize((W, H), Image.NEAREST)
                _grain.append(Image.merge('RGB', (n, n, n)))
        im = ImageChops.overlay(im, _grain[frame_no % 4])
    return im

# ---------- joins: how a shot hands over to the next ----------
JOIN_S = {'push': 0.7, 'whip': 0.45, 'dissolve': 0.8}
def iris(u, fx, fy):
    m = Image.new("L", (W, H), 0); r = (u ** 2.2) * math.hypot(W, H)
    ImageDraw.Draw(m).ellipse([fx * W - r, fy * H - r, fx * W + r, fy * H + r], fill=255)
    return m.filter(ImageFilter.GaussianBlur(12 * S))
def join(out_im, in_im, kind, u, focus):
    fx, fy = focus
    if kind == 'dissolve': return Image.blend(out_im, in_im, ease(u))
    if kind == 'push':
        z = 1 + 2.2 * u * u
        out_z = framed(out_im, z, fx, fy).filter(ImageFilter.GaussianBlur(6 * S * u))
        return Image.composite(in_im, out_z, iris(u, fx, fy))
    if kind == 'whip':
        k = ease(u); dx = int(W * 0.9 * k); blur = max(1, int(40 * S * math.sin(math.pi * u)))
        canvas = Image.new('RGB', (W, H)); canvas.paste(out_im, (-dx, 0)); canvas.paste(in_im, (int(W * 0.9) - dx + int(W * 0.1), 0))
        small = canvas.resize((max(1, W // blur), H), Image.BILINEAR)
        return small.resize((W, H), Image.BILINEAR) if blur > 1 else canvas
    return out_im

def spoken(ws):
    """Words in the groups they are shown in: 3 at a time, and a sentence never shares a group with the next one."""
    out = []
    for w in ws:
        if not out or len(out[-1]) == 3 or out[-1][-1][0].rstrip('"\'\u201d\u2019)')[-1:] in ('.', '?', '!', '\u0964'): out.append([])
        out[-1].append(w)
    return out

def say(d, T, groups, x, y, px, room):
    """The words being said, big, centred on (x, y) and no wider than `room` px."""
    now = next((g for g in reversed(groups) if g[0][1] <= T), None)
    if not now or T > now[-1][2] + 0.6: return
    # One font for the whole video: a caption with only English words in a Telugu video keeps the Telugu font's letters.
    txt = ' '.join(w[0] for w in now); every = ' '.join(w[0] for g in groups for w in g); f = font_px(px, every)
    if (_FONT or script_of(every)) and d.textlength(txt, font=f) > room:  # long words: shrink so the line stays on screen
        f = font_px(max(px * 5 // 9, int(px * room / d.textlength(txt, font=f))), every)
    b = d.textbbox((x, y), txt, font=f, anchor='mm'); q = px / 72
    d.rounded_rectangle([b[0] - 28 * q, b[1] - 20 * q, b[2] + 28 * q, b[3] + 24 * q], 22 * q, fill=(0, 0, 0, 190))
    d.text((x, y), txt, font=f, fill=(255, 255, 255), anchor='mm')
SAID = None  # the spoken words of a tall video, grouped, read once
def said():
    global SAID
    if SAID is None: SAID = spoken(words()) if TALL and SPEC.get('captions', True) else []
    return SAID

# The host (host.json): a person laid over the shots. None = voice only, every frame as drawn.
HOST = host_layer.load(D, W, H, FPS)

def frame_at(T, cap=True, card=True, host=True, until=None):
    """The picture at T. until: the film leaves here, so a shot ending then hands over to nothing."""
    if card and END and T >= BODY: return end_card(T - BODY), shots[-1]
    k = next((i for i, (s, e) in enumerate(spans) if s <= T < e), len(spans) - 1)
    sh = shots[k]; s, e = spans[k]; t = T - s
    im = background(sh, t, e - s)
    if not sh.get('scene'): im = finish(im.convert('RGB'), int(T * FPS))
    kind = sh.get('join', 'cut'); d_join = JOIN_S.get(kind, 0)
    joining = k + 1 < len(shots) and d_join and t > (e - s) - d_join and (until is None or e < until - 0.2)
    if joining:
        nx = shots[k + 1]; n_im = background(nx, 0.0, spans[k + 1][1] - spans[k + 1][0])
        if not nx.get('scene'): n_im = finish(n_im.convert('RGB'), int(T * FPS))
        im = join(im.convert('RGB'), n_im.convert('RGB'), kind, (t - ((e - s) - d_join)) / d_join, sh.get('exit', [0.5, 0.5]))
    im = im.convert('RGBA')
    lay = Image.new('RGBA', (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(lay, 'RGBA')
    if not joining:  # labels and flows belong to their picture: they leave with it
        for f in sh.get('flows', []): flow(d, t, f)
        for name in ([sh['overlay']] if isinstance(sh.get('overlay'), str) else sh.get('overlay', [])): custom(name)(d, t, CTX)
        for g in sh.get('tags', []): tag(d, t, g)
    if cap: caption(d, sh.get('caption')); say(d, T, said(), W / 2, H * 0.78, int(72 * S), W - 120 * S)
    im.alpha_composite(lay)
    im = im.convert('RGB')
    return (HOST.over(im, sh, T, shots[k - 1] if k else None, t) if HOST and host else im), sh

# ---------- output ----------
def cleanup(path):
    """Stop in the studio (SIGTERM) or any exit: remove the half-made silent video."""
    import signal, atexit
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(143))
    atexit.register(lambda: os.path.exists(path) and os.remove(path))

def ffmpeg_pipe(out, w, h, fps, extra=()):
    return subprocess.Popen(['ffmpeg', '-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{w}x{h}', '-r', str(fps), '-i', '-',
                             *extra, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', out], stdin=subprocess.PIPE)

def words():
    """Spoken words with times, from the ElevenLabs character alignment."""
    p = D + 'voice/alignment.json'
    if not os.path.exists(p): return []
    al = json.load(open(p)); ch = al['characters']; st = al['character_start_times_seconds']; en = al['character_end_times_seconds']
    out, cur, t0 = [], '', None
    for c, a, b in zip(ch, st, en):
        if c.isspace():
            if cur: out.append((cur, t0, last)); cur = ''
            continue
        if not cur: t0 = a
        cur += c; last = b
    if cur: out.append((cur, t0, last))
    return out

def srt(path):
    ws = words(); cues = []; i = 0
    while i < len(ws):
        grp = ws[i:i + 7]
        # end a cue at a sentence end
        for j, w in enumerate(grp):
            if re.search(r'[.?!]$', w[0]) and j >= 2: grp = grp[:j + 1]; break
        cues.append((grp[0][1], grp[-1][2], ' '.join(w[0] for w in grp))); i += len(grp)
    ts = lambda x: f'{int(x // 3600):02d}:{int(x % 3600 // 60):02d}:{int(x % 60):02d},{int(x * 1000 % 1000):03d}'
    open(path, 'w').write(''.join(f'{n + 1}\n{ts(a)} --> {ts(b)}\n{t}\n\n' for n, (a, b, t) in enumerate(cues)))

def backdrop(sh):
    """The files a shot's background is read from."""
    names = [sh.get('image'), (sh.get('reveal') or {}).get('image')]
    files = [n if os.path.isabs(n) else D + n for n in names if n and n != 'grid' and not n.startswith('#')]
    return [drawn.mark(p) for p in files + ([D + 'scenes/' + sh['scene']] if sh.get('scene') else [])]

def shot_marks(runs):
    """One fingerprint per shot (and the end card): all its frames are made from. What frame_at reads belongs here."""
    base = [drawn.tools(), W, H, FPS, _FONT, SPEC.get('finish')]
    # where the host sits is asked per shot below: moving it in one shot leaves the others as they are
    host = [{k: v for k, v in HOST.spec.items() if k not in ('name', 'plan', 'layout', 'first', 'last', 'intents', 'shots')}, drawn.mark(D + 'voice/voice.mp3'), drawn.mark(D + 'host')] if HOST else None
    out = []
    for k, (sh, (s, e)) in enumerate(zip(shots, spans)):
        run = runs[k]
        mine = [drawn.seen(sh), len(run), round(e - s, 4), round(run[0] / FPS - s, 4) if run else 0, backdrop(sh), drawn.mark(D + 'overlays.py') if sh.get('overlay') else None]
        # a join shows the first moment of the next shot
        nxt = [drawn.behind(shots[k + 1]), backdrop(shots[k + 1])] if k + 1 < len(shots) and JOIN_S.get(sh.get('join', 'cut')) else None
        # the host moves with the voice, so its frames also depend on when the shot comes
        was = HOST.came_from(sh, shots[k - 1] if k else None) if HOST else None
        person = [host, HOST.layout(sh), was, round(s, 4)] if HOST and (was or HOST.layout(sh) != 'hidden') else None
        # a tall video shows the words being said, so it also depends on which come and when
        voiced = [round(s, 4), [g for g in said() if g[-1][2] + 0.6 >= s - 2 and g[0][1] < e + 2]] if said() else None
        out.append(drawn.fingerprint(base, mine, nxt, person, *([voiced] if voiced else [])))
    if END: out.append(drawn.fingerprint(out[-1], 'end card', END, SPEC.get('next'), script_of(' '.join(sh['line'] for sh in shots))))
    return out

def build():
    out = arg('out'); silent = out + '.video.mp4'; cleanup(silent)
    keep = arg('keep') or tempfile.mkdtemp(prefix='vp-shots-')
    os.makedirs(keep, exist_ok=True)
    if not arg('keep'):
        import atexit; atexit.register(shutil.rmtree, keep, True)
    n = int(TOTAL * FPS); names = [str(sh['id']) for sh in shots] + (['the end card'] if END else [])
    runs = [[] for _ in names]  # which frames belong to which shot, the way frame_at picks them
    for i in range(n):
        T = i / FPS
        runs[len(shots) if END and T >= BODY else next((k for k, (s, e) in enumerate(spans) if s <= T < e), len(spans) - 1)].append(i)
    pieces = [(os.path.join(keep, m + '.mp4'), r, name) for m, r, name in zip(shot_marks(runs), runs, names) if r]
    todo = [x for x in pieces if not os.path.exists(x[0])]
    if len(todo) < len(pieces):
        print(f"{len(pieces) - len(todo)} of {len(pieces)} shots are as they were; drawing {', '.join(x[2] for x in todo) or 'nothing'}", flush=True)
    total = sum(len(r) for _, r, _ in todo); done = 0; last = -1
    for path, frames, name in todo:
        half = path + '.part.mp4'; cleanup(half)
        p = ffmpeg_pipe(half, W, H, FPS)
        for i in frames:
            p.stdin.write(frame_at(i / FPS)[0].tobytes())
            pct = int(100 * done / total) // 10 * 10; done += 1
            if pct != last: last = pct; print(f'frames {pct}%', flush=True)
        p.stdin.close(); p.wait()
        if p.returncode: sys.exit('ffmpeg failed while encoding frames')
        os.replace(half, path)
    drawn.join([x[0] for x in pieces], n, silent)
    mix(silent, out)
    # Shots that are not in this video any more. The opening is part of a longer one: it clears nothing.
    if not arg('until'):
        mine = {os.path.basename(x[0]) for x in pieces}
        for f in os.listdir(keep):
            if f not in mine: os.remove(os.path.join(keep, f))

def endcard():
    """A built video + the end card, without drawing its shots again: its picture is cut at the last shot's end, the
    card is drawn from its last frame, and the sound is mixed again over the new length."""
    src, out = arg('in'), arg('out')
    if not END: sys.exit('--end-card is 0: nothing to add')
    probe = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,r_frame_rate', '-of', 'json', src], capture_output=True, text=True)
    st = json.loads(probe.stdout)['streams'][0]; w, h = st['width'], st['height']; num, den = st['r_frame_rate'].split('/'); fps = round(int(num) / int(den))
    if (w, h, fps) != (W, H, FPS): sys.exit(f'{src} is {w}x{h} at {fps} fps, the spec says {W}x{H} at {FPS}: build it again instead')
    body, card, silent = out + '.body.mp4', out + '.card.mp4', out + '.video.mp4'
    for f in (body, card, silent): cleanup(f)
    # the body: re-encoded to the last shot's end (an earlier end card or tail is dropped), same settings as build
    r = subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', src, '-an', '-t', f'{BODY:.3f}', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-r', str(FPS), body])
    if r.returncode: sys.exit('ffmpeg failed while cutting the video')
    lastpng = out + '.last.png'; cleanup(lastpng)
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-sseof', '-0.2', '-i', body, '-update', '1', '-frames:v', '1', lastpng], check=True)
    lastim = Image.open(lastpng).convert('RGB')
    p = ffmpeg_pipe(card, W, H, FPS)
    for i in range(int(END * FPS)): p.stdin.write(end_card(i / FPS, lastim).tobytes())
    p.stdin.close(); p.wait()
    if p.returncode: sys.exit('ffmpeg failed while encoding the end card')
    lst = out + '.list.txt'; cleanup(lst)
    open(lst, 'w').write(f"file '{os.path.abspath(body)}'\nfile '{os.path.abspath(card)}'\n")
    r = subprocess.run(['ffmpeg', '-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', lst, '-c', 'copy', silent])
    if r.returncode: sys.exit('ffmpeg failed while joining the end card')
    mix(silent, out)

def mix(silent, out, voice=None, total=None):
    """Adds the sound. voice, total: a Short's own voice track and length (no end card, no whooshes)."""
    TOTAL, END, marks = (total, 0, []) if voice else (globals()['TOTAL'], globals()['END'], list(zip(shots, spans)))
    voice = voice or D + 'voice/voice.mp3'
    # sound: voice, a music bed ducked under it, a whoosh on the shots that ask for one, a limiter
    ins = ['-i', silent, '-i', voice]; fc = []; mix = ['[vo]']
    music, whoosh = arg('music'), arg('whoosh')
    if music and os.path.exists(music):
        # the bed is looped inside the graph (aloop), never with -stream_loop: the studio's ffmpeg 6.0 writes the whole file
        # and then never exits when a looped input meets the mix, with or without an input -t (seen on the Mac)
        ins += ['-i', music]
        fade = 5 if END else 3  # over an end card the music carries it and fades out slowly
        v = SPEC.get('musicVolume', 0.22)
        # on the end card nothing talks over it: the bed comes up (to twice its level over 1.5 s) and then fades out
        vol = f"volume='{v}*(1+clip((t-{BODY:.2f})/1.5,0,1))':eval=frame" if END else f'volume={v}'
        fc += [f"[2]aloop=loop=-1:size=2147483647,atrim=0:{TOTAL:.2f},asetpts=N/SR/TB,{vol},afade=t=in:d=2,afade=t=out:st={max(0, TOTAL - fade):.2f}:d={fade}[bed]", f'[1]apad=whole_dur={TOTAL:.2f},asplit[vo][sc]',
               '[bed][sc]sidechaincompress=threshold=0.05:ratio=6:attack=20:release=400[duck]']
        mix.append('[duck]')
    else:
        fc.append(f'[1]apad=whole_dur={TOTAL:.2f}[vo]')
    if whoosh and os.path.exists(whoosh):
        for j, (sh, (s, _)) in enumerate(marks):
            if not sh.get('whoosh'): continue
            idx = ins.count('-i')
            ins += ['-i', whoosh]; ms = int(max(0, s - 0.35) * 1000)
            fc.append(f'[{idx}]volume=0.5,adelay={ms}|{ms}[h{j}]'); mix.append(f'[h{j}]')
    fc.append(''.join(mix) + f'amix=inputs={len(mix)}:normalize=0,alimiter=limit=0.95[a]')
    r = subprocess.run(['ffmpeg', '-nostdin', '-y', '-v', 'error', *ins, '-filter_complex', ';'.join(fc), '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-t', f'{TOTAL:.2f}', out])
    os.remove(silent)
    if r.returncode: sys.exit('ffmpeg failed while mixing the sound')
    if arg('srt'): srt(arg('srt'))
    print(f'done {out} {TOTAL:.1f} s', flush=True)

def sheet():
    cols, rows = 4, 4; tw = 270 if TALL else 480; th = int(tw * H / W)
    out = Image.new('RGB', (cols * tw, rows * th), (0, 0, 0)); d = ImageDraw.Draw(out)
    for i in range(cols * rows):
        T = TOTAL * (i + 0.5) / (cols * rows)
        im, sh = frame_at(T); out.paste(im.resize((tw, th)), ((i % cols) * tw, (i // cols) * th))
        d.text(((i % cols) * tw + 8, (i // cols) * th + 6), f"shot {sh['id']} · {T:.1f}s", fill=(255, 255, 0))
    out.save(arg('out')); print('done', arg('out'))

def previews():
    """One still per shot, every layer in place (picture, reveal, scene, overlays, tags), for the image review board."""
    out = arg('out-dir'); os.makedirs(out, exist_ok=True)
    only = set(arg('only').split(',')) if arg('only') else None
    for k, sh in enumerate(shots):
        if only and str(sh['id']) not in only: continue
        s, e = spans[k]
        im, _ = frame_at(s + (e - s) * 0.65, cap=False)
        im.save(os.path.join(out, f"{sh['id']}.jpg"), quality=82)
    print('done', out, flush=True)

# What the apps draw over a tall video (YouTube Shorts, Instagram Reels, LinkedIn): nothing to read above or below this.
SAFE = (0.12, 0.75)
FASTEST = 2  # a shot under a new line plays at most this fast (shortPlan keeps to it too)

def short():
    """One Short from its plan: stretches of the video played one after another, with their own words and sound."""
    plan = json.load(open(arg('plan'))); cut = plan['cut']; VW, VH = 1080, 1920
    groups = spoken([tuple(w) for w in plan['words']]); total = plan['seconds']
    # focus: one x (0-1) for the whole Short, or keyframes [[seconds into it, x], ...]: the crop pans smoothly between them
    fk = cut.get('focus', 0.5)
    keys = sorted([(float(k[0]), float(k[1])) for k in fk]) if isinstance(fk, list) else [(0.0, float(fk))]
    def fx_at(t):
        if t <= keys[0][0]: return keys[0][1]
        for (t0, x0), (t1, x1) in zip(keys, keys[1:]):
            if t <= t1:
                u = (t - t0) / max(t1 - t0, 1e-6); u = u * u * (3 - 2 * u)
                return x0 + (x1 - x0) * u
        return keys[-1][1]
    # frame "fit": the whole picture (or a "box": [x, y, w, h] of it) across the full width, on a plain background
    # ("bg": [r, g, b]); the hook stays above it all along and the captions sit below it. Default "crop".
    fit = cut.get('frame') == 'fit'; bg = tuple(cut.get('bg') or [14, 20, 36]) + (255,)
    boxes = [st.get('box') or cut.get('box') or [0, 0, W, H] for st in plan['stretches']]
    top, bottom = SAFE[0] * VH, SAFE[1] * VH
    # One layout for the whole Short, so the words never jump between stretches: sized for its tallest picture.
    tall = max(round(VW * b[3] / b[2]) for b in boxes) if fit else 0
    mid = max(top + 170 + tall / 2, (top + bottom) / 2)
    hook_y = max(top + 50, (top + mid - tall / 2) / 2) if fit else 260
    cap_y = min(mid + tall / 2 + 100, bottom - 50) if fit else VH * 0.72
    out = arg('out'); silent = out + '.video.mp4'; track = out + '.voice.wav'; fps = SPEC.get('fps', 30)
    cleanup(silent); cleanup(track)
    p = ffmpeg_pipe(silent, VW, VH, fps)
    for i in range(int(total * fps)):
        t = i / fps
        k = next((n for n, st in enumerate(plan['stretches']) if t < st['end']), len(plan['stretches']) - 1); st = plan['stretches'][k]
        # A joined piece plays at its own speed and holds its last picture; under a new line the shot is stretched to the line.
        into = t - st['at']; T = st['from'] + (into * min(max((st['to'] - st['from']) / (st['end'] - st['at']), 0.6), FASTEST) if plan['written'] else into)
        T = min(T, st['to'] - 1 / fps)
        im, sh = frame_at(T, cap=False, host=False, until=st['to'])
        if fit:
            bx, by, bw, bh = boxes[k]; ph = round(VW * bh / bw)
            v = Image.new('RGBA', (VW, VH), bg)
            v.paste(im.resize((VW, ph), Image.LANCZOS, box=(bx, by, bx + bw, by + bh)).convert('RGBA'), (0, round(mid - ph / 2)))
        else:
            cw = H * 9 / 16; x0 = min(max(fx_at(t) * W - cw / 2, 0), W - cw)
            v = im.resize((VW, VH), Image.BILINEAR, box=(x0, 0, x0 + cw, H)).convert('RGBA')
        if HOST and not plan['written']: v = HOST.over_short(v.convert('RGB'), sh, T, cap_y).convert('RGBA')
        lay = Image.new('RGBA', (VW, VH), (0, 0, 0, 0)); d = ImageDraw.Draw(lay, 'RGBA')
        if cut.get('hook') and (fit or t < 2.5):
            f = font_px(72, cut['hook'])
            hb = d.multiline_textbbox((VW / 2, hook_y), wrap(cut['hook'], 18), font=f, anchor='mm', align='center')
            d.rounded_rectangle([hb[0] - 30, hb[1] - 24, hb[2] + 30, hb[3] + 24], 24, fill=(0, 0, 0, 200))
            d.multiline_text((VW / 2, hook_y), wrap(cut['hook'], 18), font=f, fill=(255, 255, 255), anchor='mm', align='center')
        # captions: the words being said, 3 at a time, big (fit: below the picture)
        say(d, t, groups, VW / 2, cap_y, 72, VW - 120)
        v.alpha_composite(lay); p.stdin.write(v.convert('RGB').tobytes())
    p.stdin.close(); p.wait()
    if p.returncode: sys.exit('ffmpeg failed while encoding frames')
    # The voice: its pieces at their places, with a soft edge so a join never clicks.
    n = len(plan['sound'])
    fc = ';'.join([f'[0]asplit={n}' + ''.join(f'[i{j}]' for j in range(n))] + [
        f"[i{j}]atrim={x['from']}:{x['to']},asetpts=PTS-STARTPTS,afade=t=in:d=0.02,areverse,afade=t=in:d=0.03,areverse,adelay={int(x['at'] * 1000)}:all=1[p{j}]" for j, x in enumerate(plan['sound'])]
        + [''.join(f'[p{j}]' for j in range(n)) + f'amix=inputs={n}:normalize=0,apad=whole_dur={total}[a]'])
    r = subprocess.run(['ffmpeg', '-nostdin', '-y', '-v', 'error', '-i', plan['voice'], '-filter_complex', fc, '-map', '[a]', '-t', str(total), track])
    if r.returncode: sys.exit('ffmpeg failed while joining the voice')
    mix(silent, out, voice=track, total=total)

def wrap(s, n):
    out, line = [], ''
    for w in s.split():
        if len(line) + len(w) + 1 > n and line: out.append(line); line = w
        else: line = (line + ' ' + w).strip()
    return '\n'.join(out + [line])

{'build': build, 'endcard': endcard, 'sheet': sheet, 'short': short, 'previews': previews}[mode]()
