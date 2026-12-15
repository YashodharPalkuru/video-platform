# vp studio end-to-end tests

`studio.e2e.mjs` drives the real `vp studio` server (cli/studio.ts) and the built app (studio-ui/dist) in Chromium.

```sh
node --test test/e2e/studio.e2e.mjs                 # about 4 minutes
node --test --test-reporter=spec test/e2e/studio.e2e.mjs
```

What it does:

- copies the test channel (`VP_E2E_CHANNEL`, default: the QA scratch copy of `engineering-explained` with its finished
  video `turbine-blades`) into a temp folder, then normalises it: a seeded chat (`out/studio/chat/turbine-blades.json`)
  with every block kind, known `picks.json`, a known ledger and `performance/history.csv`, no `.env`, no jobs;
- starts its own `vp studio --port 0` on that copy, and a second one on an empty folder (New channel flow);
- stands in for Claude with `test/e2e/fake-claude.mjs` (`STUDIO_CLAUDE_BIN`), so no plan quota is used; the fake logs
  each run's arguments so the tests can check the safety flags, the model and the removed API keys;
- runs only free tools: draft builds, publish dry run, `vp youtube status`, sheet, times, one Short (`--only 3`).
  The paid voice and every upload are never started: no test clicks them, the browser aborts those requests anyway,
  and the server runs without voice keys;
- stops both servers and deletes the temp folders (`KEEP_E2E=1` keeps them).

Tests named `[BUG-NN]` check the documented behaviour of an open bug in `docs/qa/bugs.md`. They are marked `todo`: they
run and are reported (`# BUG-NN`), but do not fail the run. When a bug is fixed, its test passes; then drop the `todo`.

Needs:

- the UI built (`npm run studio:build`), ffmpeg, the explainer Python (`vp explainer setup`);
- Playwright. If `playwright` does not resolve from this repo, set `PLAYWRIGHT_MODULE=/path/to/node_modules/playwright`
  (the test also looks in `../ds-motion` and `../design-studio`). If Playwright's own Chromium is not installed it
  falls back to the installed Google Chrome (`channel: 'chrome'`).

Options: `VP_E2E_CHANNEL=<channel folder>`, `QA_SCREENSHOTS=1` (save key screens to `docs/qa/screenshots/`),
`KEEP_E2E=1`.
