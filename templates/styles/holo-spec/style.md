# Style: Hologram Specs (holo-spec)

A scene style for specs and teardowns: the object becomes a wireframe made of light, floating over a round projector
pad on a near-black stage, and everything on screen reads as scanned data. Target boxes lock onto parts, parts pull
apart along their own axes, and numbers compute themselves on screen. Claude writes it as Remotion code; no generated
images, so the Look and Images steps are skipped. It is meant for single guest scenes inside another style's video
(a spec moment in an explainer), not for a whole video.

## Order (as a guest)
Shots → Voice → **Scenes** → Build. In the host's shots.json give the shot `"style": "holo-spec"`, an `"intent"`,
and `"scene": "holo-spec-<shot id>"`. Keep the guest run at least 4 s, enter and leave through a bridge.

## Scenes
1. Model the object once in `scenes/src/<slug>-wire.tsx` as line geometry: tubes as rings plus long lines, boxes as
   edges, each part with an id, an assembly axis (the way it slides out) and a short spec (label, value, unit) from
   facts.md.
2. Write the guest shots in the act file of the host video (or `scenes/src/<slug>-holo.tsx`) exporting `SCENES`
   with `'holo-spec-<shot id>'` keys.
3. Three stills first (scan half grown, a locked part with its card, a value just turned accent), then render.

## Code
- Until this style's kit lands, keep the wire projection, pad, target box, leader, rolling value and chip rail in the
  channel's `scenes/src/<slug>-wire.tsx`.
- An orbit camera (yaw, pitch, distance) projects every line; line brightness falls off with depth.
- Beats from the voice's word times (`useWhen` pattern, `templates/styles/comic/kit/time.tsx`). Deterministic: the
  scrambled characters use a seeded sequence, never Math.random.

## The look
- Colours: stage (#05090c) is the dark room; plate (#0b1418) sits under every block of text; hue (#5ff2d0) draws the
  wireframe and HUD; hueDim (#1f6b5c) is the far side of the model and the idle furniture; hot (#e8fff8) marks the one
  part in focus; accent (#ff9a3c) is the one accent: a value at the moment it becomes true, and nothing else.
- It is not a sci-fi movie UI (no random gauges, no glitch for its own sake) and not a CAD screenshot (no grey shaded
  solids, no toolbars): one real object, projected, with only the numbers the voice says.
- Type at 1080p: the title 110 px, values on cards 54 px, card names 40 px, HUD furniture 18-22 px (texture, never
  read aloud).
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
- Nothing off screen: the model, its target boxes, leaders and cards stay inside the frame at every turn.
- Only values in facts.md. A value that rolls is still a fact: never roll to an invented number.
- Text ≥ 40 px including the docked chips; cards, chip rail, subtitles and loupe never overlap and never leave the
  frame. Shorten an explode rather than fly a part into text.
- Telugu and Hindi labels in Noto Sans Telugu / Noto Sans Devanagari, Medium weight; values stay in the mono face
  with Western digits unless the channel's style guide says otherwise.
- The subject fills at least a third of the frame height at key moments.
- For devotional channels this style suits objects (a temple bell's casting, a lamp's wick holder) but never deities
  or sacred images as wireframes.

## As a guest scene
Use it inside another style's video for the one moment a real object's specs matter: a drone, a phone, an engine. It
comes in by scanning up from a pad that appears on the host's last frame, stays 5-10 s for one or two locks, and
leaves by scan-erasing top to bottom into the host's next shot. Keep the host's captions; the HUD furniture stays.

## Pitfalls
- Target boxes that balloon around a whole assembly: lock on parts in their rest pose.
- Two boxes moving apart do not read as an explode: one shell slides on its axis, the rest stays.
- Sound blips inside the planned silence.
- A whip that starts in the next shot plays as a hard cut: start it at the end of the previous one.

## Kit
Kit: coming (templates/styles/holo-spec/kit/).

## Demo film

One survey drone, 29 s, the same wireframe model in every shot. Rendered with sound under demo/holo-spec.mp4 (built from the kit's ShowcaseStyleDemo story).

- 0-4.8 s: hud-scan: the drone scans in on the projector
- 4.8-9.7 s: target-lock: parts lock 0/4 to 4/4, a spec card per part
- 9.7-14.8 s: local-explode: the battery cells lift out of the shell, why 34 minutes
- 14.8-18.9 s: spec-panels: speed and range panels slide in beside the model
- 18.9-23.3 s: rolling-value: top speed rolls to 68 km/h, the model docks small
- 23.3-28.8 s: version-swap: version 3 erases, version 4 scans in, each spec rolls to its new value
