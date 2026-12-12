/** The writing brief for one asset kind, printed from the style numbers so the rules live in one place. Pure. */
import {DOT_R} from './parts';
import type {AssetKind, KindStyle} from './style';

export function brief(kind: AssetKind, s: KindStyle): string {
  const [W, H] = s.box;
  const fills = s.fills === 'none' ? 'No fills at all.' : s.fills === 'dots' ? `No fills, except small dots: \`<circle r="2" fill="currentColor"/>\` with r ≤ ${s.dotRadius} (drawn at r ${DOT_R}).` : 'Filled shapes are allowed; prefer outlines.';
  return `# Line-art ${kind} brief

Write one SVG file. It is checked and normalised by \`vp asset check\`; fix every ERROR it prints.

## Canvas
- \`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" fill="none" stroke="currentColor" stroke-width="${s.stroke}" stroke-linecap="round" stroke-linejoin="round">\`
- Geometry stays inside the live area: x ${s.live}–${W - s.live}, y ${s.live}–${H - s.live}. Strokes must not touch the edge.
- ${kind === 'icon' ? `Fill the live area: the object's longest side spans most of ${W - 2 * s.live} units, centred.` : 'Leave clear gaps where the scene will place labels (text is not allowed in the file).'}

## Strokes
- One weight: stroke ${s.stroke} at this grid (do not set stroke-width on shapes). Round caps and joins.
- ${fills}
- Accent: at most ${s.maxAccent} part${s.maxAccent === 1 ? '' : 's'} with \`class="accent"\`: the one thing the eye should land on (what the narration is about). No other colours.
- Allowed elements: path, line, polyline, polygon, circle, ellipse, rect, g (transform allowed). Not allowed: text, image, use, defs, gradients, opacity, dashes, masks, clips.

## Drawing
- Draw the real object, simplified: its silhouette plus the one or two features that identify it. ${s.maxParts} parts at most; each path ≤ ${s.maxPathCommands} commands.
- Details smaller than ${s.minDetail} units vanish at small sizes: drop them or use a dot.
- Parts draw in file order in video (stroke by stroke): order them outline first, then inner detail, accent last.
- Own work only: never trace or copy another icon set, logo or brand product shape.

## Example (icon, 48 grid)
\`\`\`svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
  <title>Kettle</title>
  <path d="M 12 40 H 36 L 33 18 H 15 Z"/>
  <path d="M 15 18 C 16 11 32 11 33 18"/>
  <path d="M 33 24 L 41 18"/>
  <circle cx="24" cy="9" r="2" fill="currentColor"/>
  <path class="accent" d="M 19 32 H 29"/>
</svg>
\`\`\`
`;
}
