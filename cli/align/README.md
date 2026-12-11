# MMS forced alignment

Word-level timestamps for TTS audio using Meta MMS (`torchaudio.pipelines.MMS_FA`).
Any language MMS covers. Non-English text is romanized with `uroman` (with a language hint for the codes in `UROMAN_LCODE`). Tested on `en`, `hi`, `te`.

`vp` runs it from the installed package (`node_modules/@studio/video-platform/dist/cli/align/`); below, `ALIGN` is that folder.

## Install

```sh
python3 -m venv .venv-align
.venv-align/bin/pip install -r $ALIGN/requirements.txt
```

`torchaudio==2.11.1` on macOS arm64 needs macOS 14+. On older macOS use
`torch==2.11.0 torchaudio==2.11.0`.

## Usage

```sh
python3 $ALIGN/mms_align.py --audio in.wav --text-file in.txt --lang en --out out.json
```

Success: `{"ok": true, "model": "MMS_FA", "words": [{"text", "start", "end"}, ...]}` with one entry
per whitespace token of the text, in the same order. Failure: `{"ok": false, "error": "..."}` and exit code 1.

Device: CUDA, then MPS, then CPU. On MPS the model runs on the GPU and the alignment step runs on the CPU.

## Model download

The first run downloads about 1.2 GB of weights from `dl.fbaipublicfiles.com` into the torch hub cache
(`~/.cache/torch/hub/checkpoints`, or `$TORCH_HOME`). Later runs work offline. To fetch them ahead of time:

```sh
python3 -c "from torchaudio.pipelines import MMS_FA; MMS_FA.get_model(with_star=False)"
```

## Tests

```sh
python3 cli/align/test_mms_align.py   # in a video-platform checkout;   # no weights needed (mocked model)
```
