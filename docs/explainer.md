# Image-led explainers: `vp explainer`

The tools under the studio's chat for "how things work" videos: one picture per line of the script, moving the way
the words move (zoom in, a real object dissolving into its blueprint, particles for air and gas, labels that point).
Claude decides what to make (skill `video-explainer`); these commands do the exact work. They also run on their own
in a channel repo.

| Command | Does | Costs |
|---|---|---|
| `vp explainer status <slug> [--json]` | which steps are done (the studio's rail) | free |
| `vp explainer check <slug> [--drafts]` | `shots.json` (or every option in `shots-drafts.json`, before the pick) against its files, cards, library scenes, guest styles, and the format's length, pace, camera and must-haves (advice) | free |
| `vp explainer check <slug> --story [--drafts]` | `story.md` (or every script in `story-drafts.md`, before the pick): each number against `facts.md`, the opening, the ending, turns, length, words copied from an example video. No model, about a second | free |
| `vp contest <slug> hook` · `vp contest <slug> title --option ... --option ...` | options judged blind by the critic's model, two at a time in both orders; hooks that break a rule are left out first. Best first, and `hook-contest.json`. It orders, the owner picks: on 30 real pairs it found the stronger opening 22 to 24.5 times, and titles alone did as well | your plan, a minute or two |
| `vp explainer keep <slug> <step>` | a step marked "look at this" is still fine | free |
| `vp explainer sample "<text>" --voice <id> --out voice/samples/x.mp3 --confirm` | a voice sample, at most 300 characters (repeat `--voice --out` for more voices) | ElevenLabs credits (refused without `--confirm`) |
| `vp explainer opening <slug>` | the first 30 seconds as a small draft, with only its own pictures and scenes made, so the look and pace are judged before the rest | the plan's images |
| `vp explainer voice <slug> --voice <id> --confirm` | the whole story read aloud, with each shot's start and end | ElevenLabs credits (refused without `--confirm`) |
| `vp explainer voice <slug> --draft` | the same files with this Mac's own voice (`say`), one line at a time so shot times are exact; for testing a video end to end. The publish gate refuses it | free (macOS only) |
| `vp explainer host <slug> --use <name>` | who is on screen, from the host library ([The host](#the-host)) | free |
| `vp explainer host <slug> --take <recording>` | a person's recording as narration and picture ([The host](#the-host)) | free (whisper on this computer) |
| `vp explainer sing <slug> <recording>` | a person singing becomes the whole video: notes, shots, and the singer in front of them ([notes.md](notes.md)) | free (this computer) |
| `vp explainer times <slug>` | redo the shot timings from the saved voice (after fixing a line's punctuation) | free |
| `vp explainer image <slug> --out <rel.png> --prompt "..." [--ref <rel.png>]` | one image | your ChatGPT or Google plan |
| `vp explainer images <slug> [--only <id,id>]` | every missing shot image, styled by the picked look | your plan |
| `vp explainer sheet <slug>` | 16 frames on one image, for checking before anyone watches | free |
| `vp explainer build <slug> [--draft] [--fresh]` | the video and its captions; `--draft` is half size and fast; only shots that changed are drawn ([A small fix](#a-small-fix)) | free (this computer) |
| `vp explainer shorts <slug> [--only <id>] [--voice <id> --confirm \| --draft-voice] [--anyway]` | vertical Shorts from `shorts/cuts.json`: `script` = new words in their own voice over shots of the video, `parts` = pieces of the video joined (old `from`/`to` still work). Runs the Shorts check first and refuses a Short that never answers (`--anyway` overrides). Hook and captions burned in, clear of the apps' buttons. `focus`, `frame: "fit"`, `box`, `bg` set the picture | free for `parts`; a new voice for `script` is paid, `--draft-voice` is free and can never be uploaded |
| `vp explainer check <slug> --shorts [--drafts] [--judge]` | does each Short open cold, ask, answer and end on a whole sentence; `--judge` has the critic read each one as a stranger (advice only, not yet measured) | free; `--judge` uses the plan |
| `vp beats <audio>` | the soundtrack's beat grid; picking a track stores it and the build puts cuts on the beat ([beats.md](beats.md)) | free |
| `vp explainer setup` | the render engine's Python (Pillow) in a private folder, once | free |

The studio runs `voice --confirm` and the uploads itself, only when you pick or click. Claude's permissions refuse
anything with `--confirm`.

## Files (`videos/<slug>/`)

`brief.md` the topic and your instructions · `facts.md` numbered facts with sources · `story.md` the picked script ·
`shots.json` the picked shot list · `look.json` the picked look · `images/` · `voice/` (voice.mp3, alignment.json,
shot-times.json, voice.json) · `overlays.py` (optional drawing for this video only) · `picks.json` (your picks,
written by the studio) · `publish/pack.md`, thumbnails, `publish/youtube.json` · `shorts/cuts.json`.
Renders go to `out/<slug>/<lang>/`: `<slug>-<lang>.mp4`, `-draft.mp4`, `.srt`, `sheet.png`; Shorts to `out/<slug>/shorts/`.

## The host

A video picks a format (what happens), a style (how it looks) and a host (who talks, and where they sit). Without
`host.json` it is voice only and every frame is drawn as before. `vp explainer host <slug>` lists the hosts, `--use
<name>` picks one.

| Kind | On screen | Voice |
|---|---|---|
| `voice` | nobody | any |
| `recording` | a person's own recording | the recording is the narration |
| `character` | a drawn person or caricature; the mouth follows the voice | any |
| `avatar` | not built yet | |

**Where they live.** The platform's hosts are `templates/hosts/<id>/{host.json, host.md}`: the kind, the layouts and what
the owner has to give. They are public, so they never hold a real person's face, recording or voice id. A channel makes
its own in `hosts/<name>/host.json`: `{"title": "Asha", "from": "drawn-presenter", "voice": "<voice id>"}`. That is where a
voice belongs to a host: the video's voice step starts from it. Optional there: `layouts`, `frame`, and `pictures/` for a
channel's own character: `closed.png`, `half.png`, `open.png` and `blink.png`, transparent, one drawing in the same size and
place, where only the mouth and the eyes change.

**Where they sit.** The host moves by what each shot is for (its `intent`), so one host works with every format:

| Layout | Use it for |
|---|---|
| `corner` | most of the video; `--corner bottom-left` moves it |
| `side` | one idea explained slowly |
| `full` | the hook, a joke, the ending; covers the shot's picture and labels |
| `hidden` | a picture that needs the whole frame; the default for `you`, who comes in full at the big moments |
| `front` | a person without their background, standing in front of the picture on the right (a recording only) |
| `close` | the same, nearer: a held note, the point that matters most |
| `panel` | a panel on the right over the picture, for a picture that keeps that part free |

**Without their background.** `front` and `close` need the person cut out of their recording. `vp explainer host <slug>
--cut-out` does it on this computer (`cli/matte.py`, MediaPipe, about 400 MB once) and writes `host/matte.mp4`; choosing
one of the two layouts runs it by itself. One person, an even background and good light give the cleanest edge.

`--layout side` sets the video's layout, `--layout full --intent punchline,section` those intents', `--layout hidden
--only 4,9` those shots'. A plan can also set the first and the last shot (`first`, `last`). Who wins: the shot, then
first and last, then the intent, then the video's. `vp explainer check` names labels and
captions the round window covers.

**Plans.** Where a host sits is also its own library, `templates/host-plans/<id>.json`: `{id, title, summary, layouts}`,
with `layouts` as in a host. Any plan goes with any host: `--plan <id>` replaces the layouts the host came with, and it
stays when the video changes host. Layouts set for single shots stay too.

**A recording.** `--take <recording>` reads it with whisper on this computer, finds each shot's line in it, and writes
the same `voice/` files a bought voice does; it names lines that were not said and long parts that are not in the
script. It is copied to `videos/<slug>/host/`, which git ignores. `face` and `zoom` in `host.json` say where the face is
and how tight the window is.

A new layout is one entry in `LAYOUTS` (`src/explainer/host.ts`) and one function in `cli/explainer/host.py`; a new kind of
host is one entry in `KINDS` and one class in `SOURCES`.

## A small fix

A build keeps each shot it drew as a small video in `out/<slug>/<lang>/drawn/final/` (and `draft/`), named by a fingerprint of
everything its picture is made from: its entry in `shots.json`, its images or scene frames, `overlays.py` when it uses an
overlay, its length, the host when one is in it, the finish, the engine and ffmpeg. The next build draws only the shots
whose fingerprint changed, says which, and joins all of them without encoding again. The sound, loudness and render check
are done over the whole video each time.

- Two shots that share a picture are both drawn again, and so is a shot that joins (push, whip, dissolve) into a changed one.
- A new voice changes the lengths, so most shots are drawn again.
- An overlay that reads a file of its own is not watched: `--fresh` draws every shot.
- The folder takes about as much disk as the video. It is safe to delete.
- A render's temporary files (a copy of the scenes and media) sit in `vpr-<process id>` in the system's temp folder and
  go when it ends. What a stopped render left goes when a later one starts; a folder still in use stays.

In the studio, "Comment at this moment" names the shot on screen, and the lead changes that shot only.

## The shot list

One shot per script line (`src/explainer/shots.ts` is the schema). Coordinates are 0–1 of the frame.

```json
{"shots": [
  {"id": "1", "line": "The gas is 1,700 degrees.", "image": "images/engine.png",
   "motion": {"zoom": [1, 1.4], "focus": [0.62, 0.48]},
   "reveal": {"image": "images/engine-blueprint.png", "at": 1.5},
   "tags": [{"text": "1,700 °C", "x": 0.7, "y": 0.3, "color": "orange", "point": [0.6, 0.45]}],
   "flows": [{"paths": [[[0.1, 0.5], [0.9, 0.5]]], "color": "orange", "then": {"at": 2, "color": "blue"}}],
   "caption": "Hotter than the metal", "whoosh": true}
]}
```

Joins and finish: a shot can hand over to the next with `"join": "push"` (fly into its `"exit"` point, the next shot
opens as an iris from there), `"whip"` (a fast pan) or `"dissolve"`; the default is a hard cut. Painted and photo
shots carry moving grain and a soft vignette; tune or turn them off with `"finish": {"grain": 0.05, "vignette": 0.3}`
at the top of shots.json (0 turns one off). Rendered scenes bring their own finish.

Labels, captions, Shorts words and the end card can be in Telugu or Hindi: the engine switches to the Noto fonts in
`cli/explainer/fonts/`, and the end card's own words follow the narration's language. It needs FriBiDi
(`brew install fribidi`; ffmpeg from Homebrew brings it). In `overlays.py`, pass the text: `ctx['F'](48, text)`.

Rules the schema keeps: labels at least 60 px tall at 1920 wide (84 is the default; readable on a phone), a shot's
`line` must be words the voice actually says (timing finds them in order).

## Sound

The voice, a music bed under it that ducks while the voice speaks, a whoosh on shots that ask for one, and a
limiter. The bed and whoosh are channel.yaml `sounds` entries `music/bed` (or `focus`) and `whoosh`, files under
`public/`.

## Channel settings (`channel.yaml`)

```yaml
explainer:
  chat: opus          # the lead you talk to; any agent: opus, codex, agy, codex:<model> (Settings › Models). Kept per video once it starts
  research: sonnet    # helpers the lead calls with `vp helper research|story|critic`; codex or agy for ChatGPT / Gemini
  # quick: haiku      # optional: one-off asks (names, drafts, idea talk); default = chat
  story: opus
  critic: sonnet
  images: codex       # codex = ChatGPT image on your plan; agy = Gemini (Nano Banana) on your Google plan
  voice: {id: nPczCjzI2devNBz1zQrb, name: Brian}   # optional: the channel's narrator
```

**Harness.** The harness is always on. The lead hands the AI steps (`HARNESS_STEPS`) to the studio as a run block
(`{"tool": "harness", "only": "story"}`). The studio runs `vp harness-step <step> <slug>`, which runs the harness
(`packages/harness`, part of this repo) on the video's own lead (`harness run <step> <slug> --engine … --picks owner`). The harness writes the options
(`facts.md`, `story-drafts.md`, `shots-drafts.json`, with a recommendation in `notes.md`) and never the picked file. The
lead then shows them as a pick, writes `story.md` or `shots.json` from the owner's pick, and runs the shot check. If a
run fails, the lead says why and offers to run it again. The other steps work the same way: `topic-drafts.md`, `look-drafts.json` (prompts;
the lead paints), `scenes-drafts.md` (a plan before any scene code), `review-drafts.md` (after each final build: `vp qa` and
the contact sheet, at most 3 fixes), `publish-drafts.md` and `shorts-drafts.json`.

**One list of runs.** `vp harness runs` also lists every job the studio starts (voice, images, builds,
scenes, Shorts, audit, uploads: result, time, what a paid provider charged) and every one-off AI call (video names, ideas,
style guides, channel instructions, the helpers: model, tokens, cost). Only the facts of a run are kept, never the prompt or
the answer (`src/studio/run-trace.ts`). Paid and outward jobs still start only on the owner's click. The blind audit runs on
the agent Settings names as the critic.

Every video's lead also gets the harness tools, added to its own (`harness attach` gives the flags:
Claude `--mcp-config`, Codex `-c mcp_servers.vp.*`, Antigravity `.agents/mcp_config.json`, kept out of git with
`.git/info/exclude`). Its vp calls are then traced in `.harness/runs/lead-<slug>/trace.jsonl` (`vp harness runs`), checked
by the harness policy, and it reads and proposes the channel's lessons. If the harness cannot be started, the lead runs
without these tools and its reply notes why. `explainer.harness` holds two settings, `checks` (below) and `store`: `local` (files, the default) or
`dynamo:<table>[@region]`. `lead`, `steps` and `cmd` in an older channel.yaml are ignored.

**Approvals and lessons.** A lead cannot spend, send anything out or change the channel's memory: it files a request
(`request_approval`, `memory_propose`) and stops. The request shows in its video, above the message box, and in channel
settings › Lessons and requests, with Approve and Decline. An approved command runs as a studio job; an approved lesson is
read by every model from then on, until Stop using.

**Titles.** The Topic step writes 6 topics as titles and the Publish step writes 8 titles; a blind contest (`vp contest <slug>
title`) ranks them and the owner sees the best 3. A topic the owner gave is never judged.

**Three levels.** A lesson holds for one video, one channel or every channel. Where two disagree the video's wins, then
the channel's, then the platform's. What the owner says about one video counts for it at once; the other two wait for the
owner, who picks the level on the card. Lessons for every channel live in `~/StudioData/settings/memory`
(`HARNESS_PLATFORM_STORE` names another place). Before each step the models also read `vp taste notes`: the picks where
the owner did not take the recommended option, or typed an answer instead.

**Quality check.** `vp harness bench due --engine claude` makes Story and Shots for 3 fixed topics
(`packages/harness/suites/topics`) with that engine and has the channel's critic score them. A suite is due when the video
skill or the step prompts, the lead's model or the critic changed since its last run (`vp harness bench status`). A mean more
than `dropLimit` below the last accepted run is a drop and never becomes the new baseline by itself. In the studio: Settings ›
Models › Quality check. `explainer.harness.checks: night` starts a due check by itself between 1 and 5 at night.

Google's image quota on a Pro plan is about a dozen images, then a few hours' wait; ChatGPT is the default for that
reason.

## When something changes late
The studio compares every step with what it was made from (`src/explainer/freshness.ts`, one rule per line of
`FRESH_RULES`):

| Mark | Meaning | Example |
|---|---|---|
| Out of date | It no longer matches: do it again | the story after the shots, new words after the voice, a new style after a scene was rendered |
| Look at this | It may still be fine: fix it, or keep it | the facts after the story, the style after the look, a new build after the Shorts were cut |

An approval counts for the build it was given on: after another build the Review step opens again.

## Where to add a rule
| To add | Table | Used by |
|---|---|---|
| a `vp explainer` command | `COMMANDS` in `cli/explainer/index.ts` (one file in `cli/explainer/commands/`) | the command line, `--help` |
| what a late change does | `FRESH_RULES` in `src/explainer/freshness.ts` | the steps on the left, `vp explainer status`, the lead |
| a check on the story | `STORY_CHECKS` in `src/explainer/story-check.ts` | `vp explainer check --story`, the harness's Story step |
| a rule on the story's shape | "## Story rules" in the format's `format.md`, or `STORY_RULES` in `src/explainer/story-judge.ts` for every format without them | `vp explainer check --story --judge` |
| a check on a hook | `HOOK_CHECKS` in `src/explainer/story-check.ts` | `vp contest <slug> hook` |
| a check on the shot list | `SHOT_CHECKS` in `src/explainer/check.ts` | `vp explainer check`, `--drafts`, the build |
| an upload gate | `UPLOAD_GATES` in `src/explainer/gate.ts` | `vp publish`, the studio's upload button |

An upload is blocked only by: no sources, an invalid shot list, no approval of this build, a failed render check (file,
sound, blank picture), or the draft voice. Still pictures, pace and length are shown, never a block. Every final build
ends with the render check.
