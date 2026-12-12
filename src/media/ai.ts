/**
 * AI props, non-realistic only. A prop is an illustration (engraving, sticker, flat cut-paper, blueprint line) that
 * nobody could take for a photo or footage of a real event, so it needs no YouTube synthetic-content disclosure and
 * cannot mislead. Pure: builds the prompt and checks it; generation runs wherever the channel has an image model
 * (no paid API is called from here). Record the result with `vp media add <file> --licence AI --ai <tool>`.
 */
export const AI_STYLES = {
  engraving: 'a 19th-century steel engraving, fine cross-hatching, black ink on plain off-white paper',
  sticker: 'a flat die-cut sticker illustration with a thick white border, simple shapes, two flat colours plus black',
  flat: 'a flat cut-paper illustration, three flat colours, no gradients, no shading',
  blueprint: 'a technical line drawing, thin even white lines on plain navy, no shading',
} as const;
export type AiStyle = keyof typeof AI_STYLES;

const REALISTIC = /\b(photo|photograph|photorealistic|realistic|hyper-?real|lifelike|8k|4k|dslr|cinematic|footage|news|documentary|bokeh|portrait of [A-Z][a-z]+ [A-Z][a-z]+)\b/i;

/** Prompt for one prop: the subject in the chosen style, isolated, no text, no logos, no real people. */
export function aiPrompt(subject: string, style: AiStyle = 'engraving'): string {
  return `${subject.trim()}, drawn as ${AI_STYLES[style]}. Single object centred on a plain background, generous empty margin. ` +
    'No text, letters, numbers or logos. No real, recognisable people. Not a photograph: clearly an illustration.';
}

/** Problems that would make the result realistic or unsafe to use. Empty = fine. */
export function checkAiPrompt(prompt: string): string[] {
  const out: string[] = [];
  const asked = prompt.replace(/not a photograph[^.]*\./gi, '');
  const m = asked.match(REALISTIC); if (m) out.push(`"${m[0]}" asks for a realistic image: props must be illustrations`);
  if (/\b(logo|trademark|brand)\b/i.test(prompt) && !/no (text, letters, numbers or )?logos/i.test(prompt)) out.push('mentions a logo or brand');
  return out;
}
