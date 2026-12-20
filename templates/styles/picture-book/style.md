# Style: Picture Book (picture-book)

A children's storybook that moves. Every frame is a page painted in soft watercolour and wax crayon on cotton paper:
rounded, big-eyed characters walk with a bob, things pop in with a soft squash, and one short sentence a page is set
big and round enough for a five-year-old to follow. Scenes change by turning the page.

It is **hybrid**: the characters are generated pictures (crayon-and-watercolour cut-outs, PNG with transparency), and
everything else (paper, sky, hills, trees, sun, moon, flowers, fruit, the book itself and all words) is drawn in code
by the design-studio style library (`video-core/styles/picture-book.tsx`) with paper-grain, wet-edge and crayon-tooth
filters. The Look step is skipped (the look is fixed by this style); the Images step makes the character pictures.

## Essence, and what it is not
- Essence: a children's picture book that moves: every frame is a page painted in soft watercolour and wax crayon on
  cotton paper, rounded big-eyed characters act slowly with a bob and a squash, words are set big and round for a
  five-year-old, and a page turns between scenes.
- The traits that make one frame read as this style: visible cotton-paper grain over the whole page; washes with wobbly
  wet edges and darker dried rims; brown wax-crayon outlines that skip on the paper tooth; a friendly character with big
  eyes at a third or more of the frame height; one short sentence in round bold type with a paper halo.
- It is not **Painted pictures** (oil-painted, realistic, a slow camera over one canvas, grown-up labels): here the
  paint is thin and childlike, the characters are cartoon children and animals, and the words are part of the page.
- It is not **Cartoon History** (cut-paper puppets on twos, a printed map, comic panels): here nothing is cut paper,
  motion is smooth and slow, and the stage is a landscape page, never a map.
- It is not flat vector kids' clip-art: a shape with a clean, even edge and no paper under it is a failure of this style.

## Order
Topic → Facts → Story → Shots → **Images** (character pictures) → Voice → Soundtrack → **Scenes** → Build → Review →
Audit → Publish. The story is written as pages: one short sentence a page, 4-6 s a page.

## Images: the characters
- A small cast, at most three characters a video: the girl (about six, red-ribboned plaits, a yellow frock with small
  flowers) and her baby elephant are the defaults; a channel may make its own.
- First a reference sheet per character, then one picture per pose the story needs, each from the reference with the
  same description. The library scenes take them as `images` in this order: [0] the girl walking right, [1] the girl
  looking up with her hands raised, [2] the girl sitting cross-legged counting on her fingers, [3] the baby elephant
  walking right. A missing picture is drawn in code in the same pose (simpler, for drafts only).
- Prompt rules: "children's picture-book illustration, wax crayon and soft watercolour on textured paper, rounded
  friendly shapes, big expressive eyes, warm daylight colours, full figure, feet at the bottom, isolated on a plain
  background, no text". Cut out the background and keep transparency.
- The image tool is the channel's `explainer.images` (codex or agy); plan the set first (for example "one reference
  sheet and 4 poses, 5 images").

## The look
- Finish: cotton paper with a raking-light grain over the whole page and faint warm blots in the sizing; every shape is
  a watercolour wash whose edge wobbles, whose pigment mottles and whose rim dries darker; outlines are brown wax crayon
  about 7 px that skips where the paper tooth is high; grass and hill shade get crayon hatching over the wash. The
  generated characters are painted in the same media, so they sit in the page, with a soft wash shadow at their feet.
- Colour roles (one meaning each):
  - paper (#f7eedb): the page itself, the ground of every frame.
  - shade (#e6d6b4): paper in shadow: the page stack, the gutter, the table under the book.
  - ink (#4b3326): brown wax crayon: every outline and every word.
  - page (#fffaf0): the whitest paper: end-papers and the halo behind words so they read over any wash.
  - sky (#a8d4ee): the day sky wash, paler toward the horizon.
  - grass (#b6d77a): meadows, paths' edges and hills, with darker crayon hatching for shade.
  - sun (#f7c948): sunlight, stars and warm yellow things; the sun's crayon rays.
  - dusk (#8c78b8): the evening sky, between deep blue at the top and peach at the horizon.
  - pencil (#9a8670): soft secondary marks: page edges, small print, credits.
  - accent (#d9412f) means one thing only: the word or number the child learns on this page (the red word in a sentence,
    the numerals when counting). Nothing else is this red; ribbons and flowers are a softer coral.
- Text sizes at 1080p (reading text at least 40 px; this style sets 56 px as its floor): the page sentence 92-112 px,
  titles 112 px, sub-lines 58 px, counting numerals 110 px, number words 92 px (76 px in Telugu), credits 40 px.
  Round bold type (Alegreya Sans 700; Noto Sans Telugu / Devanagari for Indic text, no letter spacing), ink brown with
  an 18% paper halo, one sentence a page, at most two lines.
- Hero subject: the girl with the red-ribboned plaits (and her baby elephant), painted pictures, standing 60-70% of the
  frame height in every scene she is in, a quarter of the frame or more where it matters.

## Motion
- Camera moves run continuously at an even rate (zooms eased), never stop-start; no move faster than 0.1 of the frame
  a second (most under 0.06).
- A key reading holds at least 2 s before the next move.
- Numbers: walking bobs 1.6 steps a second, 12 px high; pop-ins take 0.55 s with about 10% overshoot and a 22% squash;
  words rise 0.16 s apart over 0.5 s; a page turn takes 1.8 s; a reading holds 2 s; the frame never sits still longer
  than 5 s (a cloud drifts 6 px a second, stars twinkle); a settle takes 0.4 s; pages run 4-6 s.
- What moves: characters (bob, nod, breathe), the land past walking characters, things that pop in, the sun's rays
  turning 4 degrees a second, clouds. What never moves: the paper grain and wash texture relative to its shape (no
  boiling lines), and the words once they have landed.

## Camera
Each intent in style.json "camera" says what the move expresses and gives a number or a limit.
- Framing: a character stands 60-70% of the frame height with feet on the lower fifth; the sentence lives in the sky
  or on plain paper in the top fifth (or the bottom band when counting); nothing important within 80 px of the edge.
- Transitions: the page turn (1.8 s over the spine with a soft cast shadow), the wash bloom (1 s, the next sky colour
  spreading from the centre with darker rims), and closing the book at the end. Never a default fade, a whip or a crash.

## Sound
- Sync: a paper rustle as each page passes the spine; a soft wooden pop on each pop-in; a xylophone note rising one
  step per count, landing with each numeral; a tiny chime per star; a gentle swish as each sentence rises.
- Mix: the voice on top, slow and warm; music 14 dB under the voice, about -14 LUFS; on wordless pages music may rise
  to 8 dB under.
- Silence: 0.6 s of near silence (only birds or crickets) before the big reveal, so the moon or rainbow arrives on one
  soft chime.

## Library scenes
Drawn by design-studio (`video-core/styles/picture-book.tsx`), never in video-platform. Props: `title`, `sub`,
`label`, `items`, `values`, `images` (order above), `palette`, `pace`. Wrap the word to learn in `*stars*` to print
it in the accent.
- `page-turn` (5.5 s): the book on the table; the first page shows a small painted spot (the elephant) and `label`
  ("Once upon a time..."); 0.6-2.4 s the page turns; 2.35 s `title` rises word by word; 2.3-5.5 s the girl walks onto
  the right page; 3.4 s `sub` rises; 3.6-6 s an eased push to 110%.
- `walk-together` (6 s): the girl and the elephant walk in step while the land scrolls past in four layers; 0.5 s
  `title` rises at the top.
- `wonder` (5.5 s): the girl on a hill at dusk; 0.2-3.4 s the moon rises behind the hills with a 50 px tilt; stars pop
  from 1.2 s; 2.9 s `title` ("Look up! The *moon*!") rises; holds to the end.
- `count-together` (6 s): the girl sits counting on her fingers; mangoes pop in 0.7 s apart from 1.0 s with a red
  numeral under each; the number word (`items`) changes below; 4.4 s the total (`items[n-1]` + `label`) rises and
  holds. `values[0]` sets how many (1-5).

## Demo film
- A 45 s film on one hero: the girl with the red-ribboned plaits and her baby elephant, on a walk to see the moon rise,
  counting mangoes on the way. It spends every signature, in order. Rendered to demo/picture-book.mp4 by design-studio.
- The look review is scored on its frames; the style stays draft until it is built and the review is 8 or more.

| # | Time | Shot | Camera | Signature |
|---|---|---|---|---|
| 1 | 0-6 s | The book on the table opens: "Once upon a time...", the page turns, "The Little Elephant" rises as the girl walks on | locked, then eased push to 110% over 2.4 s | page-turn |
| 2 | 6-12 s | The girl and the elephant walk to the mango tree, "Meena and Gajju go for a walk." | pan, near layer 150 px a second | walk-together |
| 3 | 12-13.8 s | Page turn to the meadow | locked (the page moves) | - |
| 4 | 13.8-20 s | Under the tree she counts the mangoes, one to five, "Five mangoes!" | locked | count-together |
| 5 | 20-26 s | They walk on as the light turns gold, the land scrolls on | pan, 150 px a second | walk-together |
| 6 | 26-27.8 s | Wash bloom from day to dusk | locked | - |
| 7 | 27.8-34 s | On the hill the moon rises: "Look up! The moon!" | tilt up 50 px over 5 s | wonder |
| 8 | 34-40 s | A quiet page: the pair sit under the moon, fireflies glow | drift under 1% | wonder (breath) |
| 9 | 40-45 s | The book closes on the table: "The End" | locked, then pull to 95% | page-turn |

## As a guest scene
For one storybook moment inside another style's video (a fable told inside an explainer, a counting break in a kids'
video), 5-10 s. In: the host's last frame shrinks onto the right page of an open book lying on a table and the page
turns to the story spread (book-on-the-table), or a watercolour wash blooms over the host frame (wash-in). Out: the page
turns back to plain paper or dries to paper colour and the host's next shot rises out of it. The characters and the
accent red never stay in host shots.

## Hard rules
- Labels and on-screen text at least 40 px (this style's words at least 56 px; credits may be smaller); meaningful
  lines 8-12 px, never thinner than 6 (crayon outlines 8-9 px).
- The hero fills at least a quarter of the frame where it matters; nothing off screen: feet, words and numerals stay
  80 px inside the frame.
- One accent colour with one meaning: red is the word or number to learn.
- Camera moves continuous at an even rate, no move faster than 0.1 of the frame a second; a key reading holds 2 s or
  more; no whips, crashes or shakes.
- One short sentence a page, one language a page; Telugu and Hindi in Noto Sans Telugu / Devanagari with no letter
  spacing; numerals in Western digits unless the channel uses Telugu numerals.
- Nothing frightening: no villains with teeth, no darkness without a light in it, no loud hits.
- Every shape is painted (wash with a wet edge) and outlined in crayon on paper; no flat vector fills.

## Pitfalls
- Flat vector shapes with clean edges read as clip-art: paint every shape as a wash with a wet, darker rim and outline
  it in crayon.
- Fast moves and snappy cuts frighten small children: keep every move under 0.1 of the frame a second and turn pages
  instead of cutting.
- Too many words on a page: one short sentence, at least 56 px, at most one word in red.
- Red used for decoration blurs what the child is learning: keep the accent for the word or number to learn only.
- Characters that change between pages: make every pose from one reference sheet with the same description.
- Words over a busy part of the picture: set them in the sky or on plain paper, with the paper halo behind them.
