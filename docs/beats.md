# Beats

Cuts that land on the music's beat feel intentional; cuts a few frames off feel sloppy. `vp beats` finds a track's beat grid and the explainer build uses it.

| Command | What it does | Cost |
| --- | --- | --- |
| `vp beats <audio> [--out grid.json]` | tempo, beat grid, bar starts of one track | free |
| `vp beats setup` | installs the beat finder now (it also installs itself on first use) | free, about 400 MB once |

## How it works
1. `cli/beats.py` (librosa, ISC licence) finds beats, their accent and onsets.
2. `src/beats/grid.ts` fits the beats to an even grid (least squares on beat indices), so missed beats and librosa's rough tempo number (often 1-2% off) don't matter. Bar starts are the beat phase with the most accent. Tested in `test/beats.test.ts`.
3. Picking a soundtrack (`vp explainer music <slug> --use <file>`) stores the grid in `music.json` as `beats` (`null` when the track has no steady beat).
4. `vp explainer build` moves each cut to the nearest beat within 150 ms, never past a neighbouring cut and never making a shot shorter than 0.6 s. The voice is not touched. It prints `cuts on the beat: N%` (a report, not a gate). `"beatSnap": false` in `shots.json` turns it off.

The Python lives in `~/.cache/video-platform/beats-py` (`VP_BEATS_VENV` to move it). With `uv` installed it brings its own Python; else it uses the system Python 3.

Measured 18 Dec 2026 on a 100 BPM test track: grid 100.25 BPM, fit 5 ms; 5 voice-timed cuts went from 2 to 4 on the beat (one was 270 ms from any beat and stayed).
