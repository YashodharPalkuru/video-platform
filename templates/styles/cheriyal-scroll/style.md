# Style: Cheriyal Scroll

For village tales, myths and local legends told panel by panel like a painted scroll: flat inked figures with big eyes on a hot vermilion ground sown with white flowers, and the words written on cream cartouches in the flowered borders. Every shot is a code scene from the design-studio style library (video-core/styles, style `cheriyal-scroll`), so the explainer skips the Look and Images steps.

## Essence, and what it is not
- flat colour figures inside firm black outlines.
- big almond eyes and patterned cloth (dots, stripes).
- hot vermilion ground sown with small white five-dot flowers.
- panels stacked down a scroll and parted by navy leaf-and-petal borders.
- words on cream cartouches inside the borders.
- It is not History Comic (comic panels, speech, engraved maps) and not Painted (painted light and texture): Cheriyal Scroll is a flat folk-painted scroll read panel by panel.

## Order
Topic → Facts → Story → Shots → Voice → Soundtrack → Scenes → Build → Review → Audit → Publish. No Look or Images step: every shot is a scroll scene. The Story step writes one line per panel (at most about 8 words), because each panel carries one cartouche.

## The look
- Finish: Paper texture over flat paint, a soft warm light from the top left, a gentle vignette and very light grain, so the scroll reads as painted cloth.
- Colour roles (one meaning each):
  - ground (#d23a22): the vermilion ground of every panel.
  - ground2 (#1d2f5a): the navy borders and night skies.
  - ink (#1b1410): every outline and the cartouche words.
  - mute (#8a2a18): shadowed red, the cartouche inner line.
  - fill (#f2b632): yellow gold for crowns, jewellery and border petals.
  - accent (#f6e7c1) means one thing only: the cream cartouche, where the words are. Nothing else uses it.
- Text sizes at 1080p (reading text at least 40 px): cartouche titles 48-58 px, cartouche lines 28-32 px for the small sub line only under a title, captions 40 px; credits may be smaller.
- Hero subject: the tale's main person or god, painted at least a third of the panel height (a farmer, a village goddess, a king).

## Motion
- Camera moves run continuously at an even rate (zooms at a log rate), never stop-start; no move faster than feel.maxSpeed (0.08 of the frame a second).
- A key reading or lock-on holds at least 1.5 s before the next move.
- Numbers: moves run at most 0.08 of the frame a second; a cartouche holds 2 s; the frame never sits still (birds, trees, a lean); a slide takes 0.75 s; shots run 5-7 s.
- Figures step, raise a hand or turn their head; trees sway; the camera slides down the scroll; the ground and borders never move.

## Camera
Each intent in style.json "camera" says what the move expresses and gives a number or a limit.
- Framing: figures stand on a green ground line about 70% down the panel; the border with its cartouche takes the bottom 15% of the frame.
- Transitions: scroll-slide (the camera slides down the scroll past a flowered border to the next panel); unroll (a new scroll unrolls from its rod for a new tale or chapter); border-wipe (a border band slides across the frame and the next panel is behind it). Never a default fade.

## Sound
- Sync: a paper rustle on each slide, a rod knock when the scroll opens, small bells on each step of a procession.
- Mix: the voice on top; music 12 dB under the voice; about -14 LUFS.
- Silence: 0.4 s of quiet before the biggest hit, with only the ambience under it.

## Library scenes
Drawn by design-studio (video-core/styles, style `cheriyal-scroll`), never in video-platform. One scene per signature: scroll-unroll, panel-to-panel, procession, framed-one. Each takes the shared scene props (title, sub, items, values, label, palette, at, pace); the timed recipe for each is its signature's "how" in style.json.

## Demo film
- The well of the thieves: thieves come at night, the farmer hears them and tricks them, the whole village gathers at the shrine, and the village goddess is honoured. 23.25 s, rendered with sound to demo/cheriyal-scroll.mp4 from the kit's ShowcaseStyleDemo. It spends every signature, in order.
- The look review is scored on its frames; the style stays draft until the review is 8 or more.

| # | Time | Shot | Camera | Signature |
|---|---|---|---|---|
| 1 | 0-5.5 s | the scroll opens on the village, "The well of the thieves" | locked, unroll | scroll-unroll |
| 2 | 4.8-11.8 s | painted panels: the village draws water, the king hears of the thieves, the thieves are driven out | tilt down the scroll | panel-to-panel |
| 3 | 11.2-17.7 s | five villagers walk to the shrine, counted | locked | procession |
| 4 | 17.25-23.25 s | the keeper of the village framed in a flowering arch | slow lean in | framed-one |

## As a guest scene
A folk tale or local legend inside another style's video (a festival's story, a place's legend). It enters through scroll-in or border-carry and stays at most 30% of the runtime.

## Hard rules
- Labels and on-screen text at least 40 px (credits may be smaller); meaningful lines at least 6 px.
- The hero fills at least a quarter of the frame; nothing important off screen.
- One accent colour with one meaning.
- Flat colour inside black outlines; no shading or gradients on figures.
- The red ground is always sown with white flowers.
- Words only on cream cartouches in the borders.

## Pitfalls
- Shaded or gradient figures: Cheriyal colour is flat inside black outlines.
- Empty red: the ground is always sown with small white flowers or it reads as a plain red slide.
- Words on the picture: words live on the cream cartouches in the borders.
- Fast cuts: the scroll slides from panel to panel; it never cuts inside a tale.
- Small figures: the main figure is at least a third of the panel height.
- Real photos or 3D: everything is painted flat.
