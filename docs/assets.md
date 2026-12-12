# Line-art assets (`vp asset`)

Icons and wordless diagrams a video needs and the kit lacks, drawn as SVG in the channel's style. A person or Claude
(skill `video-assets`) writes the SVG; `vp asset` checks it, normalises it and saves it with a licence record.
No image APIs, no stock, nothing traced.

```
vp asset missing <video>        names the storyboard uses that neither kit nor channel has
vp asset brief [--kind diagram] the drawing rules, printed from the style numbers
vp asset new <name> --desc ".." draft: assets/drafts/<name>.svg + .json
vp asset check [<name>|f.svg]   validate (exit 1 on errors; --json for tools)
vp asset sheet --drafts         contact sheet: light + dark, grid + live area, small sizes
vp asset save <name ...>        normalise -> assets/<kind>s/<name>.svg + .json, rebuild assets/index.json
vp asset list | index
```

## How the pieces fit

```
storyboard ──vp asset missing──> names
   brief (style numbers) ──> writer (Claude / person) ──> drafts/<name>.svg
   vp asset check: parse -> normalise to kit parts -> rules ──errors──> writer fixes
   vp asset sheet --drafts ──> critique + owner approval
   vp asset save ──> icons/<name>.svg + .json (licence, description, author, sha256)
                └─> index.json ──registerIcons()──> video-core <Icon name="..."/>
```

| Module | Pure? | Job |
|---|---|---|
| `src/assets/svg.ts` | yes | strict reader for the SVG subset; transforms, path data, sampled curves/arcs |
| `src/assets/parts.ts` | yes | the kit part format (same as video-core `icons/library.ts`) to and from SVG |
| `src/assets/style.ts` | yes | rules per kind (`icon`, `diagram`), defaults = the video-core kit; `channel.yaml assets` schema |
| `src/assets/check.ts` | yes | SVG -> parts + issues (code, element, message, fix) |
| `src/assets/brief.ts` | yes | the writer's brief from the style numbers |
| `src/assets/missing.ts` | yes | asset names in storyboard props |
| `src/assets/sheet.ts` | yes | contact sheet SVG |
| `src/assets/store.ts` | fs | the channel's asset folder |
| `cli/asset.ts` | CLI | argument handling only |

Library use (e.g. a review app): `import {checkSvg, AssetStore, contactSheet} from '@studio/video-platform/assets'`.

## Rules (platform defaults)

| | icon | diagram |
|---|---|---|
| viewBox | 0 0 48 48 | 0 0 480 270 |
| live area (geometry) | 4–44 | 12–468 x 12–258 |
| stroke (preview; the renderer sets the real one) | 3 | 3 |
| fills | dots only (filled circle r ≤ 3, drawn at r 2.4) | dots only |
| accent parts (`class="accent"`) | ≤ 1 | ≤ 3 |
| parts (warning) | ≤ 16 | ≤ 60 |
| path commands (warning) | ≤ 40 | ≤ 60 |
| smallest detail (warning) | 2 | 4 |

Errors: `PARSE`, `VIEWBOX`, `ELEMENT` (text, image, use, defs, style...), `ATTRIBUTE` (opacity, dashes, masks, clips,
markers), `TRANSFORM`, `GEOMETRY`, `FILL` (SVG's default fill is black: set `fill="none"` on `<svg>`), `LIVE_AREA`,
`CLIPPED`, `ACCENT`, `EMPTY`. Warnings: `COLOUR` and `STROKE_WIDTH` (dropped: ink and weight come from the theme),
`COMPLEX`, `TINY`, `PARTS`, `DUPLICATE`.

No text in assets: on-screen words come from the storyboard (`$text.*`) so they translate.

## Channel settings (`channel.yaml`, all optional)

```yaml
assets:
  dir: assets                     # default
  refs: [icon, icons, Icon.name]  # where storyboards name assets: a prop at any depth, or Component.prop
  style:
    icon: {maxAccent: 0}          # any rule above, per kind
```

Channel registry, once:

```ts
import {registerIcons} from '@studio/video-core';
import index from '../assets/index.json'; // plain import: works in Remotion's bundler and under vp (tsx)
registerIcons(index);
export {iconNames} from '@studio/video-core'; // lets vp asset missing / vp validate tell kit names apart
```

`vp validate` warns about asset names nothing provides, once the registry exports `iconNames`.

## Calibration

The checker was run on the 209 kit icons (built from the kit's own part strings): 190 pass and normalise
idempotently. 19 break the kit's own documented rules, mostly by 1–2 units: 17 reach outside the 4–44 live area,
3 strokes touch the viewBox edge, 2 have two accent parts, 3 have filled shapes (QR code squares, two big accent
circles). They are qrCode fan wrench thermometer craneHook skyscraper windTurbine coolingTower factory train ship
bicycle railCar flask prism ruler warning target lightbulbIdea. Generated assets are held to the documented rules; the
kit icons are left as they are.

## Extending

- A new kind (e.g. `badge`, `map-marker`): add it to `KINDS` and `DEFAULT_STYLE` in `style.ts`; the CLI, brief, sheet
  and store pick it up. Kinds whose box is not 48 wide render at the video stroke in video-core.
- A new rule: add it to `check.ts` with a code and a `fix` line; add a test in `test/assets.test.ts`.
- Another output (e.g. Figma, React component): read `index.json` or `partsToSvg()`; do not parse the saved SVGs again.
