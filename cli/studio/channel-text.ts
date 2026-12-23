/** Editing a channel's instructions file (CLAUDE.md). */
/** Puts `body` under "## How this channel explains" in a CLAUDE.md, replacing what was there. */
export const withSection = (md: string, body: string, heading = '## How this channel explains') => {
  body = body.replace(/^#{1,2} /gm, '### ');  // its own headings sit one level under the section
  const i = md.indexOf(heading);
  if (i < 0) return `${md.trimEnd()}\n\n${heading}\n\n${body.trim()}\n`;
  const rest = md.slice(i + heading.length);
  const next = rest.search(/\n## /);
  return `${md.slice(0, i)}${heading}\n\n${body.trim()}\n${next >= 0 ? rest.slice(next) : ''}`;
};
