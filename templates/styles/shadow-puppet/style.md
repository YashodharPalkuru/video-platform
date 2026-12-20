# Style: Shadow Puppet

For myths, legends and folk tales told the way a village puppeteer tells them: jointed leather puppets dyed in strong colours, glowing on a lamp-lit cloth screen, their words on the dark band below. Every shot is a code scene from the design-studio style library (video-core/styles, style `shadow-puppet`), so the explainer skips the Look and Images steps.

## Essence, and what it is not
- translucent dyed leather puppets glowing on a lit cloth.
- rows of punched holes in crowns, jewellery and borders that let pure light through.
- joints on pins (shoulder, elbow, hip) worked by thin rods whose shadows run out of frame.
- depth as drama: pulled towards the lamp a puppet grows huge and soft.
- words on the dark band under the screen, never on the picture.
- It is not Silhouette Beat (solid black figures against a blazing sky, music-video rhythm) and not Painted (painted light and people): Shadow Puppet is a theatre of coloured, jointed, punched leather on a cloth screen.

## Order
Topic → Facts → Story → Shots → Voice → Soundtrack → Scenes → Build → Review → Audit → Publish. No Look or Images step: every shot is a puppet scene. The Story step casts at most three puppets per scene and gives each line a speaker, because two-face shows the speaker's name on the band.

## The look
- Finish: A warm oil-lamp hot spot on cloth falling to deep red at the edges, a faint cloth weave, a soft vignette and a little grain; the lamp flickers all the time.
- Colour roles (one meaning each):
  - ground (#2a0d07): the dark proscenium and the band where words live.
  - ground2 (#4a1a0c): the screen's dark edges.
  - ink (#fbe6bd): spoken lines on the band.
  - mute (#c08a5c): the band's punched border pattern.
  - fill (#ffd98a): the lamp-lit cloth.
  - accent (#f0a93a) means one thing only: the speaker's name or the scene's title on the band. Nothing else uses it.
- Text sizes at 1080p (reading text at least 40 px): titles on the band 56-64 px, spoken lines 44-50 px, captions 40 px; credits may be smaller.
- Hero subject: a named hero, giant or sage puppet about 600-700 px tall, pressed sharp on the cloth.

## Motion
- Camera moves run continuously at an even rate (zooms at a log rate), never stop-start; no move faster than feel.maxSpeed (0.1 of the frame a second).
- A key reading or lock-on holds at least 1.5 s before the next move.
- Numbers: moves run at most 0.1 of the frame a second; a line holds 2 s; the frame never sits still (lamp flicker, rod sway); a gesture settles in 0.3-0.5 s; shots run 5-7 s.
- Puppets, their limbs, the scenery pieces and the lamp light move; the screen and the band never move.

## Camera
Each intent in style.json "camera" says what the move expresses and gives a number or a limit.
- Framing: puppets stand on the bottom of the screen and fill 60-80% of its height; the band takes the bottom 17% of the frame.
- Transitions: lamp-dim (the lamp dims to near dark and rises again on the next scene); walk-off (the puppet walks out of the screen and the next scene's puppet walks in from the other side); depth-swap (the current puppet pulls back to blur while the next presses forward to sharp in the same place). Never a default fade.

## Sound
- Sync: a wooden clack when a puppet lands on the cloth, rod taps on gestures, a big drum hit on the slam.
- Mix: the voice on top; music 12 dB under the voice; about -14 LUFS.
- Silence: 0.5 s of quiet before the biggest hit, with only the ambience under it.

## Library scenes
Drawn by design-studio (video-core/styles, style `shadow-puppet`), never in video-platform. One scene per signature: lamp-up, two-face, shadow-grow, long-road. Each takes the shared scene props (title, sub, items, values, label, palette, at, pace); the timed recipe for each is its signature's "how" in style.json.

## Demo film
- The prince and the giant: a prince sets out, faces the giant, the giant rises, and the long road through forest, river and temple. 23.75 s, rendered with sound to demo/shadow-puppet.mp4 from the kit's ShowcaseStyleDemo. It spends every signature, in order.
- The look review is scored on its frames; the style stays draft until the review is 8 or more.

| # | Time | Shot | Camera | Signature |
|---|---|---|---|---|
| 1 | 0-6 s | the lamp catches; the prince comes from the blur and blesses; "The prince sets out" | locked | lamp-up |
| 2 | 5.3-11.8 s | the prince and the giant trade three lines | locked | two-face |
| 3 | 11.2-17.2 s | the giant rises from the lamp and slams onto the cloth | locked, slam | shadow-grow |
| 4 | 16.75-23.75 s | the prince walks past the forest, the river and the temple | locked, scenery slides | long-road |

## As a guest scene
A myth or legend told inside another style's video (a festival's story, an origin tale). It enters through lamp-in or cloth-frame and stays at most 30% of the runtime.

## Hard rules
- Labels and on-screen text at least 40 px (credits may be smaller); meaningful lines at least 6 px.
- The hero fills at least a quarter of the frame; nothing important off screen.
- One accent colour with one meaning.
- Puppets always glow (multiplied over the lit cloth) and carry punched holes.
- All words on the band below the screen.
- At most three puppets on the screen at once.

## Pitfalls
- Opaque flat shapes: puppets must glow (multiply over the lit screen) and carry punched holes, or they read as cut paper.
- Words on the screen itself: all text goes on the dark band below.
- Smooth floating motion: puppets move on rods, so limbs swing on pins with a little overshoot, never glide.
- A dead lamp: the screen light always flickers slightly; a steady gradient looks like a slide.
- Too many puppets: more than three at once turns the screen into clutter.
- Realistic faces: keep the craft's profile head with one big almond eye.
