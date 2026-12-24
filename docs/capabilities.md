# Capabilities: what the pipeline can use, and where

Studio agents learn tools from `skills/<skill>/SKILL.md` and the channel's `channel.yaml`, `CLAUDE.md`, `playbook/` and
`lessons/` (src/agents). So a tool the skills do not name is a tool no agent uses. This page is the map. (The storyboard pipeline's commands were removed on 23 Dec 2026; its last commit is b692192.)

How to read a row: the first command or file in the second column is the row's key; every skill in the third column must
name that key (test/skills.test.ts checks it, and that every `vp` command is in a skill or in Internal below).
`npx tsx scripts/check-awareness.ts [--workspace <dir>]` prints the whole matrix, with each channel's playbook.

Adding a tool: add its row here and a line in the skill step that uses it. Channel rules narrow a tool, never widen it.

| Capability | Command or file | Skill step that uses it | Channel rule that may narrow it |
|---|---|---|---|
| Pick a style and format for a video | `vp explainer style <slug> --use` · `vp explainer format` · templates/styles, templates/formats | video-explainer 1 (Topic) | playbook/visuals.md `## Style` (the base style) |
| Suggest the template, format, style and host that fit a story | `vp explainer fit <slug>` · fit.json | video-explainer (Steps) | none: it only suggests, the owner takes it |
| Decide everything at the start (template, channel, platform) | `vp explainer template <slug>` · templates/videos | video-explainer (Steps) | template.md in the video, `by` in picks.json |
| Style suggester for a video | `vp explainer style <slug> --suggest` | video-explainer 1 | playbook/visuals.md `## Style` |
| Style suggester for a topic, style gallery | `vp styles suggest` · `vp styles` | video-topics (brief: Style fit), video-template, video-style (MAKE 1) | playbook/visuals.md `## Style` |
| Style maker and auditor | `vp styles audit` · `vp styles new` | video-style (MAKE, AUDIT), video-performance 5 | none (styles are platform-wide) |
| Example-video study | `vp style add` | video-style (FROM A VIDEO), video-template, video-media 4 | style/ studies the owner made |
| Guest scenes and bridges, with advice from the format's limits | `vp explainer check` | video-explainer 1 and 5 | playbook/visuals.md: which guests the channel allows |
| Style per channel, video and shot (owner picks) | `explainer.style` in channel.yaml · studio: channel settings › Style, New video › Style, Shots step | video-explainer 1 and 5 | `explainer.style: {main, guests}` |
| Hook contest: 8 openings, checked, judged blind two at a time, the best 3 offered | `vp contest` | video-explainer 3 | playbook/script.md: how this channel opens |
| Shot intents | `intent` (src/styles/intents.ts) | video-explainer 5 | none |
| Shot cards | `vp shots list` · `vp shots show` | video-explainer 5 | none |
| Library scenes (StyleScene, video kit 0.19 or later) | `vp scenes setup --kit` · `StyleScene` · `hero` · `images` | video-explainer 5 and 10 | playbook/explainer.md (own scenes vs library) |
| Hero picture in a library scene | `hero` (a word key must appear in backticks or quotes) | video-explainer 5, video-media 4 | playbook/visuals.md (real people) |
| Shot joins and finish | `"join"` · `finish` | video-explainer 5 | none |
| 3D, maths and maps in the kit | `@studio/video-geo` (Surface3D, Globe, MapZoom, PhysicsScene, Object3D) · `@studio/video-math` (WarpGrid, Equation) · three.js and @remotion/three | video-explainer 10 | channel `scenes/` project exists |
| Beat grid of a track (librosa) | `vp beats` | video-explainer 8 | none |
| Soundtrack (library or ElevenLabs Music, paid) | `vp explainer music` | video-explainer 8 | music/library.json licences |
| A singing recording becomes a music lesson: notes read from the voice, singer cut out | `vp explainer sing` · `vp notes` · templates/videos/singing-lesson | video-explainer (Steps) | none |
| A host on screen: a person's own recording, or a drawn character | `vp explainer host` | video-explainer 6 | owner asks for it; none by default |
| Narrator voices | `vp voices` | video-explainer 6 | channel.yaml voices |
| Image makers and quotas (ChatGPT via codex, Gemini via agy) | `explainer.images` · `vp explainer image` | video-explainer 7 and 9, video-media 4 | channel.yaml `explainer.images`; playbook/visuals.md |
| Real media with licences | `vp media search` · `vp media get` · `vp media credits` | video-media 2 | playbook/visuals.md (allowed sources, real people) |
| The owner's own files from the chat | `videos/<slug>/uploads/` | video-explainer (Files) | owner attached them |
| Local transcription (whisper.cpp) | `vp dictation setup` | video-media 4 | none |
| Motion check on a render (motion_bench, camera motion counted) | `vp qa` | video-explainer 11, video-publish (checklist), video-performance 5 | channel.yaml standard |
| Motion review | `vp watch` | video-explainer 12, video-performance 5 | none |
| Film measures | `vp film` | video-performance 5 | channel.yaml standard |
| Blind audit of an explainer | `vp explainer audit` | video-explainer 13 | none |
| Thumbnails in the video's style | `style.json` | video-thumbnail, video-publish (Style input) | playbook/thumbnail.md |
| Publish (dry run; upload is the owner's) | `vp publish` · `vp master` | video-publish, video-explainer 14 | playbook/publish.md |
| Shorts of an explainer (each asks and answers one question) | `vp explainer shorts`, `vp explainer check --shorts` | video-explainer 15, video-publish 9 | playbook/publish.md |
| Analytics | `vp analytics` · `vp youtube status` | video-performance | playbook/performance.md |
| Ideas | `vp ideas list` | video-topics 1 | playbook/topics.md |
| Series and playlists | `vp series` | video-topics 1, video-publish (Series input) | playbook/publish.md |
| Costs and caps | `vp ledger` | video-explainer (Never), video-media 4, video-performance 8 | channel.yaml caps |
| Outside style ideas (a style plugin on the owner's computer, non-commercial docs) | `outside style plugin` | video-style (MAKE 1) | never copied into a repo, never shipped |

## Internal

Commands the owner or the platform runs, not a skill step:
`vp agents` (which coding agents are signed in) · `vp channel` (check channel.yaml) · `vp archive` (move finished renders to a drive) ·
`vp create-channel` (new channel repo) · `vp studio` (the studio app) · `vp workspace` (the studio's workspace) ·
`vp audition` (paid voice comparison, the owner's) ·
`vp pull` / `vp push` (sync a channel folder with the store) · `vp import` (a channel repo into the store) · `vp store` (store folders, status, verify, import plan, leases). · `vp taste` (what the owner picked and turned down, from
`videos/<slug>/choices.json`) · `vp youtube dub` (a language's own voice track) · `vp harness-step` (one AI step through the harness, started by the studio) · `vp harness` (the harness's runs, approvals, jobs, lessons and scores; packages/harness).
