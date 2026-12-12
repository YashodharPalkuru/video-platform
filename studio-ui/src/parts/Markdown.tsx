/** Markdown from the channel repo. Raw HTML in the file is shown as text, never run: the page can write to the repo. */
import {Marked} from 'marked';
import {useMemo} from 'react';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[c]!);
const md = new Marked({gfm: true, breaks: false, renderer: {html: ({text}) => esc(text)}});
// Links only to the web; headings start at h4 so a file's "# Title" sits under the page's own h2/h3 outline.
md.use({walkTokens: (t) => {
  if (t.type === 'link' && !/^(https?:|#|mailto:)/.test(t.href)) t.href = '#';
  if (t.type === 'heading') t.depth = Math.min(6, t.depth + 3) as typeof t.depth;
}});

export function Markdown({text}: {text: string}) {
  // Wide tables scroll sideways inside their own box: tabindex lets keyboard users scroll them too (WCAG 2.1.1).
  const html = useMemo(() => (md.parse(text, {async: false}) as string).replace(/<table>/g, '<table tabindex="0">'), [text]);
  return <div className="st-md" dangerouslySetInnerHTML={{__html: html}} />;
}
