# Style: App Walkthrough (screen-walkthrough)

It looks like a screen recording of a real app, but every window, menu and button is redrawn as code, so the camera
can glide anywhere and text stays sharp at any zoom. Two actors share the screen: the cursor is the user, and a
chunky pixel mascot is the software doing its work (it runs along rows it reads, stomps the button it tests). Claude
writes it as Remotion code. It works as a whole walkthrough video for tech channels, or as a guest scene when an
explainer needs to show a real screen. No generated images.

## Order
Topic → Facts (the product's docs: every button, mode and shortcut) → Story → Shots → Voice → Soundtrack →
**Scenes** → Build → Review → Audit → Publish.
As a guest: mark the shot `"style": "screen-walkthrough"` with an intent, then Voice → Scenes → Build.

## Scenes, act by act
1. Collect the real UI: names, labels, menus, shortcuts and light or dark theme, from the product's own docs. Write
   coherent demo content (real-looking data, code, test output); no placeholder text.
2. Build the window as layout code, then plan the camera path through it: one continuous take per chapter, cuts only
   under chapter pills.
3. Design the mascot on a coarse square-pixel grid in one colour no UI element uses; plan which element it stands on in
   each beat.
4. Draw three stills (full window, a push on the caret, the spotlight on a result) and show them first.
5. Give every shot `"scene": "screen-walkthrough-<shot id>"`, one file per act; render act one, show, then the rest.

## Kit
Kit: coming (templates/styles/screen-walkthrough/kit/)

## The look
- The app window floats on a calm desktop wallpaper with a soft shadow. The product's own colours and type rule.
- The mascot and its props (a pencil, a "!", sparkles, dust) are hard-edged big pixels: a low-resolution sprite in a
  sharp world. That contrast is the look.
- Overlays are few and quiet: a chapter pill, a keystroke display, frosted caption pills at the bottom. One accent at
  most, taken from the product.
- Depth only to guide attention: soften the pane that does not matter, darken the edges for a spotlight. Never soften
  text the viewer must read.
- Any title is part of the UI (a window title, an empty-state heading, a notification).
- For Telugu or Hindi videos, captions use Noto Sans Telugu / Noto Sans Devanagari; the product's UI stays in the
  language it really ships in.

## Motion rules
- The UI animates only the way the real product does.
- The cursor moves on smooth eased paths, pushes slightly on click, never jumps.
- The mascot moves stepped on its pixel grid: crouch, stretch, tuck, squash and dust on landing; it breathes on the
  beat and blinks now and then; its eyes look at what matters.
- Every mascot action causes a real change in the UI; every user action is a cursor move, click or keystroke shown.
- Motion blur only on whips.

## Hard rules
- Nothing on screen that the product does not really have. If it is not in the docs, it is not in the video.
- Caption pills and labels at least 40 px, never over the element being discussed, never under the mascot.
- The mascot stands only on the top edges of real elements, never over text to be read.
- Zoom never shows past the edge of the screen.
- No hands or fingers: the cursor is the user.

## Pitfalls
- The mascot drifting off its element: measure the element's position each frame, never hand-place it.
- A keypress sound on a product name masks the word: shift effects off the start of spoken words.
- The voice mispronouncing the product's name: test spellings before recording.
- Blur on a scaled layer smears the pixel sprite: blur only an unscaled wrapper, only on whips.
