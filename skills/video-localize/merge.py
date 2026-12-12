#!/usr/bin/env python3
"""Merge per-language drafts into a storyboard and write review.md.

Usage: python3 merge.py <storyboard.json> <out_dir> draft-<lang>.json [draft-<lang2>.json ...] [--no-apply]
Writes the target-language fields into <storyboard.json> itself (Voice and Render read only that file), plus a
localized copy in <out_dir>. --no-apply: the copy only.
Draft shape: {"lang","title","scenes":[{"id","narration","on_screen_text"|"text":{key:..},"confidence","note"}]}
"""
import json, os, sys, subprocess, importlib.util

here = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("v", os.path.join(here, "validate.py"))
v = importlib.util.module_from_spec(spec); spec.loader.exec_module(v)

argv = [a for a in sys.argv[1:] if a != "--no-apply"]
apply = "--no-apply" not in sys.argv
src, out = argv[0], argv[1]
sb = json.load(open(src, encoding="utf-8"))
drafts = [json.load(open(p, encoding="utf-8")) for p in argv[2:]]
byid = {s["id"]: s for s in sb["scenes"]}
langs = [d["lang"] for d in drafts]
meta = {}
for d in drafts:
    l = d["lang"]
    if "meta" in sb: sb["meta"]["title"][l] = d["title"]
    elif isinstance(sb.get("title"), dict): sb["title"][l] = d["title"]
    else: sb["title_" + l] = d["title"]
    for ds in d["scenes"]:
        sc = byid[ds["id"]]
        sc.setdefault("narration", {})[l] = ds["narration"]
        if "on_screen_text" in sc and "on_screen_text" in ds:
            sc["on_screen_text"][l] = ds["on_screen_text"]
        for k, t in (ds.get("text") or {}).items():
            sc["text"][k][l] = t
        meta[(ds["id"], l)] = (ds.get("confidence", ""), ds.get("note", ""))
    if "meta" in sb and l not in sb["meta"].get("langs", []):
        sb["meta"].setdefault("langs", [sb["meta"].get("base", "en")]).append(l)

os.makedirs(out, exist_ok=True)
BASE = sb.get("meta", {}).get("base", "en")
slug = os.path.splitext(os.path.basename(src))[0].replace("-storyboard", "")
dst = os.path.join(out, f"{slug}.localized.json")
json.dump(sb, open(dst, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
if apply:  # only target-language fields changed; the base language and everything else are as Visuals left them
    json.dump(sb, open(src, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    print("applied to", src)

issues, rows = v.check(sb, langs)
ratio = {(r["id"], r["lang"]): r for r in rows}
L = [f"# Localization review: {slug}", "",
     "Native-speaker read-through required before voice. Reviewer: fill the last column (ok / fix: ...).", ""]
for l in langs:
    c = [meta.get((s["id"], l), ("",))[0] for s in sb["scenes"]]
    L.append(f"- **{l}**: high {c.count('high')}, med {c.count('med')}, low {c.count('low')}")
L += ["", f"| Scene | Lang | {BASE} | Draft | Conf | Len× | Flags | Note | Reviewer |", "|---|---|---|---|---|---|---|---|---|"]
esc = lambda s: (s or "").replace("|", "\\|").replace("\n", " ")
for s in sb["scenes"]:
    for l in langs:
        c, n = meta.get((s["id"], l), ("", ""))
        r = ratio.get((s["id"], l), {})
        conf = {"low": "**LOW**"}.get(c, c)
        osd = s.get("on_screen_text", {}).get(l, "")
        draft = esc(s["narration"].get(l)) + (f" <br>*screen:* {esc(osd)}" if osd else "")
        L.append(f"| {s['id']} | {l} | {esc(s['narration'].get(BASE))} | {draft} | {conf} | {r.get('ratio','')} | {', '.join(r.get('flags', []))} | {esc(n)} | |")
L += ["", "## Validator", "```"]
p = subprocess.run([sys.executable, "-I", os.path.join(here, "validate.py"), dst, "--langs", ",".join(langs)], capture_output=True, text=True)
L += [p.stdout.strip(), "```"]
open(os.path.join(out, "review.md"), "w", encoding="utf-8").write("\n".join(L) + "\n")
print(p.stdout.strip().splitlines()[-3:] if p.stdout else p.stderr)
print("wrote", dst)
