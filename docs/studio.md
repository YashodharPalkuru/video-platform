# vp studio: the review app

A local web app that walks one video from topic to publish pack. Each step is made by a Claude skill or a `vp`
command; you review what it made, approve it or ask for changes, and the next run reads your comments.

```
vp workspace init ~/Projects     # finds video-platform, design-studio and channel repos side by side → workspace.yaml + CLAUDE.md
vp studio --workspace ~/Projects # http://localhost:4318
```

Inside a channel repo, `npx vp studio` works without a workspace (one channel, this package as the platform).
In an empty folder, `vp studio` opens on **Setup** and **New YouTube channel**: the first channel is created there and
`workspace.yaml` is written with it.

## Channel profiles

Each YouTube channel is a profile: its own folder and git repo (channel.yaml, CLAUDE.md, playbook/, videos/). The menu at
the top right of every page switches channel, opens the channel profile, skills and setup, creates a channel, and sets
the theme (Light, Dark, Auto). The channel is in the URL, so each browser tab (or browser) can work on a different
channel against one studio; runs queue per channel. Two workspaces run as two studios: a busy port moves to the next
free one (4318, 4319, …) unless `--port` is given.

| Screen | What it does | Server |
|---|---|---|
| Setup (`#/_setup`) | Claude Code installed and signed in (subscription login, no API key), Node 20+, git, ffmpeg, GitHub Packages token; each failing check shows the fix and the command | `GET /api/setup[?fresh=1]` (src/studio/setup.ts) |
| New channel (`#/_new`) | checks, then the `vp create-channel` answers; writes the template next to the other channels, `git init` + first commit, adds it to workspace.yaml | `POST /api/channels` (src/scaffold/channel.ts) |
| Profile (`#/<ch>/_profile`) | Getting started (npm install, narrators, keys), Profile form (channel.yaml fields, comments kept, schema-checked), Keys, Rules for Claude | `GET …/settings`, `PUT …/profile`, `PUT …/keys/<NAME>`, `POST …/install`, `PUT …/rules?path=` (src/studio/profile.ts, rules.ts) |
| Skills (`#/<ch>/_skills`) | the platform skills every run loads (read-only) and the playbook file that adjusts each for this channel | `GET /api/skills?channel=` |

**Keys** (ElevenLabs, Google, Azure, Sarvam) go to the channel's `.env` (chmod 600, git-ignored). The server only says
whether a key is set (in `.env` or the studio's shell) and whether the channel's voices need it; a value never goes back
to the browser. YouTube sign-in stays `vp youtube login` (Google tokens in ~/.config/video-platform/youtube/).

**Channel rules, strongest first.** 1) Checks in code: channel.yaml limits and the vp check, standard and QA gates block a
step whatever Claude wrote. 2) `CLAUDE.md` in the channel: Claude reads it on every run (runs start in the channel root).
3) `playbook/<step>.md`: each video-* skill reads its file first and it wins over the skill's defaults. Skills stay in
the platform and are changed there by PR; a per-channel copy of a skill would drift and only loads when Claude picks it.

## How it fits together

```
browser (studio-ui/, React + the design system)
   │  JSON over http://127.0.0.1:4318  (writes need header x-vp-studio: 1; other Host names refused)
   ▼
cli/studio.ts  ── reads ──▶ channel repo files (src/studio/state.ts)
   │           ── writes ─▶ videos/<slug>/approvals.json, comments.json   (src/studio/review.ts)
   │
   └─ runs (cli/studio-run.ts) = the platform job queue (src/queue), one-job queue per run in <out>/queue/<id>/
        │    slots shared with `vp queue` runs: render 1, stills 1, claude 2, light 4 (channel-wide leases)
        ├─ vp steps:  <channel>/node_modules/.../vp.mjs (the channel's pinned version) or the workspace platform
        ├─ extension actions: vp args declared by the extension's panel
        └─ Claude steps: claude -p … (src/studio/claude.ts), cwd = channel repo, --add-dir platform + design,
                         --plugin-dir platform (the video-* skills), --resume the step's last session
```

Nothing is hidden in a database: delete `approvals.json` and `comments.json` and the video is unreviewed again.
Runs live in the job queue's folder, `<out>/queue/<id>/` (`queue.json` with `origin.by: studio`, the job's state and
log), git-ignored with the rest of `out/`. `vp queue list` shows them next to batch queues; a run the studio left
unfinished (crash, restart) resumes with `vp queue run <id>`.

## The workflow

`src/studio/steps.ts` lists the steps, what makes each one, the files it leaves, what you check, and what each needs.
They read as **four stages**, each ending at one checkpoint (the left column of a video page):

| Stage | Steps (→ waits, ∥ alongside) | Checkpoint |
|---|---|---|
| Plan | Topic → Research | Topic and key facts |
| Write | Script → Fact check | The script and its facts |
| Picture | Visuals ∥ Thumbnail | Storyboard and a thumbnail |
| Produce | Localize, then per language: Voice → Stills ∥ Render → Check; Publish pack | Watch each language |

| Step | Made by | Files | Needs |
|---|---|---|---|
| Topic | video-topics | brief.md | |
| Research | video-research | research.md, claims.json | Topic |
| Script | video-script | script.md, beats.md | Research |
| Fact check | `vp check --script --report`: claims sheet + every number in script.md, no storyboard needed (failures send Research or Script back) | claims.json, out/<slug>/facts-script.json | Script |
| Visuals | video-visuals; gate: every number in the storyboard has a claim for its scene | visuals/visual-plan.md, visuals/frames/*.png, storyboard.json | Script |
| Thumbnail | video-thumbnail | thumbnails/*.png | Script |
| Localize | video-localize | localize/review.md (only for more than one language) | Visuals |
| Voice | `vp voice` (free draft), per language | public voice manifests | Visuals; other languages also Localize |
| Stills | `vp stills`, per language | contact sheets, per-scene stills, stills-standard.json, stills-pace.json, stills-text.json | Voice |
| Render | `vp render --draft` (final as an option), per language, with the studio's vp so the standard names scenes | mp4 + srt | Voice |
| Check | `vp check --stage voice`, per language | render scores | Render |
| Publish pack | video-publish | publish/pack.md | Voice (chapter times) |

**Run stage** starts every step of the stage that can start now. Slots decide what runs at once (render 1,
stills 1, claude 2): English can be voiced and rendered while Hindi is still being translated.

A step's status comes from its files and your decision: *not started*, *ready for review*, *approved*,
*changes asked*, or *changed since approval* (the files changed after you approved: the decision stores a
fingerprint of them). A step is **out of date** when something it was made from changed later (e.g. you edited the
script after the storyboard was made); the page says so and Autopilot runs it again. Approving **Visuals** also runs
`vp approve <slug> script` and approving **Voice** runs `vp approve <slug> draft`, so the paid-voice gate stays where
it was. Paid voice itself is never started from the app.

### Gates: the standard checked where the problem is made

The visual standard (docs/standard.md) used to be measured only on the render, the most expensive place to find a
problem. Each rule is now checked at the earliest step that can check it (`src/standard/early.ts`):

| Rule | Checked at | How | Fixed by |
|---|---|---|---|
| Beat gap ≤ 2.8 s, still ≤ 1.5 s | Visuals (estimate), Voice (real scene lengths) | Time props (`at`, `…At`) and sound cues per scene | Visuals |
| Narration ≤ 160 wpm | Voice | Word timings | Voice setting (speed), or trim narration |
| Solid 8–15 %, centre 45–55 % | Stills | `motion_bench --framing` on each settled still | Visuals |
| Beat gap, still (measured) | Stills | Quick render of every 0.2 s at 1/5 size (`stills-pace.json`), measured like the draft, scenes named | Visuals |
| Small text, text layers, overlapping text (measured) | Stills | macOS Vision reads each scene's settled middle still (`stills-text.json`); the same checks as `vp film`, scenes named | Visuals |
| New pictures a minute (measured) | Stills | `film_measure.py --picture-only` on the quick render (`stills-pictures.json`): the film measure, longest holds and their scenes named | Visuals |
| Real media shown big (measured) | Stills | Each scene with media rendered again with its media painted black, then white (`stills-media.json`): the share of the frame media covers; `heroMediaArea` 15%+ in `minHeroMediaShare` 25%+ of scenes | Visuals |
| All of them | Render | The video itself: final confirmation | Visuals |

Estimates warn; measured results block approval. A failing gate shows the failures and **Fix with Claude**, which
runs the step that owns the problem with the failures as its instruction.

### Autopilot

On by default for a new video (channel.yaml `autopilot.startOnNewVideo`). It walks the stages on its own up to the
draft render, live on the page: the stages light up, each step ticks through running → approved, and **Decided for
you** lists every approval with its reason (each can be undone; undo pauses Autopilot).

- Claude steps get a second, read-only Claude pass that judges the outputs against the step's gate and answers with
  a verdict and a fix. vp steps count on their exit code and the gates.
- A failed gate or review sends the owning step back **with the failures as its instruction**, at most
  `autopilot.maxFixes` times (default 2); a failed Claude run retries with what went wrong. Then it stops for you.
  A sign-in error or a failing vp command stops at once (a blind retry would fail the same way).
- A Claude step that runs longer than `autopilot.maxRunMinutes` (default 45; 0 = off) pauses Autopilot once and asks
  you. The run is not stopped: **Continue** lets it finish and carries on, **Stop** ends it.
- When an upstream output changes, the steps made from it are unapproved and run again, after 60 s of quiet.
- Always stops for you: paid voice, the final render, Check (sign-offs), Publish pack, any upload. Its approvals are
  by `autopilot`, which is never a sign-off in claims.json and never passes a credit gate.
- A lost connection to Claude's API (no internet, DNS) stops Autopilot at once with that message and spends no
  try. **Try again** continues the cut-off Claude session where it stopped, without a new lead brief.
- channel.yaml `autopilot.pauseAfter: [script]` adds checkpoints (none by default).
- After a Stop there are two ways on: **Continue Autopilot** carries on from the first step that is not approved or
  is out of date (approved steps are kept). **Start over from Topic** takes back every approval up to the draft,
  the owner's too, and makes each step again in order in a fresh Claude session; it asks first, since it spends a
  whole video's Claude usage again. Start over is also offered when Autopilot is paused, blocked or done.

#### Spending fewer Claude runs

Autopilot is built so that code does what code can, and Claude only what is left:

| Rule | What happens | Where |
|---|---|---|
| Free checks first | Claude reviews a step only after its code gates pass. Script: the fact check (`vp check --script`) runs before the review, so a script with an unsourced number goes back without a review spent | `flow.ts` `PRE_REVIEW` |
| Scoped fixes | A gate (or review) that names scenes sends the step back for **those scenes only**: a short prompt, a fresh session, no skill run, no lead brief. Applies to Visuals and Localize, when at most half the scenes are named | `src/studio/scope.ts` |
| Verified in code | After a scoped fix, the storyboard is compared scene by scene with what it was. Other scenes changed: warned, reviewed in full. Only the named scenes changed: the review reads those scenes only | `verifyScope` |
| No second review | A gate fix of a storyboard Claude already passed, with every other scene and all words (narration, on-screen text) unchanged, is approved by the gates alone | `scopedOk` |
| Localize kept | The same fix changed no words, so the translation still stands: Localize is approved as it is, not made again | `kept` |

**Models.** The studio starts every Claude run as its own process with a fixed `--model`, so the model is set by
code, not suggested in a prompt. Platform defaults (`src/models/config.ts` `DEFAULT_MODELS`), used when channel.yaml
says nothing:

| Run | Model | Why |
|---|---|---|
| Topic, Script, Visuals | opus | They decide what the video says and shows |
| Research, Thumbnail, Localize, Publish pack | sonnet | |
| Scene fixes, video lead | sonnet | Small or bookkeeping work |
| Review where the lead is off | haiku | Reads a few files, answers one line |

Measured for Script on 12 Dec 2026 (same brief, 2 topics, 3 blind judges, score of 10): Sonnet 5.8, Opus 8.3,
Fable 8.0. A channel changes single entries in **Profile → Claude models** or in channel.yaml; everything it does
not name keeps following the platform:

```yaml
models:
  # all: fable               # one model for every run; the entries below are kept but unused
  steps: {visuals: fable}    # topic, research, script, visuals, thumbnail, localize, publish
  review: haiku
  lead: sonnet
  fix: sonnet
  default: sonnet            # every run without its own entry
autopilot:
  lead: [script, visuals]    # true (default), false, or the steps that get a lead
```

Values are Claude Code `--model` aliases (`haiku`, `sonnet`, `opus`, `fable`) or full ids; `account` means no flag
(your Claude account's own default). Each run records the model that actually ran and shows it in the runs bar.

`models.all` (**One model for every run** on the same screen) puts every step, scene fix, lead and review on one
model. `STUDIO_CLAUDE_MODEL` in the environment still overrides all of it, and is the only setting the studio chat follows.

State per video: `<out>/queue/autopilot/<slug>.json`, so a reload or a restarted studio picks it up. Logic:
`src/studio/flow.ts` (pure, tested); driver: `cli/studio-autopilot.ts`.

## The review contract (for skills)

- `videos/<slug>/approvals.json`: `{version, steps: {<step>: Decision}, scenes: {<sceneId>: Decision}}`, Decision =
  `{status: approved|changes, at, by, fingerprint, note?}`. Only the app writes it.
- `videos/<slug>/comments.json`: `{version, comments: [{id, at, by, step?, scene?, lang?, time?, file?, text, status, reply?, addressedAt?, run?}]}`.
  A skill addresses every `open` comment for its step, then sets `status: addressed`, a one-line `reply`,
  `addressedAt` and `run`. Only the owner sets `resolved`.

## Claude and billing

The app runs Claude Code headless (`claude -p`) on your machine, signed in with your Claude subscription.
`--bare` is never used (bare mode needs an API key), and `ANTHROPIC_API_KEY` / `ANTHROPIC_AUTH_TOKEN` are removed from
the child's environment, because in `-p` mode a key in the environment wins over the login
(code.claude.com/docs/en/authentication, "Authentication precedence"). Runs count against your plan's usage
limits; the dollar figure a run shows is Claude Code's API-price estimate, not a charge. To bill an API key
instead, start the studio with `STUDIO_CLAUDE_API_KEY=1`. channel.yaml `models:` picks a model per kind of run
(see Autopilot); `STUDIO_CLAUDE_MODEL` forces one for all.

Claude may read, edit and write inside the channel, platform and design repos, run `vp`, `python3`, `node` and
read-only git, and search the web. It may not commit, push, run paid voice (`--final`, `--confirm`) or `curl`.

## Extensions

Platform modules (queue, cost ledger, QA, Shorts, assets, YouTube) add panels without touching the UI. A panel is
data: the server calls `view()` and the app draws stats, tables, files, markdown, alerts and action buttons with the
design system. An action is a list of `vp` arguments; it runs through the job queue, so it gets live logs, history
and slot limits for free. Types: `src/studio/extension.ts`; small reference: `src/studio/files-panel.ts`.

A built-in panel lives next to its module and is registered in that module's manifest; nothing else changes
([contributing.md](contributing.md)):

```ts
// src/hello/panel.ts
export const hello = defineExtension({
  id: 'hello', description: 'Example',
  panels: [{id: 'hello', title: 'Hello', icon: 'star', scope: 'video'}],
  view: (_panel, {slug}) => ({sections: [{kind: 'actions', items: [{id: 'check', label: 'Run checks', vp: ['check', '{slug}']}]}]}),
});
// src/hello/module.ts: export default defineModule({id: 'hello', ..., studio: hello});  then npm run modules
```

A workspace can load its own without changing the platform: `workspace.yaml` → `extensions: [tools/my-ext.mjs]`
(default export a StudioExtension). The server checks its shape and its `apiVersion` (EXTENSION_API_VERSION, now 1)
and skips it with a warning if either is wrong.

## The UI

`studio-ui/` is a Vite + React app on GitHub's [Primer](https://primer.style) (`@primer/react`, `@primer/octicons-react`,
`@primer/primitives`, all MIT, from public npm). Why Primer and not Monodot: the studio is a work tool (lists, review
states, forms, logs), which is what Primer is built for; Monodot stays the brand system for videos, thumbnails and
sites. `studio-ui/src/ui/` is the only folder that imports Primer: views use its small API (`Button`, `Badge`, `Tabs`,
`Input`, ...), so a Primer upgrade touches one folder. App CSS (`studio.css`) uses Primer tokens only
(`--fgColor-*`, `--bgColor-*`, `--base-size-*`). The built bundle `studio-ui/dist/` is committed and shipped in the
package. After changing the UI: `npm run studio:build` (no token needed) and commit `studio-ui/dist`.
`npm run studio:dev` serves the UI with hot reload against a running `vp studio`.

**Layout.** Header: home, where you are (channel / video), a warning when Claude is not signed in, and the channel
profile menu (channels, profile, skills, setup, Light / Dark / Auto, dictation language). Left: Overview and the
channel's videos, each with one dot per step (green approved, amber needs you, blue changes asked, hollow to do).
Middle: the page. Right, on video pages: the **Claude pane** (below).

**Home.** One number (videos that need you), one green button (review the next one), and the rest as a list.

**Claude pane.** What Claude or vp is doing now (runs, live log, Stop), and one box to talk to it. Your words go to
what you are looking at: the open step, the open scene, or the render on Watch. Save them as a comment (the next run
reads it) or, on a Claude step, **Run with this** (Claude redoes the step now with your words as the instruction).
From 1280 px the pane sits beside the page (hide it with its button; the choice is remembered); narrower, the
**Claude** button in the video header opens it as a sheet.

Keys: in a scene, `A` approves, `C` asks for changes, `←` `→` move, `Esc` goes back to the grid. Hold `V` to talk
(below).

**Colour means status, never decoration.** Amber = needs you (ready for review, changed since approval, Claude replies
to check), green = approved, blue = Claude or vp is on it (running, changes asked), red = failed only. Colour always
comes with an icon and words. Each screen has one green (Primer primary) button for its main action: Approve when a
step waits for review, Run when it has not started, Review on Home.

**Narrow screens.** Below 1012 px the video list moves behind the menu button and the Claude pane behind the Claude
button; below 860 px the steps become one picker and Approve / Ask for changes stay at the bottom of the screen.
Touch screens get 44 px targets.

### Talk instead of type

The Claude pane has a big mic. Every box that goes to Claude (Ask for changes, a run's instruction, comments) also has
a mic button: press, talk, press again; the words are added to the box for you to check before sending. On a scene (one by one) and on Watch, hold `V`
and talk: on release the words are saved as a comment on that scene, or at that moment of the video (it pauses).
The language is set in the profile menu (English (India) by default, English (US), Hindi, Telugu).

| Engine | Where | Cost | Notes |
| --- | --- | --- | --- |
| Browser speech recognition (built in) | Chrome, Edge, Safari | Free | Live words while you speak. Chrome sends the audio to Google, Safari to Apple. Firefox has none: the mic hides. |
| macOS dictation | Any box, any browser | Free | Press `Fn` twice. |
| Claude Code `/voice` | Terminal in the workspace | In your Claude plan | The dictation of the Claude apps. Anthropic offers it only in its own apps, not to other apps. |
| Local Whisper (planned) | Your Mac, offline | Free | Better for accents; about 1.6 GB model. |
