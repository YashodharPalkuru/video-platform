# Style: Radar Discovery

Every shot is a black world drawn as code that exists only where a sweep of light has passed. A plane or ring of light
crosses terrain, machines or rooms; what it touches lights up, then settles into cold echo lines (contours, range
rings, wireframe edges) that slowly fade. Facts arrive as small instrument readings beside the thing they describe,
written on by the same sweep. Look and Images are skipped.

## Order
Topic → Facts → Story → Shots → Voice → Soundtrack → **Scenes** → Build → Review → Audit → Publish.

## Scenes, act by act
1. Give every shot `"scene": "radar-sweep-<shot id>"` (as a guest: `"style": "radar-sweep"` with an `"intent"`).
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
- Black is "not yet seen", not shadow. Echoes cold blue-white, the front white, text in three cold greys.
- One accent: the channel's (red on Bit Explorer, "you" or the target): the target and its signal path, at most one
  accent element per frame.
- A grey overcast day may lift the frame to a lit grey; day must never look like night.
- Type: IBM Plex Sans (light) for the one title and big numbers, JetBrains Mono for readings, Noto Sans Devanagari /
  Noto Sans Telugu for Indic. All ≥ 40 px (larger than an instrument would use: our viewers read on phones). Labels sit
  beside their object on a leader; numbers sit on their instrument (an arc, a trace). Never centred, never a header
  strip. Every text is written by a scan bar growing left to right.

## Motion
- The sweep surges on the beat over a steady drift: its speed is the pulse. Echoes fade smoothly; nothing blinks.
- Machines move with weight (anticipation, a long ease, a bump at the stop) and leave line after-images.
- Stars never move on screen: on star shots the camera only translates.

## As a guest scene
- A device guest: a screen or round display in the host's frame goes dark and a sweep starts on it; the camera pushes
  in until the display is the frame. Out: the picture collapses to one bright line that the next host shot opens on,
  or shrinks back into the host's display.
- Or a point in the host's frame sends out a ring that becomes the first sweep; out, a last ping draws the host's world
  back in.

## Hard rules
- On screen only readings from `facts.md`; one title per video.
- Ground, horizon and base of a large object stay in frame; no floating models.
- Text ≥ 40 px, nothing off screen, one accent meaning.

## Pitfalls
- Too dark to read: rim the subject and lift exposure on reading shots.
- A sweep passing right in front of the lens blows out the frame: fade it near the camera.
- Tiny stars flicker: keep them a little over a pixel and below the glow threshold.

## Kit
Kit: coming (templates/styles/radar-sweep/kit/).
