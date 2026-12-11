# video-platform

How a video gets made, for any channel. Channel-agnostic.

| Part | What it does |
|---|---|
| `vp` CLI (`cli/`) | validate, voice, stills, render, make, approve, audition, panel, schema, channel |
| Engine (`src/engine/`) | storyboard validation, markers (`{#m}`, `"@m"`), quantities (`$q.*`), plan, credit gates + ledger, voice library |
| Schema (`src/schema/`) | storyboard zod schema, `channel.yaml` schema |
| Voice (`cli/voice/`, `cli/align/`) | ElevenLabs, Google, Azure, Sarvam, espeak, draft providers; aligners |
| Fact check (`src/factcheck/`, `vp check`, `vp facts`) | every number needs a sourced claim in `videos/<slug>/claims.json`; a person sets `verified`; pacing, translations, banned words, Sources card, sign-off gates per stage |
| Render (`@studio/video-platform/render`) | `createVideoRoot(cfg)`: one Remotion composition per language |

Not here: visual components (design-studio `video-core`, `video-math`) and channel content (one repo per channel).

## A channel repo

```
my-channel/
  channel.yaml            # audience, languages, voices, budget, paths
  remotion/index.ts       # createVideoRoot({registry, languages, ...})
  remotion/registry.tsx   # the channel's scene components + zod props
  videos/<slug>/storyboard.json
  lessons/                # what worked, per channel
```

```sh
npm i -D @studio/video-platform      # devDependency tool
npx vp channel                       # check channel.yaml
npx vp validate <slug>
npx vp check <slug>                  # numbers need claims; --stage voice before paid voice
npx vp voice <slug>                  # draft voice; --final --confirm spends credits
npx vp stills <slug>
npx vp render <slug>
```

Working example: `examples/minimal` (en + es, two components).

```sh
npm ci
node cli/vp.mjs --channel examples/minimal validate hello
node cli/vp.mjs --channel examples/minimal stills hello   # needs Chrome; set REMOTION_BROWSER if needed
```

## Credits

Paid voice runs need script + draft approval (`vp approve`), `--final --confirm`, and stay under `budget.perRun` / `budget.perMonth` from `channel.yaml`. Every paid call is written to the ledger. Keys come from `.env` (never committed).

## Status

0.1.0, not published. Ported from bit-explorer-studio `pipeline/`. Next: sound/music, transitions, channel-agnostic skills.
