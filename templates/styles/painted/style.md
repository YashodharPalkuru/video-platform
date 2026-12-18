# Style: painted pictures

The platform's default explainer: pick a look (Look step), paint one image per shot (Images step, then the image
board), and the build moves the camera over each picture with the labels and overlays on top. Optional 3D or comic
scenes for some shots, when the channel has a scenes project.

## Motion
- Slow and even: one move per shot, eased in and out, at most 0.08 of the frame a second (the punchline push is the
  one exception). Stop zooming where the brushwork still reads.
- A label lands only after the move settles and stays for at least `feel.hold` seconds. Labels ≥ 40 px, on a quiet
  part of the picture, one new label per beat.

## Signatures
- `slow-push`: whole picture to the named detail; the label lands after the move.
- `two-pictures`: two paintings at one scale, a divider, one label each, held.
- `reveal-by-light`: the picture starts dimmed; light grows over the detail as it is named.
- `wide-pan`: one wide painting panned at an even pace from the cause to the effect.

## Preview
Not made yet: it needs one public-domain painting downloaded with the owner's OK. When added, record here the
painting, artist, date, source URL and licence, and render a 5 s slow push into `previews/`.
