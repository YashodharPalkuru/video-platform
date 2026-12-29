# Style: Radar Discovery

Every shot is a black world drawn as code that exists only where a sweep of light has passed. A plane or ring of light
crosses terrain, machines or rooms; what it touches lights up, then settles into cold echo lines (contours, range
rings, wireframe edges) that slowly fade. Facts arrive as small instrument readings beside the thing they describe,
written on by the same sweep. Look and Images are skipped.

## Order
Topic → Facts → Story → Shots → Voice → Soundtrack → **Scenes** → Build → Review → Audit → Publish.

## Scenes, act by act
1. Give every shot `"scene": "dark-report-<shot id>"` (as a guest: `"style": "dark-report"` with an `"intent"`).
2. For each space (a landscape, a room, space, underwater), pick the sweep's shape and direction once.
3. Write one file per act in `scenes/src/` exporting `SCENES`, imported in `scenes/src/episodes.ts`.
4. Three stills first (half-swept subject with echoes, a reading beside the subject, range rings from a ping), then act
   one for the owner's pick, then the rest.

## Sources and facts
- Every reading (an angle, a distance, a date, a signal level) is in `facts.md` with a source; gauges without a sourced
  value stay unscaled.
- Machines and places are drawn from real reference (public-domain photos and drawings, e.g. NASA or archive
  material, credited): a recognisable machine needs its recognisable parts, not two boxes.
- Terrain from open elevation data with credit; never AI pictures presented as the real thing.

## Code
- One sweep function per space: unseen ahead of the front, a bright line at it, a short glow behind it and a slow trail
  much longer than the glow; a few ghost copies of the front decaying faster.
- A second sweep can overlap the first: behind it the new state, ahead of it the old one keeps fading.
- Echo lines (contours, range rings, a coarse grid, edges) fade out where they would alias.
- The subject keeps a thin cold rim once swept so its outline never sinks into the black.
- Everything a closed function of time; deterministic only.

## The look
- **Essence.** Black means "not yet seen", not shadow. The world exists only where a sweep of light has passed: the
  front is white, what it touched glows briefly, then cools into blue-white echo lines that fade. Facts are small
  instrument readings beside the thing they describe, written on by the same sweep.
- **What it is not.** It is not a glowing sci-fi display (no floating wireframe panels, no chrome, no neon colours;
  the echoes are cold and sparse) and not a thriller title sequence (no paper cut-outs, no bold graphic shapes). It is
  also not a dark slide deck: no header strips, no centred stacks of text, no empty picture frames.
- **Palette.** `black` (#030507) is the unseen world and fills most of every frame. `echo` (#b0d8ff) is the cold
  after-image: contours, range rings, edges, the subject's rim. `front` (#ffffff) is only the sweep's leading edge and
  the brief glow behind it. Text uses three greys: `text-1` (#eef2f6) for the big number and the title, `text-2`
  (#c4ced8) for labels, `text-3` (#96a2b0) for units and sources. `overcast` (#3b3f44) lifts the frame on a grey day,
  because day must never read as night.
- **The accent.** `accent` (#e5484d) is the target (or "you") and its signal path, and means only that: one accent, one
  meaning, at most one accent element per frame.
- **Atmosphere.** Every space has weather or air: low haze, slanting rain, dust, a light shaft. A frame with only black
  and lines reads as a slide, not a place.
- **Type, sizes per role at 1080p.** The one title of the video: IBM Plex Sans Light 72-90 px, sentence case, never
  centred. Big numbers (an angle, a range, a time): IBM Plex Sans Light 110-150 px on their instrument. Readings and
  labels beside objects on a leader: JetBrains Mono 40-48 px, caps, tracked. Units and sources: JetBrains Mono 40 px in
  `text-3`. Credits: 24 px, the only text under 40 px. Indic text uses Noto Sans Devanagari / Noto Sans Telugu at the
  label size. All text is written on by a scan bar growing left to right.
- **Composition.** A large object keeps its ground, horizon and base in frame; the subject fills at least a third of the
  frame height; readings sit beside it, never over it.

## Motion
- The sweep surges on the beat over a steady drift: each surge an ease-out push of 0.4-0.6 s, a full pass 2-4 s.
- A swept subject glows about 0.5 s; its echoes fade over 4-6 s, smoothly; nothing blinks.
- A reading holds at least 2 s after it is written; text writes on in 0.4-0.8 s.
- Machines move with weight: a 0.3 s anticipation, a long ease, a bump at the stop, line after-images every 0.25 s.
- The longest a frame may sit without a sweep or fade in progress is 1 s. Stars never move on screen: on star shots
  the camera only translates.

## Sound
- **Sync.** An air surge on each sweep push; a ping with two echoes on every radial ring; the struck metal ring
  exactly as the sweep meets the subject; a clank on each machine stop; a vibraphone pulse when a signal arrives.
- **Mix.** Voice about 10 dB over the music, the voice's range left clear. The struck ring of the find is the loudest
  moment of the video; the bright chord at the turn is second.
- **Silence.** At least two near-silences per video: about 0.5 s with ambience only before the find, and one under the
  verdict. In space the ambience drops away entirely.

## As a guest scene
- A device guest: a screen or round display in the host's frame goes dark and a sweep starts on it; the camera pushes
  in until the display is the frame. Out: the picture collapses to one bright line that the next host shot opens on,
  or shrinks back into the host's display.
- Or a point in the host's frame sends out a ring that becomes the first sweep; out, a last ping draws the host's world
  back in.

## Hard rules
- On screen only readings from `facts.md`; one title per video.
- Ground, horizon and base of a large object stay in frame; no floating models.
- Text at least 40 px (credits excepted), echo and meaningful lines at least 6 px, nothing off screen: labels, leaders
  and readings stay inside the 5% safe area.
- One accent, one meaning: red is the target.

## Pitfalls
- Too dark to read: rim the subject and lift exposure on reading shots.
- A sweep passing right in front of the lens blows out the frame: fade it near the camera.
- Tiny stars flicker: keep them a little over a pixel and below the glow threshold.
- Grey placeholder rectangles where a photo should be: a real public-domain photo in mono, or no frame at all.
- A clean black void with no air: add haze, rain or a light shaft so it is a place.

## Demo film
Built: `demo/dark-report.mp4`, 36.3 s, all six library scenes in story order: the place and the year, what was found, how far it reached, the machine that moved, the place changed, what it meant. Rendered by design-studio ShowcaseStyleDemo on kit 0.33.39.

- 0-5 s: date-stamp (establish): rain over a dimmed 1940s lab photo; the year rolls the last thirty years to 1947; the place scanned on.
- 4.4-10.4 s: radar-find (sweep-reveal): the beam sweeps, clutter and the contact exist only behind it; the contact locks and the camera leans in.
- 9.7-17.7 s: radial-ping (radial-ping): a rim-lit mast alone; three pings 1.2 s apart, each a white ring with a blue bloom running out over the ground; each range ring flashes as it is crossed and its distance is scanned on; the camera pulls back.
- 17.1-24.1 s: motion-echo (motion-echo): an arm at rest, a small anticipation, then a long ease leaving a cold after-image every quarter second; it bumps its stop with a flash and a shake; 118 degrees lands as the after-images clear.
- 23.4-30.9 s: rewrite-time (rewrite-time): huts outlined in cold echo lines, 1995 held; a white sweep crosses and lit towers stand behind it while the old shore fades ahead; 1995 wipes and 2024 is scanned on; both held.
- 30.3-36.3 s: slow-push-quote (punchline): the engineer at his bench, a drifting push; the line, then who said it.

## Kit
Kit: coming (templates/styles/dark-report/kit/).
