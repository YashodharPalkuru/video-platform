#!/usr/bin/env python3
"""Make YouTube chapter lines ("M:SS Title") from a Remotion plan.json.

Usage:
  python3 chapters.py out/<slug>/en/plan.json map.json
  python3 chapters.py out/<slug>/en/plan.json --map "cold-=Intro" --map "primer-=Distance is time" ...

map.json: {"cold-": "Intro", "primer-": "Distance is speed times time", ...}
A scene belongs to the first prefix (longest match wins) its id starts with.
A chapter starts at the first frame of its first scene. Scenes with no
matching prefix stay inside the chapter before them.

Checks YouTube's chapter rules (support.google.com/youtube/answer/9884579):
first chapter at 0:00, at least 3 chapters, ascending, each >= 10 s.
Chapter lines go to stdout; warnings and a timing table go to stderr.
Exit code 1 if a rule still fails after the automatic fixes.
"""
import argparse
import json
import sys

START_KEYS = ("from", "start", "startFrame", "start_frame")
DUR_KEYS = ("durationInFrames", "duration", "durationFrames", "duration_frames")
MIN_LEN_S = 10
MIN_CHAPTERS = 3


def first_key(d, keys, default=None):
    for k in keys:
        if k in d and d[k] is not None:
            return d[k]
    return default


def load_plan(path):
    with open(path, encoding="utf-8") as f:
        plan = json.load(f)
    if isinstance(plan, list):  # bare scene list
        plan = {"scenes": plan}
    fps = float(plan.get("fps") or 30)
    scenes = []
    cursor = 0
    for i, s in enumerate(plan.get("scenes") or []):
        sid = str(s.get("id") or s.get("name") or f"scene-{i}")
        start = first_key(s, START_KEYS)
        dur = first_key(s, DUR_KEYS, 0) or 0
        if start is None:  # no start frame: assume scenes are back to back
            start = cursor
            print(f"warn: {sid} has no start frame; assumed {start}", file=sys.stderr)
        start, dur = int(start), int(dur)
        cursor = start + dur
        scenes.append({"id": sid, "from": start, "dur": dur})
    scenes.sort(key=lambda s: s["from"])
    total = plan.get("durationInFrames")
    if not total:
        total = max((s["from"] + s["dur"] for s in scenes), default=0)
    return fps, scenes, int(total)


def fmt(seconds):
    s = int(seconds)  # floor: the link lands at or just before the scene start
    h, rem = divmod(s, 3600)
    m, sec = divmod(rem, 60)
    return f"{h}:{m:02d}:{sec:02d}" if h else f"{m}:{sec:02d}"


def build(fps, scenes, total, mapping):
    prefixes = sorted(mapping, key=len, reverse=True)
    chapters = []
    seen = set()
    for s in scenes:
        p = next((p for p in prefixes if s["id"].startswith(p)), None)
        if p is None:
            continue
        if p in seen:
            if chapters and chapters[-1]["prefix"] != p:
                print(f"warn: scene {s['id']} returns to '{p}' after another chapter; kept in the current chapter",
                      file=sys.stderr)
            continue
        seen.add(p)
        chapters.append({"prefix": p, "title": mapping[p], "start": s["from"] / fps})
    for p in mapping:
        if p not in seen:
            print(f"warn: no scene id starts with '{p}' ({mapping[p]})", file=sys.stderr)
    if not chapters:
        return chapters
    if chapters[0]["start"] > 0:
        print(f"warn: first chapter started at {chapters[0]['start']:.1f}s; moved to 0:00", file=sys.stderr)
        chapters[0]["start"] = 0.0
    end = total / fps
    # Merge chapters shorter than MIN_LEN_S into the one before (or after, for the first).
    changed = True
    while changed and len(chapters) > 1:
        changed = False
        for i, c in enumerate(chapters):
            nxt = chapters[i + 1]["start"] if i + 1 < len(chapters) else end
            length = int(nxt) - int(c["start"])  # as YouTube sees the floored times
            if length < MIN_LEN_S:
                if i == 0:
                    print(f"warn: '{c['title']}' is {length}s (<{MIN_LEN_S}s); merged into next chapter",
                          file=sys.stderr)
                    chapters[1]["start"] = 0.0
                    chapters.pop(0)
                else:
                    print(f"warn: '{c['title']}' is {length}s (<{MIN_LEN_S}s); merged into '{chapters[i-1]['title']}'",
                          file=sys.stderr)
                    chapters.pop(i)
                changed = True
                break
    for i, c in enumerate(chapters):
        nxt = chapters[i + 1]["start"] if i + 1 < len(chapters) else end
        c["len"] = int(nxt) - int(c["start"])
    return chapters


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("plan")
    ap.add_argument("mapfile", nargs="?", help="JSON object: scene-id prefix -> chapter title")
    ap.add_argument("--map", action="append", default=[], metavar="PREFIX=TITLE")
    a = ap.parse_args()

    mapping = {}
    if a.mapfile:
        with open(a.mapfile, encoding="utf-8") as f:
            mapping.update(json.load(f))
    for m in a.map:
        k, _, v = m.partition("=")
        mapping[k] = v
    if not mapping:
        ap.error("give a map file or --map PREFIX=TITLE")

    fps, scenes, total = load_plan(a.plan)
    chapters = build(fps, scenes, total, mapping)

    ok = True
    if len(chapters) < MIN_CHAPTERS:
        print(f"FAIL: {len(chapters)} chapters; YouTube needs at least {MIN_CHAPTERS}", file=sys.stderr)
        ok = False
    for c in chapters:
        if c["len"] < MIN_LEN_S:
            print(f"FAIL: '{c['title']}' is {c['len']}s", file=sys.stderr)
            ok = False
        if any(ch in c["title"] for ch in "<>"):
            print(f"FAIL: '{c['title']}' contains < or >", file=sys.stderr)
            ok = False

    print(f"\nvideo {fmt(total / fps)} ({total} frames @ {fps:g} fps)", file=sys.stderr)
    for c in chapters:
        print(f"  {fmt(c['start']):>8}  {c['len']:>4}s  {c['prefix']:<10} {c['title']}", file=sys.stderr)
    for c in chapters:
        print(f"{fmt(c['start'])} {c['title']}")
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
