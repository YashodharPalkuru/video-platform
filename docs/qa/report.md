# QA report: chat-first studio

15 Dec 2026, 04:50 UTC, branch `claude/chat-first-studio` (local, not committed).

## Result

- **End-to-end suite** (`test/e2e/studio.e2e.mjs`): **90 tests, 90 pass**, about 2.5 minutes.
- **Unit tests** (`npm test`): 264 pass. Typecheck clean. The UI builds from a clean `npm ci`.
- **Bugs:** 26 found, 26 fixed (see [bugs.md](bugs.md)). BUG-26 (high) came up while preparing a real private upload: a Short would have used the long video's title, chapters and captions and overwritten its upload record. It has a unit test.
  - QA re-checked BUG-01 to BUG-19 by hand after the fixes. All are verified, and that pass found BUG-20 to BUG-25.
  - BUG-20 to BUG-25 are fixed. Each one has a test, apart from BUG-22 and BUG-23. I checked BUG-22 by stopping a draft build. I checked BUG-23 in code only, because a real check would upload.
- **Questions:** of the 10 open questions, 4 became bugs and are fixed (BUG-22 to BUG-25). Of the other 6, 4 are fixed (older cards are locked, the Analytics default, the copied chat session, the double slash) and 2 are still open:
  - the publish dry run does not use the thumbnail picked on the card;
  - `/api/setup` takes about 1 s.

## How it was tested

A QA agent with no context of the build wrote the suite from the docs and the running app. It logged bugs in `docs/qa/bugs.md`. I fixed them, and the agent then re-verified each one by hand.

The suite:
- drives the real server and the built app in Chrome, on a copy of the test channel;
- uses a stand-in for Claude, so it spends no plan quota;
- runs only free tools.

The paid voice and every upload are blocked at three levels: no test clicks them, the browser aborts those requests, and the server runs without voice keys.

Outside the suite:
- 2 real Claude messages: a new video reached the Story pick card.
- Earlier, in the app on the turbine-blades video: review, approve, publish pack and 3 thumbnails, then the publish card. Upload was not clicked.
- The Shorts step: Claude cut 3 Shorts, then used the panning crop to fix a clipped label.

## By feature

| Feature | Result |
|---|---|
| Start page: composer, Enter / Shift+Enter, instructions into brief.md, starters, recent list, "Waiting for you" | pass |
| Theme toggle (kept over reload), hash routes, channel menu (closes on an outside click) | pass |
| Step rail (matches `vp explainer status`, red dot, click scrolls) | pass |
| Chat markdown (raw HTML shown as text, unsafe links blocked) | pass |
| Pick cards: recommended, one pick per card, picks.json, paid-voice confirm, busy refusal, older cards locked | pass |
| Show blocks and lightbox (keyboard, Escape, focus returns) | pass |
| Publish card: fields, 100-character limit, thumbnails, confirm, single upload | pass (upload not run) |
| Publish dry runs: long video (upload, thumbnail, captions) and Short 1 (its own title, no captions, own record) | pass |
| Running for you: jobs, Stop really stops, player, contact sheet, "Comment at this moment" | pass |
| Module panels: per video and per channel; only declared commands run; dry runs leave a note without waking Claude | pass |
| Analytics: numbers match the ledger and history.csv; Gemini or ChatGPT plan named correctly | pass |
| Setup: CLAUDE.md, models (queued saves), keys never returned, checks, phones section | pass |
| New channel: validation, git, workspace.yaml, survives a restart, non-Latin names | pass |
| Security: writes need the studio header; file API refuses `../`, `.env`, `.git`; slugs checked; JSON checked | pass |
| Errors: unknown video 404, offline banner when the server stops | pass |
| Phone (375 px) and tablet (768 px): no sideways scroll | pass |
| Keyboard: header order, focus rings, message box focus | pass |
| CLI: `vp explainer` status, check, sheet, times, draft build, Shorts; publish dry run | pass |

## Not tested

- **A real private upload:** blocked until YouTube access is set up on this Mac (`docs/youtube.md`, "One-time setup") and the target channel is chosen.

- Dictation, which needs a microphone.
- Phone pairing over Tailscale or Wi-Fi.
- Windows.
- The paid voice and real uploads.
- The Queue panel's storyboard buttons, which are not used for explainer videos.

## Rerun

```sh
npm run studio:build
node --test test/e2e/studio.e2e.mjs
```

The suite copies the test channel from `VP_E2E_CHANNEL`. That channel has a finished video, so it is too big to keep in the repo. See `test/e2e/README.md`.

Screenshots are in `docs/qa/screenshots/`.
