---
name: video-visuals
description: Plan a video's visuals between script and storyboard for any channel: per-beat visual plan, design-system gap check, licensed asset list, style frames for approval, then the storyboard.
---

# Video visuals

Runs after video-script, before voice and render: topic → research → script → VISUALS → storyboard → voice → render → review.
Input: the script with `{#marker}` tokens and its beat sheet (`videos/<slug>/beats.md`, from video-script), the claims sheet and research notes.
Output in `videos/<slug>/visuals/`:
1. `visual-plan.md`: one row per beat.
2. `gaps.md`: what the channel's components lack and where each missing piece gets built.
3. `assets.json`: every external asset with source, licence and attribution.
4. `frames/`: 4-6 style frames for the owner to approve.
5. After approval: `videos/<slug>/storyboard.json`, passing `vp validate` and `vp check`.

## Channel context (do this first)

Find the channel root (folder with `channel.yaml`, here or above; none → ask which channel). Read `channel.yaml` (audience, languages, units, `content`, `factcheck`), then `playbook/visuals.md` if present (channel rules; they override defaults below), then `lessons/script.md` (`confirmed` = rule, `candidate` = note). "Owner" = `content.owner` or the user. See the platform `skills/README.md` for the layout.

The playbook holds the channel's **design frame**: theme, fonts and roles, accent rule, treatment of real images, any motion standard. Components come from the channel registry (`channel.yaml remotion.registry`), usually built on design-studio `video-core` / `video-math`.

## 1. Visual plan

Columns: scene id (section prefix + 2 digits) · narration (first words and markers) · shot type (real object | map | device | globe/space | diagram | data | type | breath) · what the viewer sees (hero object and what changes) · motion (camera + element moves) · beats (one big beat per clause: its `{#marker}` and the gap to the next beat) · component (existing, NEW-CORE, NEW-CHANNEL or NEW-ASSET) · assets (ids) · accent (the one accent element) · sfx (optional).

Shot rules:
- Show the real thing first, then the diagram.
- The hero object is big and cropped, never small in empty space.
- No more than 2 scenes in a row of the same shot type.
- **Visual standard: the platform default (`docs/standard.md` in video-platform; in a channel repo under `node_modules/`, and `vp channel` prints the resolved numbers) plus the channel's additions (`channel.yaml standard.doc`, usually `playbook/visual-standard.md`), which win where they differ.** Read both before planning. In short: nothing frozen > 1.5 s, a big change at least every 2.8 s, one big beat per clause (a change of at least 1% of the screen: caption swap, card, counter, filled shape, camera reframe); thin lines never carry a beat alone; pull back to the whole picture after a close-up resolves; hard cuts inside a section, transitions only at section changes.
- Give every clause its beat and the word it lands on.
- One accent per scene, in the playbook's design frame.
- The narration must match the picture.
- Quantities show both unit systems on screen where the channel's languages differ in units (`{q:key}`).
- On-screen text ≤ `factcheck.screenWords` and never copies the narration.
- Transitions only from `channel.yaml transitions`; sounds only from `channel.yaml sounds` or licensed files.

## 2. Gap check

| Class | Where it gets built |
|---|---|
| EXISTS | - |
| NEW-CORE (device, map, globe, chart, motion or camera primitive; anything 2+ channels or videos need) | design-studio `video-core` / `video-math`, issue labelled `from:<channel>/<slug>` |
| NEW-CHANNEL | the channel repo's `remotion/` components, registered in its registry |
| NEW-ASSET (a static line-art icon or wordless diagram the kit lacks) | the channel's `assets/`, drawn with the video-assets skill (`vp asset`), approved on its contact sheet |
| EXTERNAL | `assets.json` |

Icons: list every icon name the plan uses; `npx vp asset missing <slug>` (once a storyboard exists) or the kit's icon names tell you which are NEW-ASSET. Draw them before the style frames so the frames show the real icons.

Rule of two: a NEW-CHANNEL piece moves to video-core when a second video or channel needs it. Size each gap S (<2 h), M (<1 day), L (>1 day); flag any L. Open issues only with the owner's go-ahead; until then list them in `gaps.md`.

## 3. Assets and licences

Allowed: public-domain agency media (NASA, NOAA, USGS; ESA where marked) credited in the description; OpenStreetMap data (ODbL, "© OpenStreetMap contributors" on screen and in the description); Wikimedia Commons CC0 or CC BY only (author + licence in the description); own work.
Banned: brand device look-alikes and logos as subjects; YouTube or TV screenshots; unlicensed stock; AI images of real people or events presented as real. The playbook may tighten this list.

`assets.json` entry: `id, file, sourceUrl, licence, attribution, usedIn` (scene ids). The publish pack copies the attributions.

## 4. Style frames (human gate)

Pick 4-6 scenes covering different shot types, every NEW component and the cold open. `vp stills <slug>` and the contact sheet. Do not write the full storyboard or voice until the owner approves. Log notes in `videos/<slug>/feedback.md`, tagged visuals.

## 5. Storyboard

Write `videos/<slug>/storyboard.json` in the platform schema (`vp schema` prints it). Components and props come from the channel registry (`channel.yaml remotion.registry`); props are strict.

Redoing an existing storyboard: edit it in place and keep every other language's `narration`/`text` fields (hi, te…) as they are; never rewrite the file with the base language only. Localize re-adapts the scenes whose base text changed.

```json
{
  "version": 1,
  "meta": {"slug": "how-x-works", "title": {"en": "..."}, "theme": "dark", "langs": ["en"]},
  "scenes": [
    {"id": "cold-01", "section": "cold_open", "component": "Title",
     "narration": {"en": "The {#peak}summit stands {q:height} above the sea."},
     "props": {"title": "$text.big", "at": "@peak"},
     "text": {"big": {"en": "{q:height}"}},
     "sfx": [{"sound": "tick", "at": "@peak"}]}
  ],
  "quantities": {"height": {"value": 8849, "unit": "m", "source": "everest-height"}}
}
```

- Scene ids, sections, markers and quantities come from the beat sheet. `meta.theme` (dark or light) is required: pick it per video in the visual plan with a one-line reason; the owner approves it at the style frames.
- Props named `at` or ending in `At` take `"@marker"`, `"@marker+0.4"`, seconds or `"end-0.5"`. Scene length follows the voice; `duration: {padAfter: 1}` for a beat, `{fixed: n}` for a silent scene.
- Every on-screen word goes in `text` as `"$text.key"`, never typed into props; units via `{q:key}`.
- `sfx`, `music`, `motion.transition` as needed. Leave other languages to video-localize. Voices come from `channel.yaml voices`.
- Then `vp validate`, `vp check`, `vp stills`, and check the contact sheet against the plan; fix overlaps before handing over.

## Checklist (pass/fail)

1. Every sentence is covered.
2. Real thing before diagram.
3. ≤2 same shot types in a row; one big beat per clause. After render: the visual standard check `vp render` prints passes (platform defaults frozen ≤ 1.5 s, gap ≤ 2.8 s, solid 8–15%, centre 45–55%, merged with `channel.yaml standard` overrides). A final render that fails it stops.
4. One accent per scene; design frame followed; real assets treated per playbook.
5. Gaps classed and sized.
6. Assets licensed and attributed; nothing banned.
7. Units per channel on screen; narration names nothing the picture doesn't show.
8. Frames approved by the owner.
9. Storyboard validates; `vp check` clean; contact sheet checked.
