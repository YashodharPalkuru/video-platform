"""Tests for mms_align.py that need no model weights.

Run:  python -m pytest scripts/align/test_mms_align.py   (or: python scripts/align/test_mms_align.py)
"""
import json
import os
import subprocess
import sys
import tempfile
import unittest

import numpy as np
import soundfile as sf
import torch

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import mms_align as M  # noqa: E402

from torchaudio.pipelines import MMS_FA  # noqa: E402
from torchaudio.pipelines._wav2vec2 import aligner as _aligner  # noqa: E402

SR = 16000
SAMPLES_PER_FRAME = 320  # wav2vec2 stride at 16 kHz


class FakeBundle:
    """Mimics MMS_FA: real dictionary/tokenizer/aligner, fake model whose emission
    places each character on a scripted frame."""

    sample_rate = SR

    def __init__(self, script=None, fail=False):
        self.dict = MMS_FA.get_dict(star=None)
        self.script = script or {}  # frame -> char
        self.fail = fail
        self.with_star = None

    def get_model(self, with_star=True):
        if self.fail:
            raise RuntimeError("<urlopen error [Errno -3] Temporary failure in name resolution>")
        self.with_star = with_star
        bundle = self

        class Model(torch.nn.Module):
            def forward(self, wav):
                frames = wav.size(1) // SAMPLES_PER_FRAME
                em = torch.full((1, frames, len(bundle.dict)), -20.0)
                em[0, :, 0] = 0.0  # blank everywhere by default
                for f, c in bundle.script.items():
                    em[0, f, :] = -20.0
                    em[0, f, bundle.dict[c]] = 0.0
                return em, None

        return Model()

    def get_tokenizer(self):
        return _aligner.Tokenizer(self.dict)

    def get_aligner(self):
        return _aligner.Aligner(blank=0)


def write_wav(path, seconds, sr=SR, channels=1):
    n = int(seconds * sr)
    data = np.random.RandomState(0).randn(n, channels).astype("float32") * 0.01
    sf.write(path, data, sr)


class TextTests(unittest.TestCase):
    def test_uroman_hindi(self):
        r = M.Romanizer("hi")
        toks = "दो केबलों से लटकी है।".split()
        norm = [M.normalize_token(t, "hi", r) for t in toks]
        print("\nhi:", list(zip(toks, norm)))
        self.assertEqual(len(norm), len(toks))
        self.assertTrue(all(norm))
        self.assertEqual(norm[0], "do")
        for n in norm:
            self.assertTrue(set(n) <= M.MMS_CHARS)

    def test_uroman_telugu(self):
        r = M.Romanizer("te")
        toks = "రెండు కేబుల్స్‌కు వేలాడుతోంది.".split()
        norm = [M.normalize_token(t, "te", r) for t in toks]
        print("\nte:", list(zip(toks, norm)))
        self.assertEqual(len(norm), 3)
        self.assertTrue(all(norm))
        for n in norm:
            self.assertTrue(set(n) <= M.MMS_CHARS)

    def test_english_normalization(self):
        r = M.Romanizer("en")
        cases = {"Hello,": "hello", "don’t": "don't", "—": "", "...": "", "'quoted'": "quoted",
                 "42": "fortytwo", "1990s": "onethousandninehundredandninetys", "Café": "cafe"}
        for tok, want in cases.items():
            self.assertEqual(M.normalize_token(tok, "en", r), want, tok)

    def test_digits_hi_te(self):
        # num2words has no Hindi -> digits dropped (times interpolated); Telugu works.
        self.assertEqual(M.normalize_token("42", "hi", M.Romanizer("hi")), "")
        self.assertEqual(M.normalize_token("४२", "hi", M.Romanizer("hi")), "")
        te = M.normalize_token("42", "te", M.Romanizer("te"))
        print("\nte 42 ->", te)
        self.assertTrue(te)

    def test_en_fallback_number_words(self):
        self.assertEqual(M._en_number_words(0), "zero")
        self.assertEqual(M._en_number_words(115), "one hundred fifteen")
        self.assertEqual(M._en_number_words(2024), "two thousand twenty four")


class TimingTests(unittest.TestCase):
    def test_frames_to_seconds(self):
        # 2 s of audio, 100 frames -> 320 samples/frame -> 0.02 s/frame
        t = M.frames_to_word_times([[(10, 11), (12, 15)], [(50, 60)]], 32000, 100, 16000)
        self.assertAlmostEqual(t[0][0], 0.20)
        self.assertAlmostEqual(t[0][1], 0.30)
        self.assertAlmostEqual(t[1][0], 1.00)
        self.assertAlmostEqual(t[1][1], 1.20)

    def test_fill_unaligned(self):
        r = M.fill_unaligned(5, {1: (1.0, 2.0), 4: (3.0, 4.0)}, 5.0)
        self.assertEqual(r[0], (0.0, 1.0))
        self.assertEqual(r[1], (1.0, 2.0))
        self.assertEqual(r[2], (2.0, 2.5))
        self.assertEqual(r[3], (2.5, 3.0))
        self.assertEqual(r[4], (3.0, 4.0))
        r = M.fill_unaligned(2, {0: (0.0, 1.0)}, 3.0)
        self.assertEqual(r[1], (1.0, 3.0))


class CliTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        d = self.tmp.name
        self.wav = os.path.join(d, "a.wav")
        self.txt = os.path.join(d, "a.txt")
        self.out = os.path.join(d, "a.json")

    def tearDown(self):
        self.tmp.cleanup()

    def _run(self, text, lang="en", bundle=None, seconds=2.0, sr=SR, channels=1):
        write_wav(self.wav, seconds, sr, channels)
        with open(self.txt, "w", encoding="utf-8") as f:
            f.write(text)
        code = M.main(["--audio", self.wav, "--text-file", self.txt, "--lang", lang, "--out", self.out],
                      bundle=bundle, device=torch.device("cpu"))
        with open(self.out, encoding="utf-8") as f:
            return code, json.load(f)

    def test_mock_alignment_and_invariant(self):
        # 2 s at 16 kHz -> 100 frames of 0.02 s. "hi" at frames 10-11, "-" token, "ok" at 50, 70.
        script = {10: "h", 11: "i", 50: "o", 70: "k"}
        b = FakeBundle(script)
        text = "Hi, — ok!"
        code, j = self._run(text, bundle=b)
        print("\nmock:", j)
        self.assertEqual(code, 0)
        self.assertEqual(j["ok"], True)
        self.assertEqual(j["model"], "MMS_FA")
        self.assertIs(b.with_star, False)
        self.assertEqual([w["text"] for w in j["words"]], text.split())
        w = j["words"]
        self.assertAlmostEqual(w[0]["start"], 0.20, places=3)
        self.assertAlmostEqual(w[0]["end"], 0.24, places=3)
        self.assertAlmostEqual(w[2]["start"], 1.00, places=3)
        self.assertAlmostEqual(w[2]["end"], 1.42, places=3)
        # punctuation-only token fills the gap
        self.assertAlmostEqual(w[1]["start"], 0.24, places=3)
        self.assertAlmostEqual(w[1]["end"], 1.00, places=3)

    def test_resample_and_stereo(self):
        # 44.1 kHz stereo 2 s -> resampled to 32000 samples -> 100 frames
        b = FakeBundle({10: "h", 11: "i"})
        code, j = self._run("hi", bundle=b, sr=44100, channels=2)
        self.assertEqual(code, 0)
        self.assertAlmostEqual(j["words"][0]["start"], 0.20, places=2)

    def test_hindi_token_count_with_mock(self):
        text = "दो केबलों से 42 लटकी है।"
        b = FakeBundle({})  # blank-only emission; aligner still yields a path
        code, j = self._run(text, lang="hi", bundle=b, seconds=4.0)
        self.assertEqual(code, 0, j)
        self.assertEqual([w["text"] for w in j["words"]], text.split())
        for a, c in zip(j["words"], j["words"][1:]):
            self.assertLessEqual(a["start"], c["start"])

    def test_long_audio_60s(self):
        b = FakeBundle({})
        text = " ".join(["word"] * 150)
        code, j = self._run(text, bundle=b, seconds=60.0)
        self.assertEqual(code, 0)
        self.assertEqual(len(j["words"]), 150)
        self.assertLessEqual(j["words"][-1]["end"], 60.0)

    def test_text_too_long_error(self):
        code, j = self._run("a" * 500, bundle=FakeBundle({}), seconds=1.0)
        self.assertEqual(code, 1)
        self.assertFalse(j["ok"])
        self.assertIn("too long", j["error"])

    def test_model_download_failure_mock(self):
        code, j = self._run("hello world", bundle=FakeBundle(fail=True))
        self.assertEqual(code, 1)
        self.assertEqual(j["ok"], False)
        self.assertIn("MMS_FA", j["error"])

    def test_missing_audio(self):
        with open(self.txt, "w") as f:
            f.write("hi")
        code = M.main(["--audio", "/nonexistent.wav", "--text-file", self.txt, "--lang", "en", "--out", self.out])
        self.assertEqual(code, 1)
        with open(self.out) as f:
            self.assertFalse(json.load(f)["ok"])

    @unittest.skipUnless(os.environ.get("MMS_TEST_REAL_DOWNLOAD") == "1",
                         "set MMS_TEST_REAL_DOWNLOAD=1 to hit the real bundle (subprocess)")
    def test_real_bundle_cli(self):
        write_wav(self.wav, 2.0)
        with open(self.txt, "w") as f:
            f.write("hello world")
        p = subprocess.run([sys.executable, os.path.join(HERE, "mms_align.py"), "--audio", self.wav,
                            "--text-file", self.txt, "--lang", "en", "--out", self.out],
                           capture_output=True, text=True, timeout=600)
        with open(self.out) as f:
            print("\nreal CLI exit", p.returncode, f.read(), p.stderr[-500:])
        self.assertIn(p.returncode, (0, 1))

    def test_argparse(self):
        with self.assertRaises(SystemExit):
            M.build_parser().parse_args(["--audio", "a", "--text-file", "b", "--lang", "fr", "--out", "c"])
        a = M.build_parser().parse_args(["--audio", "a", "--text-file", "b", "--lang", "te", "--out", "c"])
        self.assertEqual((a.audio, a.text_file, a.lang, a.out), ("a", "b", "te", "c"))


if __name__ == "__main__":
    unittest.main(verbosity=2)
