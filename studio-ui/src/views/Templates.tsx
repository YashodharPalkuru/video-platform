/**
 * Templates: reusable recipes for a kind of video (format, look, voice, music, pacing, structure, rules), shared by
 * every channel in the workspace. Review one, edit it, write a new one with Claude (from your words, a style guide or
 * another template), or draft one from a finished video. New video lets you pick one.
 */
import {useEffect, useState} from 'react';
import type {ChannelSettings, Template, TemplateSummary} from '../../../src/studio/api-types';
import {api} from '../api';
import {errText, useStudio} from '../App';
import {go, href} from '../route';
import {Markdown} from '../parts/Markdown';
import {Icon} from '../icons';

export function Templates({id, from}: {id?: string; from?: {channel: string; slug: string}}) {
  const {toast, title, ws} = useStudio();
  const [list, setList] = useState<TemplateSummary[] | null>(null);
  const load = () => api.templates().then((r) => setList(r.templates), (e) => toast(errText(e), true));
  useEffect(() => { title('Templates'); void load(); }, [title]);
  const remote = !!ws?.client?.remote;
  return (
    <main className="page">
      <div className="row" style={{justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 12}}>
        <div style={{display: 'flex', flexDirection: 'column', gap: 8}}>
          <h1>Templates</h1>
          <p className="muted" style={{margin: 0, maxWidth: 640}}>A template is the recipe for a kind of video: format, look, voice, music, pacing, structure and rules. Every channel here can use it, and New video lets you pick one.</p>
        </div>
        {!remote ? <a className="btn sm inv" href={href({page: 'templates', template: '_new'})}><Icon name="plus" size={14} /> New template</a> : null}
      </div>
      {id === '_new' || id === '_from' ? <NewTemplate from={id === '_from' ? from : undefined} onSaved={(t) => { void load(); go({page: 'templates', template: t.id}); }} />
        : id ? <TemplateView id={id} remote={remote} onSaved={() => void load()} />
        : !list ? <div className="empty">Loading…</div>
        : !list.length ? <div className="panel"><b>No templates yet.</b><span className="muted">Write one with Claude, or open a finished video you like and press <b>Make a template from this video</b>.</span></div>
        : <div className="tpl-grid">{list.map((t) => <Card key={t.id} t={t} />)}</div>}
    </main>
  );
}

const Card = ({t}: {t: TemplateSummary}) => (
  <a className="tpl-card" href={href({page: 'templates', template: t.id})}>
    <div className="tpl-pics">{t.previews.length ? t.previews.slice(0, 4).map((p) => <img key={p} src={api.templateFile(t.id, p)} alt="" loading="lazy" />) : <span className="muted">No previews</span>}</div>
    <b>{t.title}</b>
    <span className="muted" style={{fontSize: 14}}>{t.summary}</span>
    {t.from ? <span className="mono sm">{t.from}</span> : null}
  </a>
);

function TemplateView({id, remote, onSaved}: {id: string; remote: boolean; onSaved: () => void}) {
  const {toast} = useStudio();
  const [t, setT] = useState<Template | null>(null);
  const [edit, setEdit] = useState<string | null>(null);
  useEffect(() => { setT(null); setEdit(null); api.template(id).then(setT, (e) => toast(errText(e), true)); }, [id, toast]);
  if (!t) return <div className="empty">Loading…</div>;
  const save = async () => { try { setT(await api.saveTemplate(id, edit!)); setEdit(null); toast('Saved'); onSaved(); } catch (e) { toast(errText(e), true); } };
  return (
    <div className="panel">
      <div className="row" style={{justifyContent: 'space-between', flexWrap: 'wrap', gap: 8}}>
        <a className="mono sm" href={href({page: 'templates'})}>← All templates</a>
        {!remote && edit === null ? <button className="btn sm" onClick={() => setEdit(t.text)}>Edit</button> : null}
      </div>
      {t.previews.length ? <div className="tpl-pics big">{t.previews.map((p) => <img key={p} src={api.templateFile(t.id, p)} alt="" />)}</div> : null}
      {edit === null ? <div className="md"><Markdown text={t.text.replace(/^---\n[\s\S]*?\n---\n?/, '')} /></div> : (<>
        <textarea className="notes" style={{minHeight: 480, fontFamily: "'Space Mono', ui-monospace, monospace", fontSize: 13}} value={edit} onChange={(e) => setEdit(e.target.value)} />
        <div className="row"><button className="btn sm inv" onClick={() => void save()}>Save</button><button className="btn sm ghost" onClick={() => setEdit(null)}>Cancel</button></div>
      </>)}
      <span className="mono sm">templates/{t.id}/template.md</span>
    </div>
  );
}

function NewTemplate({from, onSaved}: {from?: {channel: string; slug: string}; onSaved: (t: Template) => void}) {
  const {toast, ws} = useStudio();
  const [brief, setBrief] = useState('');
  const [base, setBase] = useState('');
  const [list, setList] = useState<TemplateSummary[]>([]);
  const [styles, setStyles] = useState<{channel: string; id: string; title: string}[]>([]);
  const [text, setText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const video = from ? ws?.channels.find((c) => c.id === from.channel)?.videos.find((v) => v.slug === from.slug) : undefined;
  useEffect(() => {
    api.templates().then((r) => setList(r.templates), () => {});
    for (const c of ws?.channels ?? []) api.settings(c.id).then((s: ChannelSettings) => setStyles((x) => [...x.filter((y) => y.channel !== c.id), ...(s.style?.guides ?? []).map((g) => ({channel: c.id, id: g.id, title: g.title}))]), () => {});
  }, [ws?.channels.length]);
  const draft = async () => {
    setBusy(true);
    try {
      const [kind, a, b] = base.split('|');
      const r = from ? await api.draftTemplate({video: from}) : await api.draftTemplate({brief, ...(kind === 't' ? {template: a} : kind === 's' ? {channel: a, style: b} : {})});
      setText(r.text);
    } catch (e) { toast(errText(e), true); } finally { setBusy(false); }
  };
  useEffect(() => { if (from) void draft(); }, [from?.channel, from?.slug]);
  const save = async () => { setBusy(true); try { onSaved(await api.newTemplate(text!, from)); toast('Template saved'); } catch (e) { toast(errText(e), true); } finally { setBusy(false); } };
  return (
    <div className="panel">
      <a className="mono sm" href={href({page: 'templates'})}>← All templates</a>
      <h2>{from ? `A template from "${video?.title ?? from.slug}"` : 'New template'}</h2>
      {from ? <p className="muted" style={{margin: 0}}>Claude reads the whole video: your chat and every pick (and what you turned down), the story, shots, look, voice and music, and writes the recipe for making more like it. Review it, change anything, and save.</p> : text === null ? (<>
        <label className="mono sm" htmlFor="tbrief">What kind of video is it for?</label>
        <textarea id="tbrief" className="notes" rows={4} value={brief} onChange={(e) => setBrief(e.target.value)} placeholder="Comic-book explainers, 8 to 12 minutes, one hero drawn the same every time, cream paper, one red, a calm narrator. Cold open on a contradiction." />
        <div className="row" style={{gap: 8, flexWrap: 'wrap', alignItems: 'center'}}>
          <label className="mono sm" htmlFor="tbase">Start from</label>
          <select id="tbase" className="pill" value={base} onChange={(e) => setBase(e.target.value)}>
            <option value="">Nothing, just my words</option>
            {list.length ? <optgroup label="A template">{list.map((t) => <option key={t.id} value={`t|${t.id}`}>{t.title}</option>)}</optgroup> : null}
            {styles.length ? <optgroup label="An example video's style">{styles.map((s) => <option key={`${s.channel}/${s.id}`} value={`s|${s.channel}|${s.id}`}>{s.title}</option>)}</optgroup> : null}
          </select>
        </div>
        <div><button className="btn sm inv" disabled={busy || brief.trim().length < 10} onClick={() => void draft()}>{busy ? 'Claude is writing it…' : 'Write it with Claude'}</button></div>
        <span className="muted" style={{fontSize: 13}}>To learn a style from an example video first, use Setup › Learn from example videos.</span>
      </>) : null}
      {from && text === null ? <span className="muted"><span className="dot live" /> {busy ? 'Claude is reading the video and writing the template (a minute or two)…' : 'Could not draft it.'} {!busy ? <button className="btn sm" onClick={() => void draft()}>Try again</button> : null}</span> : null}
      {text !== null ? (<>
        <textarea className="notes" style={{minHeight: 480, fontFamily: "'Space Mono', ui-monospace, monospace", fontSize: 13}} value={text} onChange={(e) => setText(e.target.value)} />
        <div className="row"><button className="btn sm inv" disabled={busy || !text.trim()} onClick={() => void save()}>Save template</button><button className="btn sm ghost" disabled={busy} onClick={() => void draft()}>{busy ? 'Writing…' : 'Write it again'}</button></div>
      </>) : null}
    </div>
  );
}
