> Copied from the Claude Doc "Generic video platform: repo and package structure" (https://claude.ai/artifact/GzRU1jffVo2mjJ2rbEjkg7) on 11 Dec 2026. This is the design record. The repo is the source of truth now; where they differ, the code wins.
>
> **Outcome (11 Dec 2026):** all 5 phases done. 3 repos: design-studio (`video-core`, `video-math`, `video-geo`; maps stayed inside core), video-platform (this repo), and one repo for the first channel. The pipeline storyboard engine became the standard. Published to GitHub Packages: video-core/math/geo 0.1.0, video-platform 0.1.1. The "target layout" diagram was an embedded widget and is not in this copy.

> **Today (23 Dec 2026):** this page is the plan the repos were split by, kept as history. Videos are now made by the explainer pipeline: 15 steps from topic to Shorts, driven in the studio's chat through the agent harness. See [explainer.md](explainer.md), [studio.md](studio.md) and [the harness](../packages/harness/README.md). The storyboard pipeline described below still runs older videos.

# Generic video platform: repo and package structure

Dec 11, 2026 · owner

## Recommendation

Use three kinds of repo: one for the building blocks (design system and video kit, as separate packages), one for the generic pipeline and Claude skills, and one per YouTube channel. Each channel is one Remotion project; each video is a folder of data inside it, not its own project.

| Question | Answer | Confidence |
| --- | --- | --- |
| 1. Can the design system and video assets be one project? | One repo, yes. One package, no. Keep `design-studio` as a monorepo with separately versioned packages: design system, `video-core`, and heavy optional add-ons (`video-math`, `video-maps`). | High (85%) |
| 2. Should each video be its own Remotion project? | No. One Remotion project per channel, with `videos/<slug>/` holding the storyboard JSON, claims and any custom scene. Per-video projects '\[' multiply dependency upgrades and let Remotion versions drift. | Medium-high (75%) |
| 3. Separate generic pipeline and skills project? | Yes. New `video-platform` repo: pipeline CLI, voice providers, fact-check, and de-branded skills. Everything channel-specific comes from a `channel.yaml` profile in the channel repo. | High (85%) |

Main disadvantages: three repos mean a change that crosses kit, pipeline and channel needs up to three sequenced PRs. Building the generic layer before a second channel exists risks guessing wrong abstractions; the plan limits this with a dummy second channel as the acceptance test.

Not checked: `~/Desktop/claudeSpace/Faceless-videos` (not approved in this thread). It may change the plan if it holds a second channel or pipeline.

## Decisions and changes since the first draft

| Date (IST) | Decision | Effect on this plan |
| --- | --- | --- |
| 11 Dec, 10:43 PM | Pipeline engine (the first channel repo) is the storyboard standard | The engine moves to `video-platform`, not `video-core`. The kit ships components only. Sound, music, transitions, script sections and fact-check get ported to the pipeline engine. |
| 11 Dec, 10:20 PM | Measured add-on weight | Maps data is 132 KB, so maps stay inside `video-core` and there is no `video-maps` package. Maths stays separate as `video-math` (MathJax and mathjs add \~84 MB). |
| 11 Dec, 10:16 PM | 3-repo structure approved | Phase 1 shipped as [PR 35](https://github.com/YashodharPalkuru/design-studio/pull/35) (replaces PR 33): CI green, visual diff 0 changes. |

Sections below keep the first draft's wording; where they differ, this table wins.

## Today's state

By line count, about 75 to 80% of `packages/video/src/bit` is already generic in behaviour but channel-named; the rest is channel content that sits in the design-system repo. Checked on the Mac checkouts, 11 Dec 2026.

| Part | Where now | Size | Generic? | Target |
| --- | --- | --- | --- | --- |
| Theme, provider, fonts, components, motion, captions | design-studio `src/bit/` | \~1,700 lines | Yes, but named `BitProvider`, `loadBitFonts`; `Lang` fixed to three languages | `video-core` |
| Data-viz, diagrams, icons (209), templates, thumbnails | design-studio `src/bit/` | \~1,800 lines | Yes | `video-core` |
| Storyboard schema + `StoryVideo` runtime | design-studio `src/bit/storyboard` | \~600 lines | Yes | `video-core` (owns the schema) |
| Maths (MathJax) | design-studio `src/bit/math` | \~950 lines | Yes, heavy deps | `video-math` |
| Maps (Natural Earth) | design-studio `src/bit/maps` | \~270 lines + data | Yes, heavy data | `video-maps` |
| Audio DSP, ducking, loudnorm | design-studio `src/bit/audio` | \~500 lines | Engine yes; sound pack no | engine `video-core`, sound pack channel |
| Fact-check engine, the kit's check command | design-studio `src/bit/factcheck` | \~430 lines | Yes, but it is pipeline, not visuals | `video-platform` (Sources card stays in kit) |
| Avatar rig, profile art, channel branding | design-studio `src/bit/avatar`, `branding` | \~550 lines | No | first channel |
| Topic scenes of the first video | design-studio PR 34 + the first channel repo `src/kit` | \~1,400 lines | Topic-specific | first channel |
| Stories, translated copy, script templates | design-studio `src/bit/stories`, `templates/words.ts`, `script/` | data | No | channel `videos/` and skills |
| Pipeline: validate, voice, stills, render, gates, ledger | the first channel repo `pipeline/` | engine + 20 scripts | Mostly yes; reads one storyboard dir | `video-platform` |
| ElevenLabs voice library (14 voices) | the first channel repo `docs/voice` | data | Provider code yes, voice picks no | provider in platform, picks in `channel.yaml` |
| 8 skills (topic-picker to performance) | the first channel repo `skills/` + claude.ai | 33 channel-name mentions | Method yes; names, audience, paths, lessons no | `video-platform/skills` + channel profile |

Coupling today: the pipeline links the kit with `file:../../design-studio/packages/video` plus a webpack override. Skills point at `/mnt/project-files/...`. The performance skill writes lessons into the skills themselves, which would leak one channel's lessons into every channel.

## Target layout

&#91;embedded content: target layout · 3 kinds of repo\]

Arrows point from a channel to what it depends on. `video-core` (highlighted) is the growing asset library; `video-platform` also uses its storyboard schema.

## Design system and video kit: one repo, separate packages

Keep both in `design-studio`, published as separate packages with their own versions. They share tokens, fonts, brand sync and release tooling, so one repo saves cross-repo PRs; separate packages stop a web app from pulling Remotion and MathJax.

| Option | Install weight for a web app | Release coupling | Cross-cutting change (e.g. new brand colour) | Verdict |
| --- | --- | --- | --- | --- |
| One package for everything | Pulls Remotion, MathJax, map data | Any video fix bumps the design system | 1 PR | No |
| **One repo, separate packages** | Only what it imports | Independent versions | 1 PR, several package bumps | **Recommended** |
| Separate repos | Only what it imports | Independent | 2 PRs + publish before testing | No: costs more, gains nothing for a solo owner |

Packages:

| Package | Contents | Depends on |
| --- | --- | --- |
| `monodot` tokens, `react`, `react-native` (existing) | Design system | none |
| `video-core` | Theme from any brand's tokens, provider, fonts, components, motion, captions, data-viz, diagrams, icons, scene templates, thumbnails, storyboard schema + runtime, audio mixing | peer `remotion` 4.0.549, React |
| `video-math` | Equations, graphs, morph, vectors | `video-core`, MathJax |
| `video-maps` | Map components + Natural Earth data | `video-core` |

The "artifactory" you described is `video-core` plus the add-ons: new reusable components land there and ship as a minor version. Rule for what goes in: a piece enters the kit on its second use across videos or channels; until then it lives in the channel repo.

Naming: drop `monodot` from the video package names, because the kit must render any brand (Monodot, Inkfold, Lapisleaf, or a new channel brand). Channel-named exports (`Bit*`) become generic (`VideoProvider`, `loadFonts`) with the old names kept as aliases for one minor version.

Disadvantages: CI for the repo gets longer (fix with path filters); the release script must bump four or more packages independently (the existing changeset tooling already handles a package list).

## Videos: one Remotion project per channel

Your understanding is close: each video is a Remotion composition that depends on the kit. The cheaper shape is one Remotion project per channel that registers every video from `videos/<slug>/storyboard.json`. Most videos are data (storyboard, claims, voice manifest); a few need a custom scene file, which sits in the same folder.

| Factor | A. One project per channel, `videos/<slug>/` | B. One Remotion project per video | C. Per-video packages in one npm workspace |
| --- | --- | --- | --- |
| Dependency upgrades | 1 per channel | 1 per video (50 videos = 50 upgrades) | 1 lockfile, but N `package.json` files |
| Remotion version drift | None | Likely; Remotion wants all `@remotion/*` on one exact version | None |
| Disk | 1 `node_modules` | 1 per video (several hundred MB each, estimate) | 1 hoisted |
| New video setup | Add a folder | Scaffold + install | Scaffold a package |
| Re-render an old video exactly | Git tag at publish (`video/<slug>@published`) | Frozen by default | Git tag |
| Custom code per video | `videos/<slug>/scenes.tsx` | Yes | Yes |
| Studio list | Grows; grouped by `<Folder>` per video | Small | Grows |

Recommendation: A. It is how the the first channel repo pipeline already works (`storyboards/*.json` into one Remotion root). B's only real gain, a frozen old video, is covered by tagging the commit at publish.

Disadvantage: a breaking kit upgrade can change how old videos render. Mitigation: pin exact kit versions; re-render old videos only from their publish tag. If a channel grows past \~100 videos and Studio gets slow, switch to C; the folder layout stays the same.

## Pipeline and skills: a generic platform with channel profiles

The new `video-platform` repo holds how a video is made; the channel repo holds who it is for. Skills and pipeline read everything channel-specific from `channel.yaml`, so a new channel is a new profile, not new code.

`video-platform` contents:

| Part | From | Change |
| --- | --- | --- |
| `vp` CLI: validate, voice, stills, render, make, approve, panel | the first channel repo `pipeline/` | Takes `--channel <dir>`; reads storyboards from `videos/` |
| Credit gates + ledger | the first channel repo `src/engine/gates.ts`, `ledger.ts` | Caps come from the profile |
| Voice providers (ElevenLabs, Google, Azure, Sarvam, espeak) | the first channel repo `scripts/voice` | Voice IDs come from the profile |
| Fact-check engine + `check` command | design-studio `src/bit/factcheck` | Moves out of the kit |
| Skills: topic-picker, research, script, visuals, localize, thumbnail, publish, performance | the first channel repo `skills/` | De-branded; first step of each skill loads the profile |
| `create-channel` scaffold | new | Writes a channel repo from a template |
| `channel.schema.json` | new | Validates every profile |

What `channel.yaml` holds:

| Section | Example (first channel) |
| --- | --- |
| Identity | name, handle `@example`, faceless |
| Audience | US, general, "engineering and how things work" |
| Languages + voices | narrator per language (provider voice IDs); default model per language |
| Brand | design-studio brand `monodot`, video overrides, avatar on, sound pack path |
| Content rules | 5 to 8 min, tone, banned phrases, reference channels |
| Fact-check policy | stages draft / voice / upload, required sign-offs |
| Thumbnails | allowed layouts, title length |
| Publish | disclosure text, description template |
| Budget | 8k chars/run, 25k/month |
| Paths | `videos/`, `lessons/`, `research/` |

Two behaviour changes in the skills:

1. The performance skill writes lessons to the channel's `lessons/`, and the other skills read them from there. Skills stay generic; each channel learns on its own.
2. Paths come from the profile instead of `/mnt/project-files/...`, so skills run the same in a Claude project, Claude Code on the Mac, or a cloud session.

Distribution: ship the skills as one Claude Code plugin from this repo, and upload the same folders to claude.ai. The old channel-named skills stay until the generic ones pass a real video, then get removed. (Plugin packaging of skills: confidence 75%; I will verify the current format before building.)

Disadvantage: a generic skill prompt is harder to tune than a channel-specific one. Mitigation: the profile can carry per-channel prompt notes that the skill appends.

## Migration and open PRs

Five phases, each one PR or a few, each merged only on your card. Nothing is published to GitHub Packages until phase 4 passes. Agent time is my estimate (±50%).

1. **Genericise the kit** in design-studio (\~1 day). Rename channel-named exports (`Bit*`) with aliases; theme reads any brand's tokens; `Lang` becomes any language with a script-to-font map; split `video-math` and `video-maps`; move avatar, branding, stories, translated copy, script templates and fact-check out. Visual-diff the existing demos: no pixel change expected.
2. **Create `video-platform`** (\~1 day). New private repo (needs your yes). Move pipeline engine, voice providers, gates, ledger, fact-check; add `channel.schema.json` and `--channel`; de-brand the 8 skills.
3. **Turn the first channel repo into the channel repo** (\~0.5 day). Add `channel.yaml`; move avatar, branding, topic scenes, sound pack, lessons; `content/<first-video>` and `storyboards/` become `videos/<slug>/`; depend on `video-core`, `video-math`, `video-platform`.
4. **Prove it is generic** (\~0.5 day). Scaffold a dummy second channel with `create-channel`: different brand (Inkfold), English only, no avatar, different voice. Render a 30 s demo and run every skill on one topic. Fix what breaks. Then publish `video-core` 0.1.0.
5. **Switch over** (\~0.5 day). Install the skill plugin, update claude.ai skills, render one first-channel video end to end, remove old channel-named skills.

Effect on open work:

| PR / branch | Today | Proposed |
| --- | --- | --- |
| design-studio PR 33: publish kit as `monodot-video` 0.1.0 | Green, unmerged, unpublished | Hold. Rework in phase 1 as `video-core` (+ math, maps). Unpublished, so the rename costs nothing now. |
| design-studio PR 34: topic scenes + exports map (your local checkout is on its branch) | Open | Close or hold. Topic scenes go to the channel repo in phase 3; keep the exports-map idea for phase 1. |
| the first channel repo PR 1 (draft): consume the kit | Draft | Keep draft; rebase on phase 1 names in phase 3. |
| channel repo local branch `voice-library-elevenlabs` (commit 0a341b3, not pushed) | Local only | Push before phase 2 so the voice fix moves with the provider code. |

Freeze during migration: no new channel-specific code in design-studio; new channel work goes into the first channel repo.

## Cost, risks and open questions

Cash cost is about ₹0: private repos and GitHub Packages are already in use, and Remotion stays free for a solo creator (company of 3 or fewer). The real cost is about 3.5 days of agent time and your review of 5 to 8 PRs.

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| Wrong abstractions, built before a second channel exists | Medium | Rework later | Rule of two; dummy channel in phase 4 is the acceptance test |
| Version skew across 3 repos | Medium | Broken renders | Exact pins; one storyboard `schemaVersion`; channel lockfile; upgrade one channel at a time |
| Cross-repo change needs 3 PRs | High | Slower | Local `file:` links while developing, published versions for release |
| GitHub Packages auth on each machine | Medium | Install fails | One `.npmrc` token setup, documented in `create-channel` |
| Old videos render differently after kit upgrade | Low | Re-upload mismatch | Render old videos only from their publish tag |
| Skills in claude.ai drift from repo | Medium | Inconsistent output | Repo is the source; plugin install; a version line in each SKILL.md |
| Channel-private transcripts copied into the shared platform repo | Low | Licence / privacy | Transcripts stay in channel repo `research/`; platform repo holds none |

Open questions for you:

- [ ] Approve the 3-repo shape (kit monorepo, `video-platform`, one repo per channel)?
- [ ] Package scope and names: `@<owner>/video-core`, `video-math`, `video-maps`, `video-platform`?
- [ ] Approve folder access to `~/Desktop/claudeSpace/Faceless-videos` so I can check it before phase 2?
- [ ] Is a second channel planned? Its niche, language and brand would make the phase 4 test real instead of a dummy.
