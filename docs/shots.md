# Shot cards

A shot card is a recipe for one shot: what happens in it, in what order, how long it runs, which beats it hits and
which kit pieces already do the hard part. It never says what the shot looks like. The video's **style** draws it
(its camera answer for the shot's intent, its own transitions and textures), so one card works in every style.

```
Format   says WHEN and WHY   section "core" wants cause / reveal / compare shots
Card     says WHAT HAPPENS   split-compare: two halves, same framing, difference marked, held still
Style    says HOW IT LOOKS   comic: two panels side by side; painted: a diptych
Video    the words           shot 12 says "the old blade melts, the new one doesn't"
```

## Files

- `templates/shots/<id>.json`: one card each, checked against `src/shots/card.ts` when read.
- `card` on a shot in `videos/<slug>/shots.json` names the card the shot follows.
- `vp shots [list] [--intent <i>] [--category <c>]` lists cards (best fit first); `vp shots show <id>` shows one.

## A card

| Field | Meaning |
|---|---|
| `category` | open, reveal, explain, compare, data, maths, place, rhythm, close |
| `intents` | the shot intents it serves (`src/styles/intents.ts`) |
| `fits` | the script content to reach for it |
| `length` | seconds [min, max]: shorter does not read, longer goes flat |
| `steps` | the choreography: `at` is the share of the shot where each step starts |
| `hits` | accents meant to land on the soundtrack's beat (see [beats.md](beats.md)) |
| `moves` | camera moves that suit it |
| `made` | `scene` (Remotion code in the channel's scenes project), `image` (painted image with the build's motion, reveal, tags and flows) or `either` |
| `kit` | kit pieces to use, as `video-core/X`, `video-math/X`, `video-geo/X` |
| `maxPerVideo` | the most uses in one video before it reads as a template |
| `pitfalls` | what goes wrong |
| `example` | a starting point for the shot in shots.json |

## Checks

`vp explainer check <slug>` holds every shot with a `card` to it:

- the card exists;
- the shot's `intent`, when set, is one the card serves;
- a `scene` card has a `scene`;
- the same card is not used twice in a row, nor more than `maxPerVideo` times;
- once the voice is timed, the shot's length is within the card's `length` (too long: split the line).

## Kit pieces in a channel

Cards that use the kit need it in the channel's scenes project. `vp scenes setup --kit` adds `@studio/video-core`,
`@studio/video-math` and `@studio/video-geo` (from GitHub Packages, token `GITHUB_PACKAGES_TOKEN`) with the exact
three.js, fiber, MapLibre and Remotion versions the kit pins, so no shot stops later to install something.

## Adding a card

Add a card when a shot recipe has worked in two videos (the rule of two). Write it in the platform's own words; keep
it about choreography and timing, never colours, fonts or a medium. Run `npm test`: the library must load clean and
every intent must keep at least one card.
