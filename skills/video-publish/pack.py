#!/usr/bin/env python3
"""Publish-pack helper. Two commands, stdlib only.

  pack.py chapters <storyboard.json> <chapter-titles.json> [--manifest voice/manifest.json] [--lang en]
      Prints YouTube chapter lines. Times come from the voice manifest when given
      (pipeline schema: duration.padBefore/padAfter/min/fixed), else from scene
      duration_s (script-skill schema) or an estimate, and are marked ESTIMATED.
      chapter-titles.json maps a scene id or section name to a chapter title, e.g.
      {"cold_open": "A blue dot that only listens", "s17": "Step 1: two spheres"}.
      A chapter starts at the first scene whose id or section is a key.

  pack.py check <pack.md>
      Checks the publish pack against YouTube limits (policy.md): description
      <= 5000 chars and no angle brackets, title <= 100, chapters (0:00 first,
      >= 3, ascending, >= 10 s apart), tags <= 500 chars (API counting), hashtags.
      Reads the fenced block (or first line) under headings starting '## Title', '## Description', '## Tags'.
"""
import json, re, sys

WPM = 155


def fmt(t):
    t = int(t)
    h, m, s = t // 3600, t % 3600 // 60, t % 60
    return f"{h}:{m:02d}:{s:02d}" if h else f"{m}:{s:02d}"


def scene_seconds(scene, manifest, lang):
    d = scene.get("duration")
    voice = (manifest or {}).get("scenes", {}).get(scene["id"])
    if isinstance(d, dict):  # pipeline schema
        if d.get("fixed"):
            return d["fixed"], bool(voice)
        if voice:
            return max(d.get("min", 0), d.get("padBefore", 0) + voice["durationSec"] + d.get("padAfter", 0)), True
    elif voice:
        return voice["durationSec"], True
    if "duration_s" in scene:
        return scene["duration_s"], False
    narr = scene.get("narration", {})
    narr = narr.get(lang) or narr.get("en", "") if isinstance(narr, dict) else str(narr)
    words = len(re.sub(r"\{#\w+\}", "", narr).split())
    return max(2.0, words / WPM * 60), False


def chapters(sb_path, titles_path, manifest_path=None, lang="en"):
    sb = json.load(open(sb_path))
    titles = json.load(open(titles_path))
    manifest = json.load(open(manifest_path)) if manifest_path else None
    t, out, used, all_voiced = 0.0, [], set(), True
    for sc in sb["scenes"]:
        for key in (sc["id"], sc.get("section")):
            if key in titles and key not in used:
                used.add(key)
                out.append((t, titles[key]))
                break
        secs, voiced = scene_seconds(sc, manifest, lang)
        all_voiced &= voiced
        t += secs
    missing = set(titles) - used
    if missing:
        sys.exit(f"titles not matched to any scene: {sorted(missing)}")
    if not out or out[0][0] != 0:
        sys.exit("first chapter must start at the first scene (0:00)")
    # floor to whole seconds; YouTube reads m:ss
    lines = [f"{fmt(s)} {title}" for s, title in out]
    src = "voice manifest" if all_voiced else "ESTIMATED from storyboard durations; recompute after voice"
    print(f"# {len(lines)} chapters, total {fmt(t)} ({src})")
    print("\n".join(lines))
    problems = check_chapters(lines)
    for p in problems:
        print(f"! {p}", file=sys.stderr)
    return 1 if problems else 0


def parse_ts(s):
    parts = [int(x) for x in s.split(":")]
    v = 0
    for p in parts:
        v = v * 60 + p
    return v


def check_chapters(lines):
    ts = [parse_ts(m.group(1)) for l in lines if (m := re.match(r"^(\d{1,2}(?::\d{2}){1,2})\s+\S", l.strip()))]
    p = []
    if not ts:
        return ["no chapters found"]
    if ts[0] != 0:
        p.append("first chapter must be 0:00")
    if len(ts) < 3:
        p.append(f"need >= 3 chapters, have {len(ts)}")
    for a, b in zip(ts, ts[1:]):
        if b <= a:
            p.append(f"chapters not ascending at {fmt(b)}")
        elif b - a < 10:
            p.append(f"chapter at {fmt(a)} shorter than 10 s")
    return p


def block(md, heading):
    """Text of the first fenced block under '## <heading>...'; else the first non-empty line."""
    m = re.search(rf"^## {re.escape(heading)}[^\n]*\n(.*?)(?=^## |\Z)", md, re.S | re.M)
    if not m:
        return None
    body = m.group(1)
    f = re.search(r"```[a-z]*\n(.*?)\n```", body, re.S)
    if f:
        return f.group(1)
    lines = [l for l in body.splitlines() if l.strip()]
    return lines[0] if lines else None


def tag_cost(tags):
    # YouTube Data API: separators count; a tag with spaces is quoted (+2)
    return sum(len(t) + (2 if " " in t else 0) for t in tags) + max(0, len(tags) - 1)


def check(pack_path):
    md = open(pack_path).read()
    probs, info = [], []
    title, desc, tags = block(md, "Title"), block(md, "Description"), block(md, "Tags")
    if title is None or desc is None or tags is None:
        sys.exit("pack must have fenced blocks under '## Title', '## Description', '## Tags'")
    title = title.strip()
    if len(title) > 100: probs.append(f"title {len(title)} chars > 100")
    if re.search(r"[<>]", title + desc): probs.append("title/description contains < or >")
    info.append(f"title {len(title)} chars")
    info.append(f"description {len(desc)} / 5000 chars")
    if len(desc) > 5000: probs.append("description > 5000 chars")
    first = desc.strip().splitlines()[0]
    info.append(f"line 1 {len(first)} chars (keep the hook in ~150)")
    if "http" in first: probs.append("link above the fold (line 1)")
    if "PENDING" in desc: probs.append("chapter times pending (fill from the render plan)")
    ch = [l for l in desc.splitlines() if re.match(r"^\d{1,2}(:\d{2}){1,2}\s", l.strip())]
    probs += check_chapters(ch)
    info.append(f"{len(ch)} chapters")
    hashtags = re.findall(r"(?<!\w)#\w+", desc)
    info.append(f"{len(hashtags)} hashtags")
    if len(hashtags) > 15: probs.append("more than 15 hashtags (YouTube ignores all above 60; keep 3)")
    tag_list = [t.strip() for t in tags.replace("\n", ",").split(",") if t.strip()]
    cost = tag_cost(tag_list)
    info.append(f"{len(tag_list)} tags, {cost} / 500 chars")
    if cost > 500: probs.append("tags > 500 chars")
    if any(len(t) > 100 for t in tag_list): probs.append("a tag is over 100 chars")
    if "[VERIFY" in md or "TODO" in md: probs.append("unresolved [VERIFY]/TODO in pack")
    print("\n".join(info))
    print("\n".join(f"FAIL {p}" for p in probs) or "PASS all checks")
    return 1 if probs else 0


if __name__ == "__main__":
    a = sys.argv[1:]
    if not a or a[0] not in ("chapters", "check"):
        sys.exit(__doc__)
    if a[0] == "check":
        sys.exit(check(a[1]))
    man = a[a.index("--manifest") + 1] if "--manifest" in a else None
    lang = a[a.index("--lang") + 1] if "--lang" in a else "en"
    sys.exit(chapters(a[1], a[2], man, lang))
