"""Line-art SVG visual kit for thumbnails (dot shading, one accent). Each function returns an SVG fragment (string).

Build a full visual with svg(w, h, *parts). Colours come from tokens.json via pal(theme).
Default style: line art (no fills except surfaces), dot-matrix shading, one accent focal point.
The channel playbook (playbook/thumbnail.md) may change it. Only generic shapes live here; a channel's own hero
objects go in its playbook/thumbnail/ folder (e.g. parts.py).

tokens.json is the channel's: $THUMB_BRAND, else playbook/thumbnail/ of the nearest channel.yaml above the
current directory. tokens.json `font.label` sets the label face (default: monospace).
"""
import json, math, os, random


def _tokens_path():
    if os.environ.get("THUMB_BRAND"):
        return os.path.join(os.environ["THUMB_BRAND"], "tokens.json")
    d = os.getcwd()
    while d != os.path.dirname(d):
        if os.path.exists(os.path.join(d, "channel.yaml")):
            return os.path.join(d, "playbook", "thumbnail", "tokens.json")
        d = os.path.dirname(d)
    raise SystemExit("visuals.py: no tokens.json. Set THUMB_BRAND or run inside a channel (channel.yaml + playbook/thumbnail/tokens.json).")


_TOK = json.load(open(_tokens_path()))
_LABEL_FONT = _TOK.get("font", {}).get("label", "monospace")


def pal(theme="dark"):
    return _TOK["color"][theme]


def svg(w, h, *parts, crop="xMidYMid slice"):
    return f"<svg viewBox='0 0 {w} {h}' preserveAspectRatio='{crop}' xmlns='http://www.w3.org/2000/svg'>{''.join(parts)}</svg>"


def dot_sphere(cx, cy, r, p, step=14, light=(-0.55, -0.6), max_dot=None, color=None, land_seed=None, clip=None):
    """Halftone planet made of dots; dot size follows Lambert shading. land_seed adds denser blobs (continents)."""
    max_dot = max_dot or step * 0.42
    color = color or p["ink"]
    lx, ly = light; lz = math.sqrt(max(0.0, 1 - lx * lx - ly * ly))
    rnd = random.Random(land_seed) if land_seed is not None else None
    blobs = [(rnd.uniform(-.8, .8), rnd.uniform(-.8, .8), rnd.uniform(.18, .42)) for _ in range(7)] if rnd else []
    out = []
    y = cy - r
    while y <= cy + r:
        x = cx - r
        while x <= cx + r:
            nx, ny = (x - cx) / r, (y - cy) / r
            d2 = nx * nx + ny * ny
            if d2 <= 1 and (clip is None or clip(x, y)):
                nz = math.sqrt(1 - d2)
                b = max(0.0, nx * lx + ny * ly + nz * lz)
                land = any((nx - bx) ** 2 + (ny - by) ** 2 < br * br for bx, by, br in blobs)
                k = (0.25 + 0.75 * b) * (1.0 if land or not blobs else 0.55)
                rr = max(0.6, max_dot * k)
                out.append(f"<circle cx='{x:.1f}' cy='{y:.1f}' r='{rr:.2f}' fill='{color}'/>")
            x += step
        y += step
    return "".join(out)


def rings(cx, cy, radii, p, color=None, dash="2 10", width=3, arc=None):
    """Concentric signal rings (dotted). arc=(start_deg, end_deg) draws only that arc."""
    color = color or p["ink2"]
    out = []
    for r in radii:
        if arc:
            a0, a1 = map(math.radians, arc)
            x0, y0 = cx + r * math.cos(a0), cy + r * math.sin(a0)
            x1, y1 = cx + r * math.cos(a1), cy + r * math.sin(a1)
            large = 1 if (arc[1] - arc[0]) % 360 > 180 else 0
            out.append(f"<path d='M{x0:.1f},{y0:.1f} A{r},{r} 0 {large} 1 {x1:.1f},{y1:.1f}' fill='none' stroke='{color}' stroke-width='{width}' stroke-dasharray='{dash}' stroke-linecap='round'/>")
        else:
            out.append(f"<circle cx='{cx}' cy='{cy}' r='{r}' fill='none' stroke='{color}' stroke-width='{width}' stroke-dasharray='{dash}' stroke-linecap='round'/>")
    return "".join(out)


def target(cx, cy, p, r=16, ring=40, color=None):
    """The accent focal point: filled dot + ring. Use once per thumbnail."""
    c = color or p["accent"]
    return (f"<circle cx='{cx}' cy='{cy}' r='{ring}' fill='none' stroke='{c}' stroke-width='4'/>"
            f"<circle cx='{cx}' cy='{cy}' r='{r}' fill='{c}'/>")


def phone(x, y, w, h, p, rot=0, screen=None):
    """Phone outline (line art, rounded corners). screen = SVG drawn in phone coords (0..w, 0..h)."""
    ink = p["ink"]
    return (f"<g transform='translate({x},{y}) rotate({rot})'>"
            f"<rect x='0' y='0' width='{w}' height='{h}' rx='{w * .14:.0f}' fill='{p['surface']}' stroke='{ink}' stroke-width='4'/>"
            f"<rect x='{w * .38:.0f}' y='{h * .03:.0f}' width='{w * .24:.0f}' height='{h * .025:.0f}' rx='6' fill='{ink}'/>"
            + (screen or "") + "</g>")


def map_grid(w, h, p, step=36, ox=0, oy=0):
    """Street-map-ish grid of thin lines for a phone screen."""
    out = []
    for i in range(1, int(w / step) + 1):
        out.append(f"<line x1='{ox + i * step}' y1='{oy}' x2='{ox + i * step}' y2='{oy + h}' stroke='{p['line']}' stroke-width='2'/>")
    for j in range(1, int(h / step) + 1):
        out.append(f"<line x1='{ox}' y1='{oy + j * step}' x2='{ox + w}' y2='{oy + j * step}' stroke='{p['line']}' stroke-width='2'/>")
    return "".join(out)


def label(x, y, text, p, size=20, color=None, anchor="start"):
    return (f"<text x='{x}' y='{y}' font-family='{_LABEL_FONT}' font-size='{size}' letter-spacing='1.6' "
            f"fill='{color or p['ink2']}' text-anchor='{anchor}'>{text.upper()}</text>")
