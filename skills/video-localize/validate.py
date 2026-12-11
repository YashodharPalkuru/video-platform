#!/usr/bin/env python3
"""Check a localized storyboard (any language; the base is meta.base, default English).

Usage: python3 validate.py <storyboard.json> [--langs hi,es] [--md]   (default: meta.langs minus en)

Works on both shapes: pipeline schema (text.<key>, meta.title) and
script-skill draft (on_screen_text, title).

Checks per scene and language:
  error  missing narration / on-screen text
  error  marker set differs from English ({#name} dropped, added or renamed)
  error  marker duplicated
  warn   marker order differs from English (allowed: word order changes)
  error  script mismatch (Latin-only narration for a non-Latin language, or wrong script)
  warn   digits in English missing from target (possible dropped number; unit conversions trigger this, check)
  warn   length ratio > 1.25x English (estimated spoken seconds); flag > 1.5x
  warn   on-screen text > 6 words
Exit code 1 if any error.
"""
import json, re, sys

MARKER = re.compile(r"\{#([a-z0-9_-]+)\}", re.I)
# Spoken-rate assumptions (syllables per second) for a calm explainer voice.
# Assumption. Sanity-checked only against espeak golden-gate renders (hi ~1.0x, te ~1.15x en);
# recalibrate from real TTS manifests (scene audio seconds) once a provider is chosen.
RATE = {"en": 4.2, "hi": 5.8, "te": 5.6, "mr": 5.8, "ta": 5.6, "kn": 5.6, "ml": 5.6, "bn": 5.6, "es": 6.2, "pt": 5.8, "fr": 5.8, "de": 5.0}  # hi higher: counter ignores schwa deletion (~15% overcount)
DEFAULT_RATE = 5.0  # unlisted languages: rough guess, recalibrate from voice manifests
# Script ranges for languages not written in Latin. Unlisted non-Latin languages skip the script check.
SCRIPT = {"hi": (0x0900, 0x097F), "mr": (0x0900, 0x097F), "ne": (0x0900, 0x097F), "te": (0x0C00, 0x0C7F),
          "ta": (0x0B80, 0x0BFF), "kn": (0x0C80, 0x0CFF), "ml": (0x0D00, 0x0D7F), "bn": (0x0980, 0x09FF),
          "gu": (0x0A80, 0x0AFF), "pa": (0x0A00, 0x0A7F)}
WARN_RATIO, FLAG_RATIO = 1.25, 1.5


def strip(s):
    return re.sub(r"\s{2,}", " ", MARKER.sub("", s or "")).strip()


def en_syllables(s):
    n = 0
    for w in re.findall(r"[A-Za-z']+|\d[\d,\.]*", s):
        if w[0].isdigit():
            n += 3 * len(re.sub(r"\D", "", w)) // 2 + 1  # digits read aloud ~1.5 syl each
            continue
        w = w.lower()
        g = len(re.findall(r"[aeiouy]+", w))
        if w.endswith("e") and g > 1 and not w.endswith("le"):
            g -= 1
        n += max(g, 1)
    return n


def indic_syllables(s, lang):
    lo, hi = SCRIPT[lang]
    virama = chr(lo + 0x4D)
    n, prev_virama = 0, False
    for ch in s:
        o = ord(ch)
        if lo <= o <= hi:
            off = o - lo
            is_cons = 0x15 <= off <= 0x39 or 0x58 <= off <= 0x5F
            is_ivowel = 0x05 <= off <= 0x14
            if is_ivowel or (is_cons and not prev_virama):
                n += 1
            prev_virama = ch == virama
        else:
            prev_virama = False
    # English loanwords left in Latin and digits
    n += en_syllables(re.sub(r"[^\x00-\x7F]", " ", s))
    return n


def latin_syllables(s):
    """Vowel groups in Latin-script words (accented vowels count), digits as in en_syllables."""
    n = 0
    for w in re.findall(r"[^\W\d_]+|\d[\d,\.]*", s):
        if w[0].isdigit():
            n += 3 * len(re.sub(r"\D", "", w)) // 2 + 1
            continue
        n += max(len(re.findall(r"[aeiouyáéíóúàèìòùâêîôûäëïöüãõ]+", w.lower())), 1)
    return n


def secs(s, lang):
    s = strip(s)
    base = lang.split("-")[0]
    syl = en_syllables(s) if base == "en" else indic_syllables(s, base) if base in SCRIPT else latin_syllables(s)
    return syl / RATE.get(base, DEFAULT_RATE)


def in_script(s, lang):
    lang = lang.split("-")[0]
    if lang not in SCRIPT:
        return True
    lo, hi = SCRIPT[lang]
    letters = [c for c in s if c.isalpha()]
    if not letters:
        return True
    native = sum(lo <= ord(c) <= hi for c in letters)
    return native / len(letters) >= 0.6


def screen_texts(scene):
    if "text" in scene and isinstance(scene["text"], dict):
        return {f"text.{k}": v for k, v in scene["text"].items()}
    if "on_screen_text" in scene:
        return {"on_screen_text": scene["on_screen_text"]}
    return {}


def check(sb, langs):
    base = sb.get("meta", {}).get("base", "en")
    issues, rows = [], []
    def add(level, where, msg):
        issues.append((level, where, msg))

    title = sb.get("meta", {}).get("title") if "meta" in sb else sb.get("title")
    if isinstance(title, dict):
        for l in langs:
            if not title.get(l):
                add("error", "title", f"missing {l}")

    for sc in sb["scenes"]:
        sid = sc["id"]
        nar = sc.get("narration") or {}
        en = nar.get(base, "")  # "en" = the base language below
        en_m = MARKER.findall(en)
        en_digits = set(re.findall(r"\d+", strip(en).replace(",", "")))
        en_s = secs(en, base) if en else 0
        for l in langs:
            w = f"{sid}.{l}"
            t = nar.get(l, "")
            row = {"id": sid, "lang": l, "ratio": None, "flags": []}
            if en and not t:
                add("error", w, "missing narration")
            if t:
                m = MARKER.findall(t)
                if set(m) != set(en_m):
                    add("error", w, f"markers {sorted(set(m))} != en {sorted(set(en_m))}")
                if len(m) != len(set(m)):
                    add("error", w, "duplicate marker")
                elif set(m) == set(en_m) and m != en_m:
                    add("warn", w, "marker order differs from en (ok if word order changed)")
                if not in_script(strip(t), l):
                    add("error", w, f"narration not mostly in {l} script")
                t_digits = set(re.findall(r"\d+", strip(t).replace(",", "")))
                miss = en_digits - t_digits
                if miss:
                    row["flags"].append(f"digits {sorted(miss)} not in {l}")
                    add("warn", w, f"English digits {sorted(miss)} absent (unit conversion? check)")
                if en_s:
                    r = secs(t, l) / en_s
                    row["ratio"] = round(r, 2)
                    if r > FLAG_RATIO:
                        row["flags"].append("LONG")
                        add("warn", w, f"FLAG length {r:.2f}x en (est {secs(t, l):.1f}s vs {en_s:.1f}s)")
                    elif r > WARN_RATIO:
                        row["flags"].append("long")
                        add("warn", w, f"length {r:.2f}x en")
            for key, v in screen_texts(sc).items():
                if not isinstance(v, dict):
                    continue
                if v.get(base) and not v.get(l):
                    add("error", w, f"{key} missing")
                elif v.get(l) and len(v[l].split()) > 6:
                    add("warn", w, f"{key} > 6 words")
            rows.append(row)
    return issues, rows


def main():
    args = sys.argv[1:]
    if not args:
        print(__doc__)
        sys.exit(2)
    sb = json.load(open(args[0], encoding="utf-8"))
    base = sb.get("meta", {}).get("base", "en")
    langs = [l for l in sb.get("meta", {}).get("langs", []) if l != base]
    if "--langs" in args:
        langs = args[args.index("--langs") + 1].split(",")
    if not langs:
        sys.exit("no target languages: pass --langs or set meta.langs")
    issues, rows = check(sb, langs)
    errs = [i for i in issues if i[0] == "error"]
    for lvl, w, m in issues:
        print(f"{lvl.upper():5} {w}: {m}")
    for l in langs:
        rs = [r["ratio"] for r in rows if r["lang"] == l and r["ratio"]]
        if rs:
            print(f"{l}: {len(rs)} scenes, length ratio median {sorted(rs)[len(rs)//2]:.2f}, max {max(rs):.2f}, "
                  f">{WARN_RATIO}x: {sum(r > WARN_RATIO for r in rs)}, >{FLAG_RATIO}x: {sum(r > FLAG_RATIO for r in rs)}")
    print(f"{len(errs)} errors, {len(issues) - len(errs)} warnings")
    sys.exit(1 if errs else 0)


if __name__ == "__main__":
    main()
