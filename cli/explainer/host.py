"""The host's picture over a video: videos/<slug>/host.json (src/explainer/host.ts is its schema).

Used by build.py. SOURCES has one class per kind of host, each giving the host's own frame at a time; LAYOUTS has one
function per layout: (picture, host frame, spec) -> picture. A recording is read straight from its file as frames are
needed (no frames on disk): in order while a video is built, by a jump for stills.
"""
import array, json, math, os, subprocess, sys
from PIL import Image, ImageDraw

MARGIN = 0.025  # src/explainer/host.ts cornerBox uses the same
SIDE = 0.32     # the side panel's share of the width
RING = (255, 255, 255, 255)


class Take:
    """Frames of a video file at the build's size and rate, by time."""
    def __init__(self, folder, spec, w, h, fps):
        if not spec.get('take'): sys.exit('the host is a person, and there is no recording of them yet (vp explainer host <slug> --take <recording>)')
        self.path, self.offset, self.w, self.h, self.fps = folder + spec['take'], spec.get('offset', 0), w, h, fps
        if not os.path.exists(self.path): sys.exit(f'the host\'s recording {self.path} is missing: put it back, or take the host out (vp explainer host <slug> --off)')
        self.p, self.next, self.im = None, 0, None

    def _open(self, n):
        self.close()
        # cover the frame: scaled up to fill, then cut to size
        vf = f'fps={self.fps},scale={self.w}:{self.h}:force_original_aspect_ratio=increase,crop={self.w}:{self.h}'
        self.p = subprocess.Popen(['ffmpeg', '-nostdin', '-v', 'error', '-ss', f'{self.offset + n / self.fps:.4f}', '-i', self.path, '-an', '-vf', vf,
                                   '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, bufsize=self.w * self.h * 3)
        self.next = n

    def frame(self, t):
        """The frame at t seconds of the narration; None once the take is over."""
        n = int(round(t * self.fps))
        if self.im is not None and n == self.next - 1: return self.im
        # a short way ahead is read through; anything else is a jump
        if self.p is None or n < self.next or n > self.next + 3 * self.fps: self._open(n)
        size = self.w * self.h * 3; data = b''
        while self.next <= n:
            data = self.p.stdout.read(size); self.next += 1
            if len(data) < size: self.im = None; return None
        self.im = Image.frombytes('RGB', (self.w, self.h), data)
        return self.im

    def close(self):
        if self.p: self.p.stdout.close(); self.p.terminate(); self.p.wait(); self.p = None


class Character:
    """A drawn host: four pictures of one drawing (mouth closed, half, open; eyes shut), the mouth following the narration."""
    STEP = 0.08   # seconds a mouth shape holds: faster reads as a flicker
    BLINK = (3.7, 0.13)

    def __init__(self, folder, spec, w, h, fps):
        self.w, self.h = w, h
        ground = Image.new('RGB', (w, h), spec.get('ground', '#f2efe6'))
        self.pics = {}
        for name in ('closed', 'half', 'open', 'blink'):
            path = f'{folder}host/{name}.png'
            if not os.path.exists(path): sys.exit(f'the host\'s picture {path} is missing: pick the host again (vp explainer host <slug> --use <name>)')
            im = Image.open(path).convert('RGBA'); k = h / im.height
            im = im.resize((round(im.width * k), h), Image.LANCZOS)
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

    def frame(self, t):
        m = self.mouth(t); every, shut = self.BLINK
        up = 1 if m == 'open' else 0
        if m == 'closed' and t % every < shut: m = 'blink'
        return self.pics[m, up]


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


def side(im, host, spec):
    W, H = im.size; pw = int(W * SIDE); left = W - pw; ph = round(H * left / W)
    # the picture keeps its shape; the bands above and below are its own colours, dimmed
    out = im.resize((W // 32, H // 32), Image.BILINEAR).resize((W, H), Image.BICUBIC).point(lambda v: int(v * 0.45))
    out.paste(im.resize((left, ph), Image.LANCZOS), (0, (H - ph) // 2))
    out.paste(_around(host, spec, pw, H, 1), (left, 0))
    return out


def full(im, host, spec):
    return host.copy()


LAYOUTS = {'corner': corner, 'side': side, 'full': full, 'hidden': lambda im, host, spec: im}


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

    def over(self, im, shot, t):
        """The finished picture with the host in it. After a recording ends, the picture alone."""
        name = self.layout(shot)
        if name == 'hidden': return im
        fr = self.source.frame(t)
        return LAYOUTS[name](im, fr, self.spec) if fr else im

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
