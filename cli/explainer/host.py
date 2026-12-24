"""The host's picture over a video: videos/<slug>/host.json (src/explainer/host.ts is its schema).

Used by build.py. SOURCES has one class per kind of host, each giving the host's own frame at a time, and the host cut
out of their background; LAYOUTS has one function per layout: (picture, host frame, spec) -> picture, where the layouts
in STANDS get the cut-out. A recording is read straight from its file as frames are
needed (no frames on disk): in order while a video is built, by a jump for stills.
"""
import array, io, json, math, os, subprocess, sys
from PIL import Image, ImageChops, ImageDraw, ImageFilter

MARGIN = 0.025  # src/explainer/host.ts cornerBox uses the same
SIDE = 0.32     # the side panel's share of the width
RING = (255, 255, 255, 255)


class Frames:
    """Frames of video files through one ffmpeg filter, by time: read in order, or by a jump."""
    def __init__(self, paths, offset, graph, w, h, fps, mode):
        self.paths, self.offset, self.graph, self.w, self.h, self.fps, self.mode = paths, offset, graph, w, h, fps, mode
        self.size = w * h * len(mode); self.p, self.next, self.im = None, 0, None

    def _open(self, n):
        self.close()
        at = f'{self.offset + n / self.fps:.4f}'
        self.p = subprocess.Popen(['ffmpeg', '-nostdin', '-v', 'error', *(x for p in self.paths for x in ('-ss', at, '-i', p)), '-an', '-filter_complex', self.graph,
                                   '-f', 'rawvideo', '-pix_fmt', {'RGB': 'rgb24', 'RGBA': 'rgba'}[self.mode], '-'], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, bufsize=self.size)
        self.next = n

    def at(self, t):
        """The frame at t seconds of the narration; None once the video is over."""
        n = int(round(t * self.fps))
        if self.im is not None and n == self.next - 1: return self.im
        # a short way ahead is read through; anything else is a jump
        if self.p is None or n < self.next or n > self.next + 3 * self.fps: self._open(n)
        data = b''
        while self.next <= n:
            data = self.p.stdout.read(self.size); self.next += 1
            if len(data) < self.size: self.im = None; return None
        self.im = Image.frombytes(self.mode, (self.w, self.h), data)
        return self.im

    def close(self):
        if self.p: self.p.stdout.close(); self.p.terminate(); self.p.wait(); self.p = None


class Take:
    """A person's recording, at the build's size and rate."""
    def __init__(self, folder, spec, w, h, fps):
        if not spec.get('take'): sys.exit('the host is a person, and there is no recording of them yet (vp explainer host <slug> --take <recording>)')
        self.folder, self.spec, self.fps, self.H, self.W = folder, spec, fps, h, w
        self.path, self.offset = folder + spec['take'], spec.get('offset', 0)
        if not os.path.exists(self.path): sys.exit(f'the host\'s recording {self.path} is missing: put it back, or take the host out (vp explainer host <slug> --off)')
        # one frame, turned the way the phone was held, tells the shape
        first = subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-i', self.path, '-frames:v', '1', '-f', 'image2pipe', '-c:v', 'png', '-'], capture_output=True).stdout
        self.shape = Image.open(io.BytesIO(first)).size if first else (w, h)
        sw, sh = self.shape
        if sw < sh: fw = max(2, round(h * sw / sh)); graph = f'fps={fps},scale={fw}:{h}'  # held upright: the whole frame, as tall as the picture
        else: fw = w; graph = f'fps={fps},scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h}'
        self.frames, self.cut = Frames([self.path], self.offset, graph, fw, h, fps, 'RGB'), None

    def frame(self, t): return self.frames.at(t)

    def figure(self, t):
        """The person without their background, cropped to the box they stay in."""
        if not self.cut:
            matte = self.folder + (self.spec.get('matte') or '')
            if not self.spec.get('matte') or not os.path.exists(matte): sys.exit('the host is not cut out of their background yet: vp explainer host <slug> --cut-out')
            x0, y0, x1, y1 = self.spec.get('person') or (0, 0, 1, 1)
            sw, sh = self.shape; bw, bh = (x1 - x0) * sw, (y1 - y0) * sh
            h = round(self.H * STANDS['close'][2]); k = min(h / bh, self.W * 0.62 / bw)  # never drawn larger than this
            fw, fh = round(sw * k), round(sh * k); cw, ch = max(2, round(bw * k)), max(2, round(bh * k))
            box = f'crop={min(cw, fw)}:{min(ch, fh)}:{min(round(x0 * fw), fw - min(cw, fw))}:{min(round(y0 * fh), fh - min(ch, fh))}'
            graph = f'[0:v]fps={self.fps},scale={fw}:{fh},{box},format=rgb24[v];[1:v]fps={self.fps},scale={fw}:{fh}:flags=bicubic,{box},format=gray[m];[v][m]alphamerge'
            self.cut = Frames([self.path, matte], self.offset, graph, min(cw, fw), min(ch, fh), self.fps, 'RGBA')
            self.soft = _soft_sides(self.cut.w, self.cut.h, x0 < 0.012, x1 > 0.988)
        im = self.cut.at(t)
        if im and self.soft: im = im.copy(); im.putalpha(ImageChops.multiply(im.getchannel('A'), self.soft))
        return im


def _soft_sides(w, h, left, right):
    """Where the recording's own edge cuts the person, the cut fades instead of ending in a straight line."""
    if not (left or right): return None
    row = Image.new('L', (w, 1), 255); n = max(2, w // 12)
    for i in range(n):
        v = int(255 * i / n)
        if left: row.putpixel((i, 0), v)
        if right: row.putpixel((w - 1 - i, 0), v)
    return row.resize((w, h))


class Character:
    """A drawn host: four pictures of one drawing (mouth closed, half, open; eyes shut), the mouth following the narration."""
    STEP = 0.08   # seconds a mouth shape holds: faster reads as a flicker
    BLINK = (3.7, 0.13)

    def __init__(self, folder, spec, w, h, fps):
        self.w, self.h = w, h
        ground = Image.new('RGB', (w, h), spec.get('ground', '#f2efe6'))
        self.pics, self.cuts = {}, {}
        for name in ('closed', 'half', 'open', 'blink'):
            path = f'{folder}host/{name}.png'
            if not os.path.exists(path): sys.exit(f'the host\'s picture {path} is missing: pick the host again (vp explainer host <slug> --use <name>)')
            im = Image.open(path).convert('RGBA'); k = h / im.height
            im = im.resize((round(im.width * k), h), Image.LANCZOS)
            self.cuts[name] = im.crop(im.getchannel('A').getbbox() or (0, 0, *im.size))
            # up and down by a few pixels while talking: two heights are enough
            for up in (0, 1):
                f = ground.copy(); f.paste(im, ((w - im.width) // 2, round(h * (0.02 - 0.008 * up))), im); self.pics[name, up] = f
        self.levels = self._levels(folder + 'voice/voice.mp3')

    def _levels(self, path):
        """How loud the voice is in each step, 0-1 against its own loud parts."""
        if not os.path.exists(path): return []
        rate = 8000; n = int(rate * self.STEP)
        pcm = subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-i', path, '-ac', '1', '-ar', str(rate), '-f', 's16le', '-'], capture_output=True).stdout
        a = array.array('h'); a.frombytes(pcm[:len(pcm) // 2 * 2])
        if sys.byteorder == 'big': a.byteswap()
        rms = [math.sqrt(sum(x * x for x in a[i:i + n]) / n) for i in range(0, len(a) - n + 1, n)]
        loud = sorted(rms)[int(len(rms) * 0.9)] if rms else 0
        return [min(1, x / loud) if loud > 50 else 0 for x in rms]

    def mouth(self, t):
        i = int(t / self.STEP + 1e-6); v = self.levels[i] if 0 <= i < len(self.levels) else 0
        return 'open' if v > 0.62 else 'half' if v > 0.18 else 'closed'

    def _now(self, t):
        m = self.mouth(t); every, shut = self.BLINK
        return ('blink' if m == 'closed' and t % every < shut else m), (1 if m == 'open' else 0)

    def frame(self, t): return self.pics[self._now(t)]

    def figure(self, t): return self.cuts[self._now(t)[0]]


SOURCES = {'recording': Take, 'character': Character}

_masks = {}
def _disc(px):
    if px not in _masks:
        m = Image.new('L', (px * 4, px * 4), 0); ImageDraw.Draw(m).ellipse((0, 0, px * 4 - 1, px * 4 - 1), fill=255)
        _masks[px] = m.resize((px, px), Image.LANCZOS)
    return _masks[px]


def _around(host, spec, w, h, zoom):
    """A w:h crop of the host's frame around the face, as large as zoom allows."""
    fx, fy = spec.get('face', [0.5, 0.4])
    ch = host.height / zoom; cw = ch * w / h
    if cw > host.width: cw = host.width; ch = cw * h / w
    x0 = min(max(fx * host.width - cw / 2, 0), host.width - cw); y0 = min(max(fy * host.height - ch / 2, 0), host.height - ch)
    return host.resize((w, h), Image.BILINEAR, box=(x0, y0, x0 + cw, y0 + ch))


def window(im, host, spec, x, y, px):
    """The round window, px wide, its top left at x, y."""
    ring = max(2, px // 40)
    im.paste(RING[:3], (x, y, x + px, y + px), _disc(px))
    inner = px - 2 * ring
    im.paste(_around(host, spec, inner, inner, spec.get('zoom', 1.6)), (x + ring, y + ring), _disc(inner))
    return im


def corner(im, host, spec):
    W, H = im.size; px = int(W * spec.get('size', 0.17)); m = int(W * MARGIN); c = spec.get('corner', 'bottom-right')
    return window(im, host, spec, W - m - px if c.endswith('right') else m, H - m - px if c.startswith('bottom') else m, px)


def placed(im, host, spec):
    W, H = im.size; w = spec.get('window', {'x': 0.8, 'y': 0.75, 'size': 0.2}); px = int(W * w['size'])
    return window(im, host, spec, round(W * w['x'] - px / 2), round(H * w['y'] - px / 2), px)


def side(im, host, spec):
    W, H = im.size; pw = int(W * SIDE); left = W - pw; ph = round(H * left / W)
    # the picture keeps its shape; the bands above and below are its own colours, dimmed
    out = im.resize((W // 32, H // 32), Image.BILINEAR).resize((W, H), Image.BICUBIC).point(lambda v: int(v * 0.45))
    out.paste(im.resize((left, ph), Image.LANCZOS), (0, (H - ph) // 2))
    out.paste(_around(host, spec, pw, H, 1), (left, 0))
    return out


def panel(im, host, spec):
    W, H = im.size; pw = int(W * SIDE); out = im.copy()
    out.paste(_around(host, spec, pw, H, 1), (W - pw, 0))
    return out


def full(im, host, spec):
    if host.size == im.size: return host.copy()
    # an upright recording: whole, over its own colours
    W, H = im.size
    out = _around(host, spec, W, H, 1).resize((W // 32, H // 32), Image.BILINEAR).resize((W, H), Image.BICUBIC).point(lambda v: int(v * 0.45))
    out.paste(host, ((W - host.width) // 2, 0))
    return out


# Where a cut-out host stands: the middle and the top of the person, and their height, as shares of the frame. A height
# over 1 - top runs out below the frame: nearer.
STANDS = {'front': (0.815, 0.19, 0.81), 'close': (0.79, 0.1, 1.12), 'centre': (0.5, 0.52, 0.62)}


def _stand(im, figure, place):
    W, H = im.size; mid, top, tall = place
    h = H * tall; w = h * figure.width / figure.height; most = W * (0.46 + 0.14 * max(0, tall - 0.81) / 0.31)
    if w > most: h *= most / w; w = most; top = max(top, 1 - h / H)  # a wide person (an instrument, open arms) stays off the notes
    x = min(mid * W - w / 2, W * 1.03 - w)
    f = figure.resize((max(1, round(w)), max(1, round(h))), Image.BILINEAR)
    out = im.copy()
    # a soft shade behind them lifts them off the picture
    k = 8; pad = W // 40; shade = Image.new('L', ((f.width + 2 * pad) // k, (f.height + 2 * pad) // k), 0)
    shade.paste(f.getchannel('A').resize((f.width // k, f.height // k)), (pad // k, pad // k))
    shade = shade.filter(ImageFilter.GaussianBlur(pad / k / 2)).point(lambda v: int(v * 0.4)).resize((shade.width * k, shade.height * k), Image.BILINEAR)
    at = (round(x), round(top * H))
    out.paste((8, 6, 14), (at[0] - pad, at[1] - pad), shade); out.paste(f.convert('RGB'), at, f.getchannel('A'))
    return out


def front(im, figure, spec): return _stand(im, figure, STANDS['front'])
def close(im, figure, spec): return _stand(im, figure, STANDS['close'])
def centre(im, figure, spec): return _stand(im, figure, STANDS['centre'])


LAYOUTS = {'corner': corner, 'side': side, 'full': full, 'hidden': lambda im, host, spec: im, 'front': front, 'close': close, 'centre': centre, 'window': placed, 'panel': panel}
GLIDE = 0.7  # seconds from one layout to the next, when host.json says ease


class Host:
    def __init__(self, folder, w, h, fps):
        self.spec = json.load(open(folder + 'host.json'))
        ids = [str(s['id']) for s in json.load(open(folder + 'shots.json'))['shots']]
        self.ends = {ids[-1]: self.spec.get('last'), **({ids[0]: self.spec['first']} if self.spec.get('first') else {})}
        self.source = SOURCES[self.spec.get('kind', 'recording')](folder, self.spec, w, h, fps)

    def layout(self, shot):
        """The shot's own layout, else the first or last shot's, else its intent's, else the video's (host.ts layoutOf)."""
        s, id = self.spec, str(shot['id'])
        return s.get('shots', {}).get(id) or self.ends.get(id) or s.get('intents', {}).get(shot.get('intent')) or s.get('layout', 'corner')

    def _draw(self, im, name, t):
        if name == 'hidden': return im
        fr = self.source.figure(t) if name in STANDS else self.source.frame(t)
        return LAYOUTS[name](im, fr, self.spec) if fr else im

    def came_from(self, shot, before):
        """The layout this shot glides in from; None when it starts in its own."""
        return self.layout(before) if self.spec.get('ease') and before and self.layout(before) != self.layout(shot) else None

    def over(self, im, shot, t, before=None, into=0):
        """The finished picture with the host in it, `into` seconds after the shot began. After a recording ends, the picture alone."""
        name, was = self.layout(shot), self.came_from(shot, before)
        if not was or into >= GLIDE: return self._draw(im, name, t)
        u = into / GLIDE
        if name in STANDS and was in STANDS:
            fr = self.source.figure(t); u = u * u * (3 - 2 * u)
            return _stand(im, fr, [a + (b - a) * u for a, b in zip(STANDS[was], STANDS[name])]) if fr else im
        # one leaves, then the other comes: never two of the same person
        return Image.blend(im, self._draw(im, was, t), 1 - 2 * u) if u < 0.5 else Image.blend(im, self._draw(im, name, t), 2 * u - 1)

    def over_short(self, im, shot, t, captions_y):
        """A vertical cut: the host fills the frame in a full shot, else sits in a window above the captions."""
        name = self.layout(shot)
        fr = self.source.frame(t) if name != 'hidden' else None
        if not fr: return im
        W, H = im.size
        if name == 'full': return _around(fr, self.spec, W, H, 1)
        px = int(W * 0.34)
        return window(im, fr, self.spec, int(W * 0.05), int(captions_y - H * 0.06 - px), px)


def load(folder, w, h, fps): return Host(folder, w, h, fps) if os.path.exists(folder + 'host.json') else None
