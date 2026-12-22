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
- Colours: the wallpaper (#2b2f3a) is the calm ground; the window is white (#ffffff) or the dark window (#1e1f24) for
  terminals; uiText (#1f2328) is the ink of the app; uiLine (#d0d7de) draws dividers and borders; glass (#f4f5f7) is the
  title bar and sidebars; the mascot orange (#ff7a1a) is the accent: it means "the software is working" and nothing
  else uses it.
- It is not a real screen recording (no captured pixels, no compression blur) and not a cartoon (no drawn hands, no
  wobble): a sharp, true app with one pixel character in it.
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
- Type sizes at 1080p: app headings 48 px; caption pills 40 px; the chapter pill 40 px; list rows and buttons are read
  only at the 1.35x push, where they are at least 40 px on screen (UI text the voice does not name is scenery).
- Caption pills and labels never over the element being discussed, never under the mascot.
- Nothing off screen: the window, its labels and the mascot stay inside the frame at every zoom.
- The mascot stands only on the top edges of real elements, never over text to be read.
- Zoom never shows past the edge of the screen.
- No hands or fingers: the cursor is the user.

## As a guest scene
Use it inside another style's video when the story needs a real screen for a few seconds: the app a viewer will
use, a setting to change, a build that runs. It comes in through screen-in (push into a device in the host frame
until the redrawn window fills it) or pixel-burst (the mascot hops in and bursts into the window), stays 4-12 s, and
leaves the same way back out to the host's next picture. Keep the host's captions; drop the chapter pill.

## Pitfalls
- The mascot drifting off its element: measure the element's position each frame, never hand-place it.
- A keypress sound on a product name masks the word: shift effects off the start of spoken words.
- The voice mispronouncing the product's name: test spellings before recording.
- Blur on a scaled layer smears the pixel sprite: blur only an unscaled wrapper, only on whips.

## Demo film

Shipping dark mode in one day, 22 s, numbered steps 1 to 4. Rendered with sound under demo/screen-walkthrough.mp4 (built from the kit's ShowcaseStyleDemo story).

- 0-5.3 s: browser-walk (mascot-runs-list): add Ship dark mode, the mascot hops down the list ticking Design, Test and Docs tasks
- 5.3-10.6 s: terminal-type (time-lapse): npm run build fast-forwards at x8, Build ready
- 10.6-16.0 s: state-takeover: the dark mode toggle grows over the settings window and folds into the preview
- 16.0-22.0 s: spotlight-freeze: Dark mode is live is sent, the clock freezes on Undo, the app dims, Sending undone
