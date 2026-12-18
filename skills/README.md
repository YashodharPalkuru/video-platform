# Video skills (channel-agnostic)

Thirteen Claude skills that take a video from topic to report. They hold the **method**. Everything about one channel (audience, voice, reference channels, design frame, banned words, lessons) lives in that channel's repo and is read at run time.

| Order | Skill | In | Out (in the channel repo) |
|---|---|---|---|
| 1 | video-topics | niche, seeds | `topics/log.md`, `videos/<slug>/brief.md` |
| 2 | video-research | brief or script | `videos/<slug>/research.md`, `claims.json` |
| 3 | video-script | brief + research | `videos/<slug>/script.md`, `beats.md` (beat sheet) |
| 3b | video-media | script + beat sheet | media files with licence records, `videos/<slug>/media/shots.json`, `media/sheet.png` |
| 4 | video-visuals | script + shot list | `videos/<slug>/visuals/`, final `storyboard.json` |
| 4b | video-assets | icon/diagram names from the gap check | `assets/icons/`, `assets/diagrams/`, `assets/index.json`, `assets/sheet.svg` |
| 5 | video-localize | approved English storyboard | other languages filled, `localize/review.md` |
| 6 | video-thumbnail | script or topic | `videos/<slug>/thumbnails/` |
| 7 | video-publish | everything above + render | `videos/<slug>/publish/pack.md` |
| — | video-explainer | a topic, in the studio's chat | an image-led explainer end to end: `brief.md`, `facts.md`, `story.md`, `shots.json`, `look.json`, `images/`, `voice/`, `publish/pack.md`, `shorts/cuts.json` (the studio's chat-first flow; see docs/explainer.md) |
| — | video-template | a finished video's chat, an example video's study (`style/<id>/`), or a conversation | `templates/<id>/template.md` in the workspace: the recipe for a kind of video, which New video can start from |
| — | video-style | an example video, a look described in words, or an existing style | style maker: a platform style (in the platform repo, not the channel) `templates/styles/<id>/` (`style.json`, `style.md`) learned from the example; style auditor: a score per style and the changes that would raise it |
| 8 | video-performance | Studio exports, `vp analytics` | `videos/<slug>/report-d<N>.md`, `performance/history.csv`, `lessons/` |

## The channel contract

Every skill starts the same way (its "Channel context" step):

1. Find the channel root: the folder with `channel.yaml` (current folder or a parent). No channel.yaml: ask which channel.
2. Read `channel.yaml`: `name`, `audience` (country, level, niche), `languages`, `units`, `content` (free-form: voice, references, lanes, design), `factcheck` (banned words, sections, target length).
3. Read `playbook/<skill>.md` if it exists. It is the channel's own rules for that step (style blend, reference channels, design frame, examples). **Playbook rules override this skill's defaults.**
4. Read `lessons/<area>.md` (topic, script, thumbnail...). `confirmed` lessons are rules; `candidate` lessons are notes.
5. The **owner** is the person named in `channel.yaml content.owner` (default: the user). Human gates below mean that person.

```
my-channel/
  channel.yaml
  playbook/            topics.md research.md script.md visuals.md localize.md thumbnail.md publish.md performance.md
    localize/          style-<lang>.md, glossary.json
    thumbnail/         tokens.json, fonts.json, fonts/*.woff2
    performance/       benchmarks.md
  lessons/             topic.md script.md thumbnail.md
  topics/log.md
  performance/history.csv
  videos/<slug>/       brief.md research.md claims.json script.md beats.md storyboard.json visuals/ localize/ thumbnails/ publish/ report-d7.md
```

Tools the skills call: `vp validate | check | facts | voice | stills | render | master | publish (dry run only) | analytics` (this repo's CLI, a devDependency of the channel) and the Python helpers inside each skill folder.
Tools the skills call: `vp validate | check | facts | voice | stills | render | master | asset` (this repo's CLI, a devDependency of the channel) and the Python helpers inside each skill folder.

## Rules for all skills

- A video is a style (`templates/styles/<id>`) times a format (`templates/formats/<id>`) plus the channel and the story (`docs/styles.md`). When the video has them, its `style.md` and `format.md` win over a skill's defaults; the channel's playbook wins over both.
- Never copy lines, titles, artwork or phrasings from reference channels or transcripts. Learn patterns only.
- Every number traces to `claims.json`; only a person sets `verified: true`.
- Nothing is uploaded, scheduled or published by a skill. Paid voice runs only through `vp voice --final --confirm` after the owner's approvals.
- Performance lessons go to the channel's `lessons/`, never into these skill files.
