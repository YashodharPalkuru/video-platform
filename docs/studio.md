# vp studio: make a video by chatting with Claude

A local web app where each video is one conversation. You say what the video should explain; Claude does the
research and the busy work with the `vp` tools, and stops whenever a choice needs your eye: it offers three options
as cards and recommends one. Spending money and uploading happen only on your click.

```
vp workspace init ~/Projects     # finds video-platform and channel repos side by side → workspace.yaml + CLAUDE.md
vp studio --workspace ~/Projects # http://localhost:4318
```

Inside a channel repo, `npx vp studio` works without a workspace (one channel, this package as the platform).
In an empty folder, `vp studio` opens on a **New channel** page; the first channel is created there and
`workspace.yaml` is written with it.

## The screens

- **Videos** (home): every video of the channel, in groups: Your turn, In progress, Finished, Dropped. With many videos,
  a search box and a series filter.
- **Ideas**: what the daily scout proposes. Start a video from one, talk it through, save it or drop it.
- **New video**: say what it should explain (type or talk, attach files), check the name, start. Nothing about the look is asked here.
- **A video**: the step rail on the left, the chat in the middle, **Running for you** on the right.
  - **Set-up**, on top of the rail: what this video is made with (template, format, styles, host, voice, music) and who
    decided each part: its template, the channel (Settings › Video defaults), the platform, or you. A change stays in
    this video. The studio also reads the topic, and the story once it is written, and suggests the template, format,
    style and host that fit it, each with a reason (`vp explainer fit <slug>`, `fit.json`). It never changes one by itself.
    Once the topic is known the **library** opens on those suggestions, once per video: templates, styles and formats, each
    playing a short preview. Select, then **Use for this video**; or save what you selected as a template there. The lead
    does not wait for it. A new folder in `templates/` shows up there by itself (`src/library/shelf.ts`).
  - The rail is read from the files (a step is done when its file exists), so it is true after a restart and for a
    video Claude made outside the app. "You pick" steps stop for you; "Auto" steps Claude does alone. A red dot marks
    the step waiting for you; clicking a step scrolls to its cards.
  - Claude's answers are plain text plus blocks the app draws: **pick cards** (one per option, the recommended one
    has the red button), **pictures, videos and voice samples**, and the **publish card**.
  - Running for you: what Claude is doing now, the tools the studio runs for you (full voice, builds, uploads) with
    their last log lines and a Stop button, the video with **Comment at this moment** (your next message starts
    with that time, e.g. `[at 0:42] slower here`), the contact sheet, and Draft / Build / Cut Shorts buttons.
  - While something runs, the chat says what Claude does now, for how long and what waits behind it. Jobs show above
    the message box with how far they are and Stop. A message sent meanwhile says if Claude has read it. An answer
    ends with how long it took and Copy; a stopped one has **Go on**.
- **Library**: templates, formats, styles, hosts and voices.
- **YouTube**: what to do now, the numbers, schedule, uploads, playlists and comments.
- **Settings**: first the channel's (profile, video defaults, instructions, models, spending limits, lessons and
  requests), then the whole studio's (accounts and keys, this computer, phones and talking).

Light and dark (Monodot, one red signal) with the sun button; the layout folds for tablets (900 px) and phones (600 px).

## How it works

```
studio-ui (React)  ──HTTP──>  cli/studio/    ──spawn──>  claude -p --resume <video's session>   (cwd = channel repo)
                                   │                          └─ runs: node vp.mjs --channel . explainer <cmd> <slug>
                                   ├─ cli/studio-chat.ts   the conversation: out/studio/chat/<slug>.json
                                   └─ cli/studio-tools.ts  jobs on your click: out/studio/jobs/<slug>.<id>.json + .log
```

- **One Claude Code session per video**, resumed by the id stored in the chat file. The first message carries the
  rules (follow `skills/video-explainer/SKILL.md`, the channel's `CLAUDE.md`, `playbook/`, `lessons/`); later ones
  carry only your words, the time and the video's files. The files are the memory: a new session continues from the
  first step whose file is missing.
- **Picks**: the server records your pick in `videos/<slug>/picks.json` (Claude never edits it) and sends
  "Picked: <title> (<step>)." as your next message.
- **Paid and outward steps are yours.** A voice option carries the ElevenLabs voice id: picking it makes the studio
  run `vp explainer voice <slug> --voice <id> --confirm` itself (you confirm the spend first). The publish card's
  Upload runs `vp publish <slug> --upload` (private, or scheduled with `--schedule --confirm-schedule`). Shorts
  upload the same way. When a job ends, Claude is told and carries on.
- Claude's format (in `src/studio/director.ts`, tested): fenced `pick`, `show` and `publish` blocks with JSON
  inside, paths relative to the video folder. A malformed block is shown as text, so nothing is lost.

### Where to add something

`cli/studio.ts` only hands over to `cli/studio/`. There, `server.ts` starts the studio, each other file is one area
(chat, jobs, rail, board, storage, ...), and `routes/` holds what the server answers.

| To add | Put it in | It is then |
|---|---|---|
| an answer for a channel or a video | the list in the fitting `cli/studio/routes/*.ts` | found by its path; two handlers for one path stop the start |
| a new group of answers | a file in `cli/studio/routes/`, named in `routes/index.ts` | the same |
| a button that runs a job | `runsOf` in `cli/studio/jobs.ts` | a job with a log, Stop and Retry |
| something on a timer | `cli/studio/timers.ts` | run while the studio is on |
| a panel on a video or channel page | `studio` in the module's `module.ts` | shown without touching the server |

## Starting and stopping the studio

The power button in the studio's header shows how long the studio has run and has **Restart studio** and **Stop studio**. If Claude is answering or a job is running, it asks first, because a restart stops that work.

A stopped page cannot start its own server, so install the studio once as this computer's background service:

```
vp studio service install --workspace <dir> --port 4330 [--lan]
```

The service (macOS: a launchd agent; Linux: a systemd user unit) runs a small **launcher** at login that holds the studio's address (here 4330) and runs the studio behind it on a private port (4330 + 10000), passing every request through. While the studio runs, the address is the studio; while it is stopped, the same address shows **Start studio** on this computer (phones see that it is stopped: Stop is on the studio computer only). The studio page's own banner has Start studio too, on this computer. A studio that crashes is started again; Stop leaves it stopped. Also `vp studio service status | start | stop | restart | uninstall`, and a "Video Studio" launcher on the Desktop.

**Heavy jobs take turns.** Builds, scene renders, previews and Shorts run at most two at a time over all videos; the rest wait as Queued (`VP_STUDIO_HEAVY_JOBS` changes the number).

**Screen test.** `npm run test:ui` opens the studio in a browser on a made-up channel; GitHub runs it on every pull request.

**Does everything still work?** `vp studio test --channel <channel folder>` makes one short video per agent (Claude, Codex, Antigravity) through a second studio on a copy of that channel, with a stand-in owner that picks the recommended free option and stops at the publish card and one cut Short. The copy has no videos, no `.env`, no paid keys and no YouTube sign-in, so nothing is charged or published, and the running studio is not touched; it does use your Claude, ChatGPT and Google plans. A pass means: the final video exists with sound and a sensible length, every step the video went through (facts, story, shots, look, scenes, review, publish text, Shorts picks) ran through the harness, `vp explainer check` is clean, and nothing was charged. `vp qa` findings are listed as notes. Results, videos and chats stay in `~/StudioTests/<time>/`. Options: `--engines claude,codex:<model>`, `--topic`, `--minutes` (per video, default 60), `--keep` (keep the copy).

**Deploying a new version** (people, threads and loops alike): `vp studio deploy` in the platform copy, never `git merge` + `launchctl kickstart`. A restart stops every job the studio runs and every answer Claude is writing, so `deploy` fetches, waits until the studio is idle (at most `--wait` minutes, 10 by default; `--wait 0` does not wait), fast-forwards, runs `npm install` when the lockfile moved, then restarts the service. A job still running when the wait runs out is not lost: when the studio starts, every job the last one left running is marked stopped, and the free steps that only make files (`explainer build`, `scenes`, `previews`) start again on their own; a scene render keeps the scenes the first run finished (`vp explainer scenes --since <time>`) and redoes only the one it was in the middle of. Paid or outward steps (voice, music, painting, audits, uploads) are never run again by themselves: the video's chat says the restart stopped them, with Retry. A step is resumed at most 3 times in a row, and one left running more than 12 hours ago is only marked stopped.

### A new computer

One command in Terminal sets up a Mac or Linux computer:

```
curl -fsSL https://yashodharpalkuru.github.io/studio-setup/install.sh | bash
```

It installs Homebrew (macOS; it asks for your password), Node.js 22, git and the GitHub CLI, signs you in to GitHub, puts the platform in `~/video-platform`, installs its packages and the background service, and opens http://localhost:4330. It offers Tailscale too, so phones and laptops reach the studio from anywhere (only your signed-in devices): then the service runs with `--remote` and publishes the address with `tailscale serve`. That page (also **Workspaces and setup** in the studio's power menu, on this computer) does the rest:

1. **Workspace**: add a folder (made if it is not there) or open one you used before. The list is kept in `~/.config/video-platform/studio.json`. Opening another while the studio runs restarts it there, unless Claude or a job is working.
2. **Channels**: clone a channel repo from your GitHub (`gh auth login` once), which also runs its npm install and lists it in `workspace.yaml`.
3. **Programs**: what the studio needs, with Install for ffmpeg, Python and Claude Code.

Then Start studio, and in the studio's Settings: sign in to Claude, add the ElevenLabs key, connect YouTube.

## Claude and billing

The studio runs Claude Code headless (`claude -p`) on your machine, signed in with your Claude plan. `--bare` is
never used (it needs an API key), and `ANTHROPIC_API_KEY` / `ANTHROPIC_AUTH_TOKEN` are removed from the child's
environment, because in `-p` mode a key in the environment wins over the login. Answers count against your plan's
usage limits; the ledger keeps their API-price value, shown in Analytics as "on your Claude plan", never as a bill.
To bill an API key instead, start the studio with `STUDIO_CLAUDE_API_KEY=1`.

The chat's model is channel.yaml `explainer.chat` (default `opus`, Settings › Models); `STUDIO_CLAUDE_MODEL` forces one.
Helpers Claude starts for research, story and critique use `explainer.research`, `.story`, `.critic` (a Claude model,
or `codex` / `agy` to run that helper on ChatGPT or Gemini). Images use `explainer.images` (`codex` on your ChatGPT
plan, or `agy`). The studio finds `claude` on PATH, then `~/.local/bin/claude` (the native installer), or
`STUDIO_CLAUDE_BIN`.

Claude may read and write inside the channel and the platform, run `vp`, `python3`, `node`, `ffmpeg`, read-only git,
search the web and start helpers. It may not commit, push, run anything with `--confirm` or `--final`, or `curl`.

## Phones and tablets

`vp studio --remote` (Tailscale, https, your tailnet login) or `--lan` (same Wi-Fi, paired once by QR code). Settings ›
Phones and tablets shows the address and code. See [devices.md](devices.md).

## Choosing the voice

At the voice step Claude reads the script, searches the ElevenLabs voice library for narrators that fit (tone,
pace, accent for your audience) next to your channel's voices and the platform catalogue, and offers five with their
own samples, best fit first. Searching and the samples cost nothing; samples are kept on this computer
(`~/.cache/video-platform/voice-previews`) and reused. Ask in the chat for others ("deeper", "an Indian accent") and
Claude offers five more. Only the full voice, made when you pick, uses credits. From a terminal: `vp voices list`,
`vp voices find "<what the script needs>"`, `vp voices preview <id>`.

## A new channel, and learning from example videos

**New channel** starts as a conversation: say (tap the mic) or type what the channel is about, who it is for and what you
want it to do for them. Claude drafts the name, handle, audience and first instructions in about 10 seconds; you change
anything, optionally add links to example videos, and make the channel. Your words are kept as `brief.md`.

**Settings › Instructions › Learn from example videos:** paste a link to a video whose style you like, or upload a video file from this computer or your phone. For a link the studio downloads it (`yt-dlp`, 720p at
most), makes contact sheets, takes the transcript from its captions or Whisper, and Claude writes
`style/<id>/style.md`: structure and hook, script and voice, look, sound, what to borrow and what never to copy. The
downloaded video is deleted afterwards. **Read my YouTube channel** (once YouTube is connected) saves your channel's
description and recent titles as `style/youtube-channel.md`. Every video reads the style guides (a "Style references"
line in CLAUDE.md), and **Rewrite with Claude** folds the brief, the guides and the YouTube notes into the instructions
for you to read and save. The same from a terminal: `vp style add <link|file>`, `vp style measure <file>` (the deep measures alone), `vp style youtube`, `vp style list`.

## Files in the chat

Attach with the clip button, drag files in, or paste them. Up to 10 on a message, 4 GB each.

| Kind | Types | What Claude does with it |
|---|---|---|
| Video | mp4, mov, m4v, webm, mkv | looks at frames; a person reading the script becomes the host, a person singing a singing lesson (when the platform has it) |
| Sound | mp3, wav, m4a, aac, ogg, opus, flac | writes down the words, or uses it the way you ask |
| Picture | png, jpg, webp, gif | looks at it |
| Document | pdf, docx, txt, md, csv, tsv, srt, json | reads it |

A file uploads as soon as it is picked and waits in `out/studio/uploads/` until the message goes. Then it moves to
`videos/<slug>/uploads/`. It stays on the studio computer: git ignores the folder and the store and its backup skip it, so
**keep your own copy**. A file never sent is removed after two days. Closing the browser stops an upload that is not done.
The code is `src/studio/uploads.ts` (server) and `studio-ui/src/parts/uploads.tsx`.

A long paste becomes a text file. What you typed and did not send is kept in this browser.

## Talking instead of typing

The message box works like ChatGPT's. When it is empty, its one main button is the mic. Tap it and talk: a timer and
a wave that follows your voice show it is recording, and the only buttons are **Cancel** (or Esc), **Done** and
**Send**. Send stops the mic, turns the recording into text and sends it in one tap. Done puts the words in the box to
edit first.

The speech-to-text is our own, not the browser's: the browser only records the mic, and the studio computer turns the
recording into text with OpenAI's Whisper model (large-v3-turbo) running in whisper.cpp. Your voice stays on that
computer unless you choose an online one below. One-time setup on the studio computer (Settings › This computer lists it as "Dictation"):

```
brew install whisper-cpp      # Windows: whisper.cpp release zip, whisper-cli.exe on PATH
vp dictation setup            # downloads the models, about 610 MB (a big one for the final text, a small fast one for the live words)
vp dictation test clip.m4a    # optional: transcribe a file the way the studio does
```

Recording needs a secure page (https, or the studio computer itself). Over the plain-http Wi-Fi link the mic explains
how to use the phone keyboard's mic instead; through Tailscale (`--remote`, https) it works. The language (English,
Hindi, Telugu, or detect) is set in Settings › Phones and talking.

The same page chooses what writes the text, for the whole studio:

| Choice | Price | Needs |
|---|---|---|
| Whisper turbo (default), large, small | free, on the studio computer | a download, one button |
| ElevenLabs Scribe | $0.20 an hour | the channel's ElevenLabs key |
| OpenAI Transcribe | $0.0045 a minute | ChatGPT set to an API key |

An online one gets the finished recording once; the words shown while you talk still come from this computer. It counts
in the ledger (`dictation`) and stops at the channel's spending limit. When it fails, Whisper here writes the text and
the studio says so. To add another: an entry in `ENGINES` in `src/studio/dictation-engines.ts`.

## Module panels

Platform modules show up in the studio through their panels (`src/*/panel.ts`, registered in the module's `studio`
field; a workspace adds its own with `workspace.yaml` `extensions:`; contract in `src/studio/extension.ts`).

- **Per video:** "More for this video" in the right-hand lane opens YouTube, QA and Costs as a sheet.
- **Per channel:** the Channel tools tabs on Analytics (YouTube, Costs).

A panel button runs only the `vp` command its own panel declares; the request names the button, never the command.
When a panel job ends, Claude gets a note in the chat, not a turn, so a dry run or a check spends no plan quota.

The step-by-step review app the chat replaced (scene approvals, comments, Autopilot) is gone.
