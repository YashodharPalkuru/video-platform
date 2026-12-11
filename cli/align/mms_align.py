#!/usr/bin/env python3
"""Word-level forced alignment with Meta MMS (torchaudio.pipelines.MMS_FA).

Usage:
  python3 scripts/align/mms_align.py --audio in.wav --text-file in.txt --lang en|hi|te --out out.json

Output (success): {"ok": true, "model": "MMS_FA", "words": [{"text", "start", "end"}, ...]}
  One entry per whitespace token of the text (Python str.split()), same order and count.
Output (failure): {"ok": false, "error": "..."} and exit code 1.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import unicodedata
from typing import List, Optional, Sequence, Tuple

MODEL_NAME = "MMS_FA"
# Characters of the MMS_FA dictionary (bundle.get_dict(star=None) minus blank '-').
MMS_CHARS = set("aientoutsrmkldghybpwcvjzf'qx")
# ISO 639-1 -> 639-3 hints for uroman. Any other code still works: uroman then romanizes without a language hint.
UROMAN_LCODE = {"en": "eng", "hi": "hin", "te": "tel", "ta": "tam", "kn": "kan", "ml": "mal", "mr": "mar", "bn": "ben",
                "gu": "guj", "pa": "pan", "or": "ori", "ur": "urd", "ne": "nep", "es": "spa", "pt": "por", "fr": "fra",
                "de": "deu", "it": "ita", "ru": "rus", "uk": "ukr", "ar": "ara", "fa": "fas", "tr": "tur", "id": "ind",
                "vi": "vie", "th": "tha", "ja": "jpn", "ko": "kor", "zh": "zho"}
NUM2WORDS_LANG: dict = {}  # num2words takes the ISO 639-1 code itself; add an entry only where it differs
_DIGITS_RE = re.compile(r"\d+")  # matches Unicode digits too (Devanagari, Telugu)
_APOSTROPHES = str.maketrans({"’": "'", "‘": "'", "ʼ": "'", "`": "'"})


# --------------------------------------------------------------------------- text

_ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine",
         "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen",
         "seventeen", "eighteen", "nineteen"]
_TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"]


def _en_number_words(n: int) -> str:
    """Tiny fallback number-to-words (used only if num2words is missing)."""
    if n < 20:
        return _ONES[n]
    if n < 100:
        return _TENS[n // 10] + ("" if n % 10 == 0 else " " + _ONES[n % 10])
    if n < 1000:
        rest = n % 100
        return _ONES[n // 100] + " hundred" + ("" if rest == 0 else " " + _en_number_words(rest))
    for div, name in ((10**12, "trillion"), (10**9, "billion"), (10**6, "million"), (1000, "thousand")):
        if n >= div:
            rest = n % div
            return _en_number_words(n // div) + " " + name + ("" if rest == 0 else " " + _en_number_words(rest))
    return str(n)


def number_to_words(n: int, lang: str) -> Optional[str]:
    """Spell out n in `lang`; None if unsupported (caller then interpolates times)."""
    try:
        from num2words import num2words  # type: ignore
        return num2words(n, lang=NUM2WORDS_LANG.get(lang, lang))
    except ImportError:
        return _en_number_words(n) if lang == "en" else None
    except Exception:  # NotImplementedError (e.g. num2words has no 'hi'), OverflowError, ...
        return _en_number_words(n) if lang == "en" else None


def expand_digits(token: str, lang: str) -> str:
    """Replace digit runs in token by spelled-out words; drop them if unsupported."""
    def repl(m: "re.Match[str]") -> str:
        try:
            n = int(m.group(0))
        except ValueError:
            return " "
        words = number_to_words(n, lang)
        return f" {words} " if words else " "
    return _DIGITS_RE.sub(repl, token)


class Romanizer:
    def __init__(self, lang: str):
        self.lang = lang
        self._ur = None
        if lang != "en":
            import uroman as ur  # type: ignore
            self._ur = ur.Uroman()

    def __call__(self, s: str) -> str:
        if self._ur is None or s.isascii():
            return s
        return self._ur.romanize_string(s, lcode=UROMAN_LCODE.get(self.lang))


def normalize_token(token: str, lang: str, romanize) -> str:
    """Token -> string over MMS_FA characters (a-z and apostrophe). May be ''."""
    s = unicodedata.normalize("NFC", token)
    s = expand_digits(s, lang)
    s = romanize(s)
    # Strip accents uroman may leave, then lowercase and keep only dictionary chars.
    s = unicodedata.normalize("NFKD", s)
    s = "".join(c for c in s if not unicodedata.combining(c))
    s = s.translate(_APOSTROPHES).lower()
    s = "".join(c for c in s if c in MMS_CHARS)
    s = re.sub(r"'+", "'", s).strip("'")  # lone apostrophes carry no sound
    return s


# --------------------------------------------------------------------------- timing

def frames_to_word_times(
    spans_per_word: Sequence[Sequence[Tuple[int, int]]],
    num_samples: int,
    num_frames: int,
    sample_rate: int,
) -> List[Tuple[float, float]]:
    """Convert per-word token spans (start_frame, end_frame_exclusive) to seconds."""
    ratio = num_samples / num_frames  # samples per emission frame
    out = []
    for spans in spans_per_word:
        start = spans[0][0] * ratio / sample_rate
        end = spans[-1][1] * ratio / sample_rate
        out.append((start, end))
    return out


def fill_unaligned(
    n_tokens: int,
    aligned: dict,
    total_duration: float,
) -> List[Tuple[float, float]]:
    """Give tokens without alignment (empty after normalisation) times from the gap
    between their aligned neighbours; consecutive unaligned tokens split the gap evenly."""
    result: List[Optional[Tuple[float, float]]] = [aligned.get(i) for i in range(n_tokens)]
    i = 0
    while i < n_tokens:
        if result[i] is not None:
            i += 1
            continue
        j = i
        while j < n_tokens and result[j] is None:
            j += 1
        gap_start = result[i - 1][1] if i > 0 else 0.0
        gap_end = result[j][0] if j < n_tokens else total_duration
        if gap_end < gap_start:
            gap_end = gap_start
        count = j - i
        step = (gap_end - gap_start) / count
        for k in range(count):
            result[i + k] = (gap_start + k * step, gap_start + (k + 1) * step)
        i = j
    return [r for r in result]  # type: ignore[misc]


# --------------------------------------------------------------------------- audio / model

def pick_device():
    import torch
    if torch.cuda.is_available():
        return torch.device("cuda")
    mps = getattr(torch.backends, "mps", None)
    if mps is not None and mps.is_available():
        return torch.device("mps")
    return torch.device("cpu")


def load_audio(path: str, target_sr: int):
    """Load as mono float32 tensor (1, T) at target_sr. Uses soundfile because
    torchaudio>=2.9 routes torchaudio.load through the optional torchcodec package."""
    import soundfile as sf
    import torch
    import torchaudio.functional as AF

    data, sr = sf.read(path, dtype="float32", always_2d=True)  # (T, C)
    if data.shape[0] == 0:
        raise ValueError("audio file is empty")
    wav = torch.from_numpy(data.T.copy()).mean(dim=0, keepdim=True)  # mono (1, T)
    if sr != target_sr:
        wav = AF.resample(wav, sr, target_sr)
    return wav


def align(audio_path: str, tokens: List[str], lang: str, bundle=None, device=None):
    import torch

    if bundle is None:
        from torchaudio.pipelines import MMS_FA as bundle  # noqa: N811
    if device is None:
        device = pick_device()

    romanize = Romanizer(lang)
    normalized = [normalize_token(t, lang, romanize) for t in tokens]

    sample_rate = int(bundle.sample_rate)
    waveform = load_audio(audio_path, sample_rate)
    num_samples = waveform.size(1)
    duration = num_samples / sample_rate

    idx = [i for i, n in enumerate(normalized) if n]
    if not idx:
        # Nothing alignable: spread all tokens over the whole clip.
        return fill_unaligned(len(tokens), {}, duration)

    try:
        model = bundle.get_model(with_star=False)
    except Exception as e:  # download / weight loading failure
        raise RuntimeError(f"failed to load MMS_FA model weights: {type(e).__name__}: {e}") from e
    tokenizer = bundle.get_tokenizer()
    aligner = bundle.get_aligner()

    try:
        model = model.to(device)
        with torch.inference_mode():
            emission, _ = model(waveform.to(device))
    except Exception:
        if device.type == "cpu":
            raise
        model = model.to("cpu")  # e.g. op not implemented on MPS
        with torch.inference_mode():
            emission, _ = model(waveform)
    # forced_align runs on CPU/CUDA only (not MPS); CPU is fine for the DP.
    emission = emission[0].detach().to("cpu").float()  # (frames, labels)
    num_frames = emission.size(0)

    words = [normalized[i] for i in idx]
    token_ids = tokenizer(words)
    n_labels = sum(len(t) for t in token_ids)
    if n_labels > num_frames:
        raise ValueError(
            f"transcript too long for audio: {n_labels} characters vs {num_frames} frames")
    with torch.inference_mode():
        spans = aligner(emission, token_ids)
    span_pairs = [[(s.start, s.end) for s in word_spans] for word_spans in spans]
    times = frames_to_word_times(span_pairs, num_samples, num_frames, sample_rate)
    aligned = {i: t for i, t in zip(idx, times)}
    return fill_unaligned(len(tokens), aligned, duration)


# --------------------------------------------------------------------------- CLI

def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(description="MMS_FA word-level forced alignment")
    p.add_argument("--audio", required=True, help="input WAV (any rate/channels)")
    p.add_argument("--text-file", required=True, help="UTF-8 transcript")
    p.add_argument("--lang", required=True, help="language code, e.g. en, hi, te, es (base code of pt-BR etc.)")
    p.add_argument("--out", required=True, help="output JSON path")
    return p


def write_json(path: str, obj) -> None:
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, indent=2)


def main(argv: Optional[Sequence[str]] = None, bundle=None, device=None) -> int:
    args = build_parser().parse_args(argv)
    try:
        with open(args.text_file, "r", encoding="utf-8") as f:
            tokens = f.read().split()
        if not tokens:
            raise ValueError("text file has no tokens")
        times = align(args.audio, tokens, args.lang, bundle=bundle, device=device)
        assert len(times) == len(tokens)
        words = [{"text": t, "start": round(s, 3), "end": round(e, 3)} for t, (s, e) in zip(tokens, times)]
        write_json(args.out, {"ok": True, "model": MODEL_NAME, "words": words})
        return 0
    except Exception as e:
        msg = f"{type(e).__name__}: {e}"
        try:
            write_json(args.out, {"ok": False, "error": msg})
        except Exception:
            pass
        print(msg, file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
