---
name: video-assets
description: Draw missing line-art icons and diagrams for any channel as SVG in the channel's style, check and save them with vp asset, and show a contact sheet for approval.
---

# Video assets

Draws the static line art a video needs and the kit lacks: object icons (48 grid) and simple diagrams (480 x 270). You write the SVG; `vp asset` checks it against the style, normalises it and saves it in the channel. No image APIs, no stock, no tracing.

Runs from video-visuals' gap check (class NEW-ASSET), or when the owner asks for an icon. Input: names plus one line each on what to show. Output: `assets/icons/<name>.svg|json` (or `diagrams/`), `assets/index.json`, `assets/sheet.svg`.

## Channel context (do this first)

Find the channel root (folder with `channel.yaml`, here or above; none → ask which channel). Read `channel.yaml` (`assets` block if present, `content`), then `playbook/visuals.md` (design frame: accent rule, what objects look like), then `lessons/visuals.md` if present. "Owner" = `content.owner` or the user. Run `npx vp asset brief` (and `--kind diagram` for diagrams): it prints the rules from the channel's style numbers. The brief wins over anything below.

## 1. Decide what is really missing

- `npx vp asset missing <slug>` lists icon names the storyboard uses that neither the kit nor the channel has. For a plan that is not a storyboard yet, take the names from `visuals/gaps.md`.
- Before drawing, look for a kit icon that already says it (`iconNames` in the kit; e.g. a generic `gauge` may do for "pressure gauge"). Reuse beats a near-duplicate.
- Check the video's style first (`style.json` in the video folder; `vp styles` shows each style's render mode). Line art suits code-drawn styles. A painted style, or a library scene that needs the real object, wants a picture instead: a cutout from video-media, passed as the scene's `hero`, or a generated image (`vp explainer image`, see video-media). Not this skill.
- Icon = one object, readable at 48 px. Diagram = a fixed arrangement of several objects and connectors with no words. If the picture must animate part by part (flows, layers, waves), it is a component, not an asset: send it back to video-visuals as NEW-CORE or NEW-CHANNEL.

## 2. Draw

For each asset:
1. `npx vp asset new <name> --desc "<what it shows, which feature identifies it>" [--kind diagram] [--tags a,b] --author claude`. Names are camelCase like the kit (`pressureCooker`).
2. Plan before writing: list the silhouette, the one or two identifying features, and the accent part (what the narration points at). Sketch coordinates on the grid: centre at 24,24 for icons; longest side spans ~36-40 units.
3. Write `assets/drafts/<name>.svg` following the brief. Whole numbers or halves; straight lines and simple arcs over freehand curves; symmetric objects symmetric.
4. `npx vp asset check <name>`. Fix every ERROR (each prints a fix). Treat warnings as design notes: fix TINY and COMPLEX unless there is a reason.

## 3. Critique (before showing anyone)

`npx vp asset sheet --drafts --out assets/drafts/sheet.svg` and look at it (render to PNG if you cannot view SVG). For each asset, pass/fail:
- Recognisable at 24 px with no label? If not, exaggerate the identifying feature and drop detail.
- Same optical size and weight as its neighbours and as kit icons (no thin, crowded or tiny drawings)?
- Exactly one place the eye lands (the accent), and it is what the narration names?
- Reads on both grounds (light and dark)?
- Not a copy of a brand, logo or another icon set's drawing.
Redraw what fails. Two rounds at most, then show the owner with notes on what is still weak.

## 4. Save and hand back

- Owner approves the sheet (human gate; log notes in `videos/<slug>/feedback.md`, tagged assets).
- `npx vp asset save <name ...>`: normalises (absolute path data, rounded numbers, theme colours), writes the SVG + metadata (description, licence "own work", author, hash) and rebuilds `assets/index.json`. Then `npx vp asset sheet` for the record.
- The channel registry loads `assets/index.json` once (`registerIcons(index)` from video-core); scenes use the name like any kit icon. Mark the gap done in `visuals/gaps.md`; list the asset in `visuals/assets.json` with licence "own work".
- Rule of two: an asset a second channel needs is proposed for the kit (design-studio video-core icon library), with the owner's go-ahead.

## Checklist (pass/fail)

1. Each asset is really missing (no kit icon says it).
2. `vp asset check` passes with no errors; warnings fixed or explained.
3. Critique done on the contact sheet; recognisable at 24 px; one accent; matches kit weight.
4. Owner approved the sheet before save.
5. Saved with a description; index.json rebuilt; gaps.md and assets.json updated.
