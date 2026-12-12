/** Markdown from the channel repo. Raw HTML in the file is shown as text, never run: the page can write to the repo. */
import {Marked} from 'marked';
import {useMemo} from 'react';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[c]!);
const md = new Marked({gfm: true, breaks: false, renderer: {html: ({text}) => esc(text)}});
md.use({walkTokens: (t) => { if (t.type === 'link' && !/^(https?:|#|mailto:)/.test(t.href)) t.href = '#'; }});

export function Markdown({text}: {text: string}) {
  const html = useMemo(() => md.parse(text, {async: false}) as string, [text]);
  return <div className="st-md" dangerouslySetInnerHTML={{__html: html}} />;
}
