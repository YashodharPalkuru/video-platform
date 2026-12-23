# video-platform

How a video gets made, for any channel. Channel-agnostic.

| Core | What it does |
|---|---|
| Engine (`src/engine/`) | storyboard validation, markers (`{#m}`, `"@m"`), quantities (`$q.*`), plan, credit gates + ledger, voice library |
| Schema (`src/schema/`) | storyboard zod schema, `channel.yaml` schema |
| Voice (`cli/voice/`, `cli/align/`) | ElevenLabs, Google, Azure, Sarvam, espeak, draft providers; aligners |
| Sound (`src/audio/mix.ts`, `vp master`) | `sfx` per scene (at a marker), `music` bed ducked under the voice, per-scene on/open/off; sound ids map to files in `channel.yaml sounds`; master to -14 LUFS / -1 dBTP |
| Transitions | `motion.transition` names; the channel passes a `Transition` component to `createVideoRoot` and lists names in `channel.yaml transitions` |
| Render (`@studio/video-platform/render`) | `createVideoRoot(cfg)`: one Remotion composition per language |
| Skills (`skills/`, Claude plugin) | 9 channel-agnostic skills (topics → performance). They read `channel.yaml`, the channel's `playbook/` and `lessons/`. See `skills/README.md` |

Every command: `vp help`. Tools built on the core register themselves (`src/<id>/module.ts`; how to add one: [docs/contributing.md](docs/contributing.md)):

<!-- modules:start -->
<!-- generated from src/<id>/module.ts by `npm run modules` -->
| Module | What it does |
|---|---|
| Studio app (`vp studio`, `vp workspace`, `src/studio/`, `studio-ui/`) | chat-first studio: each video is one Claude Code session that does the work with the vp tools (skill video-explainer) and stops for the owner's pick at taste steps (story, shots, voice, look, review, publish, Shorts); paid voice and uploads run only on the owner's click; Setup (channel instructions, model per role, keys) and Analytics (views and cost per video). Server on macOS or Windows; phones and tablets open it (`--remote` over Tailscale, `--lan` on Wi-Fi) and install it as an app. See [docs/studio.md](docs/studio.md), [docs/devices.md](docs/devices.md) |
| Explainer tools (`src/explainer/`, `vp explainer`, `cli/explainer/build.py`) | the tools under the studio chat for image-led explainers: voice with word timings (ElevenLabs, paid only with --confirm), one image per shot on the owner's ChatGPT plan (Codex), the render engine (zoom, real-to-blueprint reveals, particle flows, labels, captions, ducked music; draft in seconds), a 16-frame contact sheet for self-checks, vertical Shorts with burned-in captions. Shot list format: `src/explainer/shots.ts`. See [docs/explainer.md](docs/explainer.md) |
| Beats (`src/beats`, `vp beats`, `cli/beats.py`) | beat grid of a soundtrack (librosa beats fitted to an even grid: tempo, phase, bar starts), used to snap cuts onto the music. The Python it needs installs itself on first use. See [docs/beats.md](docs/beats.md) |
| Fact check (`src/factcheck/`, `vp check`, `vp facts`) | every number needs a sourced claim in `videos/<slug>/claims.json`; a person sets `verified`; pacing, translations, banned words, Sources card, sign-off gates per stage |
| Visual standard (`src/standard`, `vp render`) | every render is scored by `cli/motion_bench.py` (pace + framing) against the platform default standard ([docs/standard.md](docs/standard.md), v1.1: pace, framing, narration speed) merged with any `channel.yaml standard` overrides (`vp channel` prints the result); a final render that breaks it fails (`--allow-below-standard` overrides); scores go to `out/<slug>/<lang>/render.json` and the channel's review manifest (`paths.review`). `vp bench` compares render settings; `vp variety` checks grounds, layout repetition, section transitions and real-media share on the storyboard before anything renders; `vp library` reports which grounds, layouts and media a video uses out of what is available |
| QA (`src/qa`, `vp qa`) | automatic checks on a render before upload: YouTube spec, freshness vs storyboard, black/blank and frozen frames, silence and missing voice, loudness, captions (stale, speed, sync drift vs the voice), text cut off / clipped / outside the safe area (measured in Chrome), long-form and Shorts. Report `out/<slug>/<lang>/qa.json` (studio QA panel). See [docs/qa.md](docs/qa.md) |
| Shorts (`src/shorts`, `vp shorts`) | picks 3-5 self-contained runs of scenes from a long video (hook first line, full-sentence ending, fits the limit in every language; reasons shown), rebuilds them as 1080x1920 storyboards with burned-in captions, a hook on frame 0 and an optional end card, reuses the long video's voice, writes `videos/<slug>/shorts/shorts.json` for review ([docs/shorts.md](docs/shorts.md)) |
| Assets (`src/assets/`, `vp asset`) | line-art icons and wordless diagrams in the channel style: Claude (skill video-assets) or a person writes SVG; `vp asset check` validates (viewBox, live area, one stroke, no fills but dots, one accent, no text) and `save` normalises to the kit part format, writes `assets/<kind>s/<name>.svg` + metadata (description, licence, hash) and `assets/index.json` for video-core `registerIcons()`; `missing` finds icon names a storyboard uses that nothing provides; `sheet` draws a light/dark contact sheet. No image APIs. See [docs/assets.md](docs/assets.md) |
| Media (`src/media/`, `vp media`) | real photos, footage and GIFs with their licences: `vp media search` asks free and open sources (NASA, The Met, Wikimedia Commons, Library of Congress, Pexels, Pixabay), `get` downloads a hit into `public/<media.dir>/` with a licence record next to it, `add` records a file you licensed yourself (paid stock, own photo, AI image), `check` is the gate (no record or a non-commercial / no-derivatives / unknown licence fails; share-alike, people, logos and realistic AI pause for a person; `clear` records that person), `credits` writes the credit lines for the description and Sources card. The kit draws them with @studio/video-core Photo, Cutout, Broll, Gif. See [docs/media.md](docs/media.md) |
| Batch queue (`src/queue`, `vp queue`, `vp make --all`) | many videos × languages × steps in one run; resumable (status file per job), limits per kind of work, time estimates learned from history, paid jobs held until `--confirm`. See [docs/queue-and-costs.md](docs/queue-and-costs.md) |
| Cost ledger (`src/ledger`, `vp ledger`) | every paid call and render in one ledger; reports in ₹ and USD; money caps (`budget.spend`) on top of credit caps See [docs/queue-and-costs.md](docs/queue-and-costs.md) |
| Where work runs (`src/run`, `cli/run-exec.ts`, `worker/`, `vp where`) | channel.yaml `run:` sends each kind of job to this computer (default), a Google Cloud Run job (`worker/`), or your own command; `vp where` shows the plan See [docs/where-work-runs.md](docs/where-work-runs.md) |
| YouTube (`src/youtube/`, `vp publish`, `vp analytics`, `vp youtube`) | upload a finished video **as private** with thumbnail, captions, playlist (dry run by default; resumable; `youtube.json` record), pull Analytics into `performance/`. After the upload the studio manages it all: details, release schedule, captions, translations, playlists, channel page, comments, reach (cli/studio-youtube.ts, src/youtube/manage.ts). Your own OAuth client, tokens outside the repo. [docs/youtube.md](docs/youtube.md) |
| Styles and formats (`src/styles/`, `templates/styles/<id>/`, `templates/formats/<id>/`, `vp explainer style|format`, `vp styles`, `style.json` + `format.json` in the video) | every video is a STYLE (how it looks, moves and sounds: camera grammar per shot intent, native transitions, motion feel, sound palette, pitfalls, variation space) times a FORMAT (what it does: sections, pace, shot intents, camera budget, reading-time rules); shared shot intents and camera moves let one shot list render in any style; a suggester ranks styles for a topic and proposes guest scenes; an auditor scores each style and lists fixes; skills/video-style makes new ones |
| Shot cards (`src/shots/`, `templates/shots/<id>.json`, `vp shots`, `card` on a shot in shots.json) | a library of shot recipes (choreography, length, beat hits, intents, kit pieces, pitfalls) that every style can draw; the shot list picks one card per shot and `vp explainer check` holds the shot to it. See [docs/shots.md](docs/shots.md) |
| Series (`src/series/`, `vp series`, `series/<id>/` in the channel) | series inside a channel, like a playlist with a story: series/<id>/series.yaml (title, short code, YouTube playlist per language) and bible.md (hero, format, recurring elements, story so far) that every episode's Claude reads first; a video joins with video.json {series, episode}; publish adds each episode to the series playlist |
| Archive (`src/archive/`, `vp archive`, Setup › Storage in the studio) | a finished video's renders (what git ignores, and out/<slug>) move to a drive, each file checked before the original goes; music and voice stay and get a copy there; videos/<slug>/archived.json says where; Bring back copies them home |
| Video ideas (`src/ideas/`, `vp ideas`, `ideas/ideas.json` in the channel, the studio home page) | video ideas for the studio home page: a scout once a day, 8:00 by default (channel.yaml ideas.times) reads the channel, its series and their cadence, past and dropped videos, numbers and the news, and keeps the best ideas in ideas/ideas.json; the owner starts, saves, drops or talks one through |
| The owner's taste (`src/taste/`, `vp taste`, `videos/<slug>/choices.json`) | every pick card is kept with all its options, so what the owner chooses and turns down can be learned from; `vp taste` counts how often the recommended option was taken, against luck |
| New channel (`vp create-channel`, `vp scenes`, `templates/channel`, `templates/scenes`) | asks a few questions (or flags), writes a channel repo pinned to this platform version: channel.yaml, Remotion entry + registry, sample video, playbook/lessons/performance skeletons; `vp scenes setup` makes the channel's scenes project ready (packages, optional 3D, Remotion's browser) |
| Coding agents (`src/agents`, `vp agents`) | studio steps on Claude Code, OpenAI Codex, Antigravity (Gemini) or Gemini CLI: choose per step in channel.yaml `models` (`codex:gpt-6.2-sol`); tokens priced per agent in the ledger; `agents.isolate` loads only the platform See [docs/agents.md](docs/agents.md) |
| Store (`src/store`, `vp pull`, `vp push`, `vp import`, `vp store`) | one place for every channel's work: items (DocStore, DynamoDB-shaped) and content-addressed files (BlobStore, S3-shaped), with local-file adapters under `~/StudioData`, the data model (channels, videos, versioned artifacts, picks, renders, chat, jobs, costs, licences) and the map from channel-repo files to items; `vp pull` / `vp push` sync a channel folder in today's layout, one editor per video (lease) See [docs/store.md](docs/store.md) |
<!-- modules:end -->

## Install the skills (any Claude Code account)

```
/plugin marketplace add yashodharpalkuru/video-platform
/plugin install video-platform@video-platform
```

The repo is private: that account's git must be able to clone it (GitHub login or token). Skills appear as `video-platform:video-*`. Run them inside a channel repo (folder with `channel.yaml` + `playbook/`). Update: `/plugin marketplace update video-platform`. Edit skills only here, by PR; never in claude.ai.

Not here: visual components (design-studio `video-core`, `video-math`) and channel content (one repo per channel).

## A channel repo

Start one with `node cli/vp.mjs create-channel <folder>` from a checkout of this repo, or `npx -p @yashodharpalkuru/video-platform vp create-channel <folder>` (needs `@yashodharpalkuru:registry=https://npm.pkg.github.com` and the token line from Install in `~/.npmrc`). It asks a few questions, or takes flags (`--name --languages en,es --yes`, see `cli/create-channel.ts`).

```
my-channel/
  channel.yaml            # audience, languages (+ baseLanguage, default en), voices, budget, paths
  remotion/index.ts       # createVideoRoot({registry, languages, ...})
  remotion/registry.tsx   # the channel's scene components + zod props
  videos/<slug>/storyboard.json
  lessons/                # what worked, per channel
```

```sh
npm i -D @studio/video-platform@npm:@yashodharpalkuru/video-platform@0.2.1   # devDependency tool (GitHub Packages, see Install)
npx vp channel                       # check channel.yaml
npx vp validate <slug>
npx vp check <slug>                  # numbers need claims; --stage voice before paid voice
npx vp voice <slug>                  # draft voice; --final --confirm spends credits
npx vp stills <slug>
npx vp render <slug>
npx vp master out/<slug>/en/<slug>-en.mp4   # loudness for upload
npx vp publish <slug>                # dry run; --upload sends it as private (docs/youtube.md)
npx vp analytics <slug>              # numbers into videos/<slug>/performance/
npx vp shorts <slug> --stills        # vertical Shorts from the long video (--dry to preview, --render)
npx vp qa <slug>                     # automatic checks before upload (docs/qa.md)
```


Working example: `examples/minimal` (en + es, two components, a tick sfx, a music bed, a wipe transition).

Try the whole loop in five minutes, no keys or paid calls (draft voice is macOS `say`, or `espeak-ng` on Linux):

```sh
npm ci
cd examples/minimal
node ../../cli/vp.mjs voice hello && node ../../cli/vp.mjs render hello --draft && node ../../cli/vp.mjs qa hello --draft
node ../../cli/vp.mjs studio          # http://localhost:4318: review steps and scenes, approve, comment
```

```sh
npm ci
node cli/vp.mjs --channel examples/minimal validate hello
node cli/vp.mjs --channel examples/minimal stills hello   # needs Chrome; set REMOTION_BROWSER if needed
```

## Build and packaging

The package ships compiled JavaScript (`dist/`, plus `.d.ts` for the library entries), never `.ts` at runtime: Node refuses to strip types inside `node_modules`, so consumers need no `tsx` or `NODE_OPTIONS`. `npm run build` compiles `src/` and `cli/` one file to one file (esbuild; `import.meta.url` stays each module's own file). `npm pack`/`npm publish` run it via `prepack`. `npm run check:pack` installs the packed tarball into a scratch `node_modules` and imports every export with plain `node`, then runs the `vp` bin; CI and Release run it. In a source checkout `cli/vp.mjs` runs `cli/vp.ts` directly (`VP_USE_DIST=1` forces `dist/`). The bin still registers tsx, only for the channel's own TypeScript (`registry.tsx`).

## Install (GitHub Packages, private)

Published by Actions → **Release** (main; publish on + `confirm_version`) as `@yashodharpalkuru/video-platform`. The repo name stays `@studio/video-platform` through an npm alias. In the channel repo:

```ini
# .npmrc (commit it; the token stays in your shell profile)
@yashodharpalkuru:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=${GITHUB_PACKAGES_TOKEN}
```
`GITHUB_PACKAGES_TOKEN` = a classic personal access token with `read:packages` (GitHub Packages takes classic tokens only).

## Credits

Paid voice runs need script + draft approval (`vp approve`), `--final --confirm`, and stay under `budget.perRun` / `budget.perMonth` (credits) and, when set, `budget.spend` (money, ₹ or USD) from `channel.yaml`. Every paid call and every render is written to the ledger; `vp ledger` shows the spend. Keys come from `.env` (never committed).

## Status

Published on GitHub Packages (see `package.json` for the version). Channel-agnostic: nothing in `src/`, `cli/`, `skills/` or `docs/` names a channel (`test/skills.test.ts`); each channel supplies `channel.yaml`, its Remotion registry, `playbook/` and `lessons/`. Design record: [docs/architecture.md](docs/architecture.md).

0.2.0: storyboards and channels can be written in any language (`meta.base`, `channel.yaml baseLanguage`, default en); English units default from `audience.country`; voice credit caps `VOICE_MAX_CREDITS_PER_RUN/_PER_MONTH`, `VOICE_AUDITION_MAX_CHARS` (old ElevenLabs names still read); neutral voice panel and audition text (`voices.auditionText`); a voice catalogue (`voices/library.json`). Storyboard `Localized` text is a record that must hold the base language (it was `{en: string}`).

0.2.1: no platform default narrator. `voices/library.json` is a catalogue to audition and pick from (`vp audition --lang <lang>` lists it for languages the channel has no voices for); the channel sets its narrator in `channel.yaml voices.default` or its own library. `vp voice --final` stops with a hint when a language has no pick. `VOICE_LIBRARY_DEFAULT` is gone.
