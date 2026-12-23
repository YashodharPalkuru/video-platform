"""The host's picture over a video: videos/<slug>/host.json (src/explainer/host.ts is its schema).

Used by build.py. The take is read straight from its file as frames are needed (no frames on disk): in order while a
video is built, by a jump for stills. LAYOUTS has one function per layout: (picture, host frame, spec) -> picture.
"""
import json, os, subprocess, sys
from PIL import Image, ImageDraw

MARGIN = 0.025  # src/explainer/host.ts cornerBox uses the same
SIDE = 0.32     # the side panel's share of the width
RING = (255, 255, 255, 255)


class Take:
    """Frames of a video file at the build's size and rate, by time."""
    def __init__(self, path, offset, w, h, fps):
        self.path, self.offset, self.w, self.h, self.fps = path, offset, w, h, fps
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
        path = folder + self.spec['take']
        if not os.path.exists(path): sys.exit(f'the host\'s recording {path} is missing: put it back, or take the host out (vp explainer host <slug> --off)')
        self.take = Take(path, self.spec.get('offset', 0), w, h, fps)

    def layout(self, shot): return self.spec.get('shots', {}).get(str(shot), self.spec.get('layout', 'corner'))

    def over(self, im, shot, t):
        """The finished picture with the host in it. After the recording ends, the picture alone."""
        name = self.layout(shot)
        if name == 'hidden': return im
        fr = self.take.frame(t)
        return LAYOUTS[name](im, fr, self.spec) if fr else im

    def over_short(self, im, shot, t, captions_y):
        """A vertical cut: the host fills the frame in a full shot, else sits in a window above the captions."""
        name = self.layout(shot)
        fr = self.take.frame(t) if name != 'hidden' else None
        if not fr: return im
        W, H = im.size
        if name == 'full': return _around(fr, self.spec, W, H, 1)
        px = int(W * 0.34)
        return window(im, fr, self.spec, int(W * 0.05), int(captions_y - H * 0.06 - px), px)


def load(folder, w, h, fps): return Host(folder, w, h, fps) if os.path.exists(folder + 'host.json') else None
