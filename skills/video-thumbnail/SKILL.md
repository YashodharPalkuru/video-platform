---
name: video-thumbnail
description: Write 3 title + thumbnail variants (1280x720 PNG in the channel's design frame) for a video from its script or topic, for the owner to pick.
---

# Video titles + thumbnails

Makes **3 variants**, each = 1 title + 1 thumbnail. Output is for the owner to pick; never auto-publish.

## Channel context (do this first)

Find the channel root (folder with `channel.yaml`, here or above; none → ask which channel). Read `channel.yaml` (audience, languages, units, `content`, `factcheck`), then `playbook/thumbnail.md` if present (channel rules; they override defaults below), then `lessons/thumbnail.md` (`confirmed` = rule, `candidate` = note). "Owner" = `content.owner` or the user. See the platform `skills/README.md` for the layout.

Brand files (channel repo `playbook/thumbnail/`): `tokens.json` (size, colours dark/light with `accent` and `accentText`, fonts by role, type scale, dot grid), `fonts.json` (`[[family, file-pattern, [weights]]]`), `fonts/*.woff2`. The playbook states the font roles and accent rule; pick `theme` (light or dark palette) per thumbnail for contrast and the series look; videos have no light/dark mode, so it is not taken from the video; the platform standard (`docs/standard.md`, §7 Thumbnails) applies, and the channel's `standard.doc` (usually `playbook/visual-standard.md`) wins where it differs.

**The video's style.** When the video folder has `style.json` + `style.md` (platform `docs/styles.md`), the thumbnail belongs to the same video: take colours from the style's `palette` and fonts from its `fonts` (the channel's brand files still give the size, type scale and logo rules, and win where they differ), and draw the hero in the style's medium so its `essence` (the one line that never changes) reads at phone size. One accent, with one meaning: the style's accent colour marks the answer or the number, nothing else. Never borrow the outside works a style was learned from (an example video, a film, a game, another channel's art): use the style, not its sources. A guest style in the video does not change the thumbnail.

Files here: `render.py` (spec JSON → PNGs + contact sheet at full / home feed / phone sizes; needs Chrome; `--brand <dir>`, default the channel's `playbook/thumbnail/`), `visuals.py` (line-art SVG kit: `dot_sphere`, `phone`, `rings`, `target` = the accent focal point, `map_grid`, `label`, `svg`; add hero objects here only if generic, else in the channel's `playbook/thumbnail/` folder, e.g. `parts.py`). It reads the channel's `tokens.json` (`THUMB_BRAND`, else the nearest channel's `playbook/thumbnail/`).

## Inputs
Script (claims + cold open) or topic. Use only numbers from `claims.json`.

## Step 1: hooks (write these down first)
| Hook | Question |
|---|---|
| Idea | The core insight in ≤5 words |
| Number | The most surprising sourced number |
| Answer | The one-word answer to the video's puzzle |
| Search term | What a viewer types |

## Step 2: titles
≤60 chars (hard max 70), key term in the first 40, sentence case, no CAPS words, no emoji, no clickbait the video doesn't pay off. Each variant a different formula:

| Formula | Pattern |
|---|---|
| Plain explainer | "How X works" / "X explained in N minutes" |
| Why-claim | "Why X would fail without Y" |
| Puzzle question | "X never does Y. So how does it Z?" |
| Number lead | "The 38-microsecond error that…" |
| Big claim | short, dramatic, true |

The playbook may say which reference channel each formula is learned from and which to prefer.

## Step 3: thumbnail text (≠ title)
1-5 words, never the title. Thumbnail = idea or answer; title = label or question. Exactly one accent element (word, number or bar). Statements end with a period.

## Step 4: layout (one per variant, all different when possible)
| Layout | Use when | Spec fields |
|---|---|---|
| `statement` | Idea hook | `lines` (2-3; `*word*` = accent, `_word_` = accent underline), `size` 120-170, `visual_w` 1280, `text_w` ~640 |
| `number` | Number hook | `number`, `unit`, `caption` (2 short lines), `caption_size` ~76, `sub`, `size` 300-340 |
| `keyword` | Answer hook | `word` (≤4 chars → display font, longer → heading font), `bar`, `sub`, `size` 200-300 |
Common: `id`, `title`, `theme`, optional `label` (kicker, top-left), `why` (which pattern).

## Step 5: visual (`visual_svg` or `visual_img`)
- Default look (the playbook may replace it): the **hero object** drawn big in line art and cropped by the frame, plus one mechanism hint (rings, orbit, flow). Hero on the right 55%; text owns the left 45%.
- Default: strokes 3-4 px, shading as dots, one `target()` in the accent, micro-labels with real values.
- `visual_img` (local path) gets greyscale + contrast. Only images the owner owns or generated; never other channels' art, faces without rights, or logos as the subject.
- Keep the bottom-right 190×80 px empty (timestamp).
- Generate the spec with a small Python script that imports `visuals.py`.

## Step 6: render and check
```
python3 <skill>/render.py <spec.json> videos/<slug>/thumbnails
```
Check every row of `<slug>-sheet.png`:
- [ ] Readable at the 168 px phone size
- [ ] One accent idea only; fonts used in their playbook roles
- [ ] With a style: its palette, fonts and essence; nothing from its sources
- [ ] Headline does not overlap the hero
- [ ] Timestamp corner empty; nothing clipped
- [ ] Thumbnail text and title differ and make one promise the video keeps
- [ ] Every number is in `claims.json`
- [ ] Three variants differ in layout and formula
Fix and re-render until all pass.

## Output
`videos/<slug>/thumbnails/`: spec JSON, 3 PNGs, sheet. Reply with a table: variant | title | thumbnail text | layout | why, a recommendation, the sheet attached. Suggest YouTube "Test & compare" for the top 2-3.

## Don'ts
Arrows, circles, shocked faces, emoji, CAPS shouting, more than 5 words, copying any channel's artwork, lockups or phrases. The playbook may add more (e.g. banned colours).
