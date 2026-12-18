# Style: Hologram Specs (hologram-hud)

A scene style for specs and teardowns: the object becomes a wireframe made of light, floating over a round projector
pad on a near-black stage, and everything on screen reads as scanned data. Target boxes lock onto parts, parts pull
apart along their own axes, and numbers compute themselves on screen. Claude writes it as Remotion code; no generated
images, so the Look and Images steps are skipped. It is meant for single guest scenes inside another style's video
(a spec moment in an explainer), not for a whole video.

## Order (as a guest)
Shots → Voice → **Scenes** → Build. In the host's shots.json give the shot `"style": "hologram-hud"`, an `"intent"`,
and `"scene": "hologram-hud-<shot id>"`. Keep the guest run at least 4 s, enter and leave through a bridge.

## Scenes
1. Model the object once in `scenes/src/<slug>-wire.tsx` as line geometry: tubes as rings plus long lines, boxes as
   edges, each part with an id, an assembly axis (the way it slides out) and a short spec (label, value, unit) from
   facts.md.
2. Write the guest shots in the act file of the host video (or `scenes/src/<slug>-holo.tsx`) exporting `SCENES`
   with `'hologram-hud-<shot id>'` keys.
3. Three stills first (scan half grown, a locked part with its card, a value just turned accent), then render.

## Code
- Until this style's kit lands, keep the wire projection, pad, target box, leader, rolling value and chip rail in the
  channel's `scenes/src/<slug>-wire.tsx`.
- An orbit camera (yaw, pitch, distance) projects every line; line brightness falls off with depth.
- Beats from the voice's word times (`useWhen` pattern, `templates/styles/comic/kit/time.tsx`). Deterministic: the
  scrambled characters use a seeded sequence, never Math.random.

## The look
- Three depth layers always: a faint dot grid behind (slow parallax), the wireframe on its pad, and HUD furniture in
  front (corner brackets, rulers, a status line) that parallaxes a little faster.
- One cold hue for lines, HUD and fills, in a few brightness levels. Near-white only for what is active now (the scan
  front, a part being locked).
- One warm accent, spent only on values at the moment they become true. Nothing else is ever that colour.
- Every text block on its own dark plate with a thin border and corner ticks; the camera keeps text off the wireframe.
- Numbers in a monospaced face so rolling digits never jitter.
- At most once per video the wireframe may ignite into a translucent solid hologram, lines still on top.

## Motion rules
- Target lock: oversized and rotated, snaps to fit fast, flashes for a few frames on the beat.
- A part opens by its shell sliding along its own axis while the contents stay and glow; open slow, close fast.
- Leaders draw from a ring on the part, diagonally then flat to the card, in about half a second.
- Finished values dock on a side rail and stay, so the viewer can read them all at the end.
- No cuts or fades inside the scene: only scan wipes and the loupe iris; one glitch at most.

## Hard rules
- Only values in facts.md. A value that rolls is still a fact: never roll to an invented number.
- Text ≥ 40 px including the docked chips; cards, chip rail, subtitles and loupe never overlap and never leave the
  frame. Shorten an explode rather than fly a part into text.
- Telugu and Hindi labels in Noto Sans Telugu / Noto Sans Devanagari, Medium weight; values stay in the mono face
  with Western digits unless the channel's style guide says otherwise.
- The subject fills at least a third of the frame height at key moments.
- For devotional channels this style suits objects (a temple bell's casting, a lamp's wick holder) but never deities
  or sacred images as wireframes.

## Pitfalls
- Target boxes that balloon around a whole assembly: lock on parts in their rest pose.
- Two boxes moving apart do not read as an explode: one shell slides on its axis, the rest stays.
- Sound blips inside the planned silence.
- A whip that starts in the next shot plays as a hard cut: start it at the end of the previous one.

## Kit
Kit: coming (templates/styles/hologram-hud/kit/).
