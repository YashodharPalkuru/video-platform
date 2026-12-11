#!/usr/bin/env python3
"""Render channel thumbnails (1280x720 PNG) from a spec JSON.

usage: python3 render.py spec.json OUTDIR [--brand DIR] [--chrome /usr/bin/google-chrome]
--brand: folder with tokens.json, fonts.json and fonts/ (default: the channel's playbook/thumbnail/,
found from the current directory). tokens.json keys: size, color.{dark,light}, font, type, grid.
fonts.json: [["<family>", "<file pattern with %s for the weight>", ["400", "500"]], ...] (woff2 files in fonts/).
Writes OUTDIR/<slug>-<id>.png per variant and OUTDIR/<slug>-sheet.png
(each variant at full, home-feed and phone sizes, with its title).
In text fields, *word* = accent colour.
"""
import html, json, os, re, subprocess, sys, shutil

def _brand_dir(argv):
    if "--brand" in argv:
        i = argv.index("--brand"); d = argv[i + 1]; del argv[i:i + 2]; return os.path.abspath(d)
    d = os.getcwd()
    while d != os.path.dirname(d):
        if os.path.exists(os.path.join(d, "channel.yaml")):
            return os.path.join(d, "playbook", "thumbnail")
        d = os.path.dirname(d)
    sys.exit("no --brand and no channel.yaml above the current directory")


BRAND = _brand_dir(sys.argv) if __name__ == "__main__" else os.environ.get("THUMB_BRAND", ".")
TOK = json.load(open(os.path.join(BRAND, "tokens.json")))
FONTS = json.load(open(os.path.join(BRAND, "fonts.json"))) if os.path.exists(os.path.join(BRAND, "fonts.json")) else []


def font_css():
    out = []
    for fam, pat, ws in FONTS:
        for w in ws:
            url = "file://" + os.path.join(BRAND, "fonts", (pat % w) + ".woff2")
            out.append(f"@font-face{{font-family:'{fam}';font-weight:{w};src:url('{url}') format('woff2');}}")
    return "\n".join(out)


def rich(s):
    s = html.escape(s)
    s = re.sub(r"\*(.+?)\*", r'<span class="a">\1</span>', s)
    return re.sub(r"_(.+?)_", r'<span class="u">\1</span>', s)


def safe_xy():
    """size.safe: one number (all sides) or {"x": px, "y": px}."""
    v = TOK["size"]["safe"]
    return (v, v) if isinstance(v, (int, float)) else (v["x"], v["y"])


def base_css(theme):
    c = TOK["color"][theme]; f = TOK["font"]; t = TOK["type"]; g = TOK["grid"]; z = TOK["size"]; sx, sy = safe_xy()
    return f"""{font_css()}
*{{margin:0;padding:0;box-sizing:border-box}}
html,body{{width:{z['w']}px;height:{z['h']}px;overflow:hidden}}
body{{background:{c['bg']};color:{c['ink']};font-family:'{f['head']}',sans-serif;position:relative;
 background-image:radial-gradient({c['dot']} {g['dot']/2}px,transparent {g['dot']/2+0.4}px);background-size:{g['gap']}px {g['gap']}px;background-position:{g['gap']/2}px {g['gap']/2}px}}
.a{{color:{c['accentText']}}}
.u{{text-decoration:underline;text-decoration-color:{c['accent']};text-decoration-thickness:.09em;text-underline-offset:.12em}}
.label{{position:absolute;left:{sx}px;top:{sy-8}px;font:{f['labelWeight']} {t['label']}px '{f['label']}',monospace;letter-spacing:.08em;text-transform:uppercase;color:{c['ink2']};display:flex;align-items:center;gap:12px;z-index:3}}
.label i{{width:16px;height:16px;border-radius:50%;background:{c['accent']};display:inline-block}}
.head{{font-weight:{f['headWeight']};letter-spacing:{f['headTracking']};word-spacing:.06em;line-height:{f['headLeading']}}}
.vis{{position:absolute;top:0;height:100%;z-index:1}}
.vis svg,.vis img{{width:100%;height:100%;display:block;object-fit:cover}}
.vis img{{filter:grayscale(1) contrast(1.35)}}
.sub{{font:400 {t['label']+2}px '{f['label']}',monospace;letter-spacing:.08em;text-transform:uppercase;color:{c['ink2']};margin-top:28px}}
.txt{{position:absolute;z-index:2}}
.bar{{height:18px;background:{c['accent']};margin-top:22px}}
.num{{font-family:'{f['number']}',sans-serif;font-weight:{f['numberWeight']};font-variant-numeric:tabular-nums;color:{c['accentText']};line-height:.95;letter-spacing:-.03em}}
.num small{{font-size:.42em;margin-left:.06em}}
.cap{{font-size:{t['caption']}px;margin-top:26px}}
"""


def visual(v, side, width):
    if v.get("visual_img"):
        inner = f'<img src="{html.escape(os.path.abspath(v["visual_img"]))}">'
    elif v.get("visual_svg"):
        inner = v["visual_svg"]
    else:
        return ""
    pos = "right:0" if side == "right" else "left:0"
    return f'<div class="vis" style="{pos};width:{width}px">{inner}</div>'


def layout(v):
    t = TOK["type"]; s = safe_xy()[0]
    lab = f'<div class="label"><i></i>{html.escape(v["label"])}</div>' if v.get("label") else ""
    L = v["layout"]
    if L == "statement":  # idea hook: text left, visual right
        size = v.get("size", t["statement"])
        lines = "<br>".join(rich(x) for x in v["lines"])
        return lab + visual(v, "right", v.get("visual_w", 600)) + \
            f'<div class="txt head" style="left:{s}px;top:50%;transform:translateY(-46%);font-size:{size}px;max-width:{v.get("text_w", 640 if v.get("visual_w", 600) > 1000 else 1320 - v.get("visual_w", 600))}px">{lines}</div>'
    if L == "keyword":  # answer hook: visual left, one huge word + accent bar right
        size = v.get("size", t["keyword"])
        sub = f'<div class="sub">{rich(v["sub"])}</div>' if v.get("sub") else ""
        plain = re.sub(r"[*_.]", "", v["word"])
        wcls = "num" if len(plain) <= 4 else "head"
        bar = '<div class="bar"></div>' if v.get("bar", True) else ""
        return lab + visual(v, "left", v.get("visual_w", 720)) + \
            f'<div class="txt" style="right:{s+8}px;top:50%;transform:translateY(-50%);text-align:left"><div class="{wcls}" style="font-size:{size}px;line-height:.85">{rich(v["word"])}</div>{bar}{sub}</div>'
    if L == "number":  # number hook: display-font number + caption
        size = v.get("size", t["number"])
        unit = f'<small style="font-family:\'{TOK["font"]["head"]}\',sans-serif;font-weight:400">{html.escape(v["unit"])}</small>' if v.get("unit") else ""
        cap = "<br>".join(rich(x) for x in v.get("caption", []))
        sub = f'<div class="sub">{rich(v["sub"])}</div>' if v.get("sub") else ""
        return lab + visual(v, "right", v.get("visual_w", 520)) + \
            f'<div class="txt" style="left:{s}px;top:50%;transform:translateY(-44%)"><div class="num" style="font-size:{size}px">{html.escape(v["number"])}{unit}</div><div class="head cap" style="font-size:{v.get('caption_size', t['caption'])}px">{cap}</div>{sub}</div>'
    raise SystemExit(f"unknown layout {L}")


def page(v):
    theme = v.get("theme", "dark")
    return f"<!DOCTYPE html><html><head><meta charset='utf-8'><style>{base_css(theme)}</style></head><body>{layout(v)}</body></html>"


def shoot(chrome, src, png, w, h):
    subprocess.run([chrome, "--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars",
                    "--allow-file-access-from-files", f"--window-size={w},{h}", "--virtual-time-budget=4000",
                    f"--screenshot={png}", "file://" + src], check=True, capture_output=True)


def main():
    args = sys.argv[1:]
    chrome = shutil.which("google-chrome") or shutil.which("chromium") or "/usr/bin/google-chrome"
    if "--chrome" in args:
        i = args.index("--chrome"); chrome = args[i + 1]; del args[i:i + 2]
    spec_path, out = args
    spec = json.load(open(spec_path))
    os.makedirs(os.path.join(out, "_html"), exist_ok=True)
    slug = spec["slug"]; pngs = []
    for v in spec["variants"]:
        src = os.path.abspath(os.path.join(out, "_html", f"{slug}-{v['id']}.html"))
        open(src, "w").write(page(v))
        png = os.path.abspath(os.path.join(out, f"{slug}-{v['id']}.png"))
        shoot(chrome, src, png, 1280, 720); pngs.append((v, png)); print(png)
    # contact sheet: full / home feed (360w) / phone list (168w) + title
    rows = "".join(
        f"""<div class=r><img src="file://{p}" width=640><img src="file://{p}" width=360><img src="file://{p}" width=168>
        <div class=t><b>{html.escape(v['id'])}</b> · {html.escape(v['layout'])}<br><span>{html.escape(v['title'])}</span><br><em>{len(v['title'])} chars</em></div></div>"""
        for v, p in pngs)
    sheet = f"""<!DOCTYPE html><html><head><meta charset=utf-8><style>{font_css()}
    body{{margin:0;padding:32px;background:#fff;font-family:sans-serif;width:1856px}}.r{{display:flex;gap:24px;align-items:flex-start;margin-bottom:32px}}
    img{{border-radius:10px;box-shadow:0 0 0 1px #ddd}}.t{{font-size:20px;line-height:1.35;width:560px}}.t span{{font-weight:600;font-size:24px}}.t em{{color:#888;font-size:16px;font-family:monospace}}</style></head><body>{rows}</body></html>"""
    ssrc = os.path.abspath(os.path.join(out, "_html", f"{slug}-sheet.html")); open(ssrc, "w").write(sheet)
    spng = os.path.abspath(os.path.join(out, f"{slug}-sheet.png"))
    shoot(chrome, ssrc, spng, 1920, 64 + 392 * len(pngs)); print(spng)


if __name__ == "__main__":
    main()
