/**
 * Templates: reusable recipes for a kind of video (format, look, voice, music, pacing, structure, rules), shared by
 * every channel in the workspace. Review one, edit it, write a new one with Claude (from your words, a style guide or
 * another template), or draft one from a finished video. New video lets you pick one.
 */
import {useEffect, useState} from 'react';
import type {LibraryView, Template, TemplateSummary, ToolJob} from '../../../src/studio/api-types';
import {api} from '../api';
import {errText, useStudio} from '../App';
import {go, href} from '../route';
import {choiceTitles, choicesFrom, decides, writeChoices} from '../../../src/templates/choices';
import {Decides, useLibrary} from '../parts/Decides';
import {Markdown} from '../parts/Markdown';
import {Icon} from '../icons';

export function Templates({id, from, example, defaultChannel}: {id?: string; from?: {channel: string; slug: string}; example?: {channel: string; style: string}; defaultChannel?: string}) {
  const {toast, title, ws} = useStudio();
  const [list, setList] = useState<TemplateSummary[] | null>(null);
  const lib = useLibrary(defaultChannel);
  const load = () => api.templates().then((r) => setList(r.templates), (e) => toast(errText(e), true));
  useEffect(() => { title('Templates'); void load(); }, [title]);
  const remote = !!ws?.client?.remote;
  return (
    <main className="page wide">
      <div className="row" style={{justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12}}>
        <div style={{display: 'flex', flexDirection: 'column', gap: 8}}>
          <h1>Templates</h1>
          <p className="muted" style={{margin: 0, maxWidth: 640}}>A template decides a video's format, style, guests, host, voice and music at the start, so nobody asks you again. Pick one on New video; you can change any line for that one video.</p>
        </div>
        {!remote && !id?.startsWith('_') && !list?.length ? <a className="btn sm inv" href={href({page: 'templates', template: '_new'})}><Icon name="plus" size={14} /> New template</a> : null}
      </div>
      {id === '_new' || id === '_from' || id === '_example' ? <NewTemplate from={id === '_from' ? from : undefined} example={id === '_example' ? example : undefined} channel={defaultChannel} onSaved={(t) => { void load(); go({page: 'templates', template: t.id}); }} />
        : id ? <TemplateView id={id} channel={defaultChannel} remote={remote} onSaved={() => void load()} />
        : !list ? <div className="empty">Loading…</div>
        : !list.length ? <div className="panel"><b>No templates yet.</b><span className="muted">Make one three ways: talk it through with Claude, give it an example video, or open a finished video you like and press <b>Make a template from this video</b>.</span></div>
        : <div className="tpl-grid">{list.map((t) => <Card key={t.id} t={t} lib={lib} />)}
          {remote ? null : <a className="tpl-card tpl-new" href={href({page: 'templates', template: '_new'})}><Icon name="plus" size={20} /><b>New template</b>
            <span className="muted" style={{fontSize: 14}}>Talk it through with Claude, give it an example video, or open a finished video and use ⋯ › Make a template.</span></a>}</div>}
    </main>
  );
}

const Card = ({t, lib}: {t: TemplateSummary; lib: LibraryView | null}) => (
  <a className="tpl-card" href={href({page: 'templates', template: t.id})}>
    <div className="tpl-pics">{t.previews.length ? t.previews.slice(0, 4).map((p) => <img key={p} src={api.templateFile(t.id, p)} alt="" loading="lazy" />) : t.poster ? <img className="one" src={api.styleFile(t.poster.style, t.poster.file)} alt="" loading="lazy" /> : <span className="muted">No previews</span>}</div>
    <b>{t.title}</b>
    <span className="muted" style={{fontSize: 14}}>{t.summary}</span>
    {lib && decides(t.choices) ? <dl className="tpl-has">{choiceTitles(t.choices, lib).filter((x) => x.key !== 'music').map((x) => <div key={x.key}><dt className="mono sm">{x.name}</dt><dd>{x.title}</dd></div>)}</dl> : null}
    {t.from ? <span className="mono sm">{t.from.charAt(0).toUpperCase() + t.from.slice(1)}</span> : null}
  </a>
);

function TemplateView({id, channel, remote, onSaved}: {id: string; channel?: string; remote: boolean; onSaved: () => void}) {
  const {toast} = useStudio();
  const [t, setT] = useState<Template | null>(null);
  const [edit, setEdit] = useState<string | null>(null);
  const lib = useLibrary(channel);
  useEffect(() => { setT(null); setEdit(null); api.template(id).then(setT, (e) => toast(errText(e), true)); }, [id, toast]);
  if (!t) return <div className="empty">Loading…</div>;
  const save = async () => { try { setT(await api.saveTemplate(id, edit!)); setEdit(null); toast('Saved'); onSaved(); } catch (e) { toast(errText(e), true); } };
  const change = async (k: string, v: string | null) => { try { setT(await api.saveTemplate(id, writeChoices(t.text, choicesFrom({[k]: v})))); toast(t.shipped ? 'Saved as your own copy' : 'Saved'); onSaved(); } catch (e) { toast(errText(e), true); } };
  return (
    <div className="panel">
      <div className="row" style={{justifyContent: 'space-between', flexWrap: 'wrap', gap: 8}}>
        <a className="mono sm" href={href({page: 'templates'})}>← All templates</a>
        {!remote && edit === null ? <button className="btn sm" onClick={() => setEdit(t.text)}>Edit</button> : null}
      </div>
      {t.previews.length ? <div className="tpl-pics big">{t.previews.map((p) => <img key={p} src={api.templateFile(t.id, p)} alt="" />)}</div> : null}
      {edit === null && lib ? (<>
        <h2 style={{margin: 0}}>What it decides</h2>
        {decides(t.choices) ? null : <p className="muted" style={{margin: 0}}>This template is prose only, so every pick is still asked. Set a line and it is taken from then on.</p>}
        <Decides choices={t.choices} lib={lib} wide disabled={remote} onChange={(k, v) => void change(k, v)} />
      </>) : null}
      {edit === null ? <div className="md"><Markdown text={t.text.replace(/^---\n[\s\S]*?\n---\n?/, '')} /></div> : (<>
        <textarea className="notes" style={{minHeight: 480, fontFamily: "'Space Mono', ui-monospace, monospace", fontSize: 13}} value={edit} onChange={(e) => setEdit(e.target.value)} />
        <div className="row"><button className="btn sm inv" onClick={() => void save()}>Save</button><button className="btn sm ghost" onClick={() => setEdit(null)}>Cancel</button></div>
      </>)}
      <span className="mono sm">{t.shipped ? 'The platform\'s template: a change makes your own copy' : `templates/${t.id}/template.md`}</span>
    </div>
  );
}

type Mode = 'talk' | 'example' | 'video';
type Msg = {role: 'you' | 'claude'; text: string};

/** The three ways to a template; each ends in the same editor, where the owner reviews and saves. */
function NewTemplate({from, example, channel, onSaved}: {from?: {channel: string; slug: string}; example?: {channel: string; style: string}; channel?: string; onSaved: (t: Template) => void}) {
  const {toast, ws} = useStudio();
  const [mode, setMode] = useState<Mode>(from ? 'video' : example ? 'example' : 'talk');
  const [text, setText] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [source, setSource] = useState<{channel: string; slug: string} | undefined>(from);
  const draftVideo = async (v: {channel: string; slug: string}) => {
    setSource(v); setBusy('Claude is reading the video: your chat and picks, story, shots, look, voice and music (a minute or two)…');
    try { setText((await api.draftTemplate({video: v})).text); } catch (e) { toast(errText(e), true); } finally { setBusy(null); }
  };
  const draftExample = async (e: {channel: string; style: string}) => {
    setSource(undefined); setBusy('Claude is looking at the example video\'s frames, words and pace (a minute or two)…');
    try { setText((await api.draftTemplate({example: e})).text); } catch (x) { toast(errText(x), true); } finally { setBusy(null); }
  };
  useEffect(() => { if (from) void draftVideo(from); else if (example) void draftExample(example); }, [from?.channel, from?.slug, example?.channel, example?.style]);
  const save = async () => { setBusy('Saving…'); try { onSaved(await api.newTemplate(text!, source)); toast('Template saved'); } catch (e) { toast(errText(e), true); } finally { setBusy(null); } };
  return (
    <div className="panel">
      <a className="mono sm" href={href({page: 'templates'})}>← All templates</a>
      <h2>New template</h2>
      {text === null ? (<>
        <div className="tpl-modes" role="tablist">
          {([['talk', 'Talk it through', 'Claude asks a few questions at a time, then writes it'], ['example', 'From an example video', 'A link or a file: Claude works out how it was made'], ['video', 'From one of your videos', 'Claude reads its chat, picks and files']] as const).map(([m, t, d]) => (
            <button key={m} role="tab" aria-selected={mode === m} className={`tpl-mode${mode === m ? ' on' : ''}`} disabled={!!busy} onClick={() => setMode(m)}><b>{t}</b><span className="muted">{d}</span></button>
          ))}
        </div>
        {busy ? <span className="muted"><span className="dot live" /> {busy}</span>
          : mode === 'talk' ? <Talk onTemplate={setText} />
          : mode === 'example' ? <Example channel={channel ?? ws?.channels[0]?.id} onStudied={(e) => void draftExample(e)} />
          : <PickVideo onPick={(v) => void draftVideo(v)} />}
      </>) : (<>
        <p className="muted" style={{margin: 0}}>Review it and change anything. It is saved only when you press Save.</p>
        <textarea className="notes" style={{minHeight: 480, fontFamily: "'Space Mono', ui-monospace, monospace", fontSize: 13}} value={text} onChange={(e) => setText(e.target.value)} />
        <div className="row"><button className="btn sm inv" disabled={!!busy || !text.trim()} onClick={() => void save()}>Save template</button><button className="btn sm ghost" disabled={!!busy} onClick={() => setText(null)}>Start over</button></div>
      </>)}
    </div>
  );
}

/** 3. By conversation. Claude answers with questions until it has enough, then the template. */
function Talk({onTemplate}: {onTemplate: (t: string) => void}) {
  const {toast} = useStudio();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [draft, setDraft] = useState('');
  const [thinking, setThinking] = useState(false);
  const [base, setBase] = useState('');
  const [list, setList] = useState<TemplateSummary[]>([]);
  useEffect(() => { api.templates().then((r) => setList(r.templates), () => {}); }, []);
  const send = async (text: string) => {
    const next: Msg[] = [...msgs, {role: 'you', text}];
    setMsgs(next); setDraft(''); setThinking(true);
    try {
      const r = await api.talkTemplate(next, base ? {template: base} : undefined);
      setMsgs([...next, {role: 'claude', text: r.reply}]);
      if (r.template) onTemplate(r.template);
    } catch (e) { toast(errText(e), true); setMsgs(msgs); setDraft(text); } finally { setThinking(false); }
  };
  return (
    <div style={{display: 'flex', flexDirection: 'column', gap: 12}}>
      {!msgs.length ? (
        <div className="row" style={{gap: 8, flexWrap: 'wrap', alignItems: 'center'}}>
          <label className="mono sm" htmlFor="tbase">Start from</label>
          <select id="tbase" className="pill" value={base} onChange={(e) => setBase(e.target.value)}>
            <option value="">Nothing</option>
            {list.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
          </select>
        </div>
      ) : null}
      {msgs.map((m, i) => <div key={i} className={`tpl-msg ${m.role}`}><Markdown text={m.text} /></div>)}
      {thinking ? <span className="muted"><span className="dot live" /> Claude is thinking…</span> : null}
      <textarea className="notes" rows={3} value={draft} disabled={thinking} onChange={(e) => setDraft(e.target.value)}
        placeholder={msgs.length ? 'Answer, or say "write it"' : 'What kind of video is it? Who is it for, how long, how should it look and sound?'}
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && draft.trim()) void send(draft.trim()); }} />
      <div className="row">
        <button className="btn sm inv" disabled={thinking || !draft.trim()} onClick={() => void send(draft.trim())}>Send</button>
        {msgs.length ? <button className="btn sm ghost" disabled={thinking} onClick={() => void send('That is enough: write the template now, with defaults for anything I did not answer.')}>Write it now</button> : null}
      </div>
    </div>
  );
}

/** 2. From an example video: the studio studies it (frames, transcript, pace), then Claude drafts the template. */
function Example({channel, onStudied}: {channel?: string; onStudied: (e: {channel: string; style: string}) => void}) {
  const {toast} = useStudio();
  const [url, setUrl] = useState('');
  const [up, setUp] = useState<number | null>(null);
  const [job, setJob] = useState<ToolJob | null>(null);
  const [sid, setSid] = useState('');
  useEffect(() => {
    if (!job || !channel || job.status === 'done' || job.status === 'failed' || job.status === 'stopped') return;
    const t = setInterval(() => {
      api.panels(channel).then((x) => {
        const j = x.jobs.find((y) => y.id === job.id);
        if (!j) return;
        setJob(j);
        if (j.status === 'done') onStudied({channel, style: sid});
      }, () => {});
    }, 3000);
    return () => clearInterval(t);
  }, [job?.id, job?.status, channel, sid]);
  if (!channel) return <span className="muted">Make a channel first: the example is studied in it.</span>;
  const go = async (f: (id: string) => Promise<{job: ToolJob}>) => {
    const id = `example-${Date.now().toString(36)}`;
    setSid(id);
    try { setJob((await f(id)).job); } catch (e) { toast(errText(e), true); }
  };
  if (job) return (
    <div style={{display: 'flex', flexDirection: 'column', gap: 6}}>
      <span className="muted"><span className={`dot${job.status === 'running' || job.status === 'queued' ? ' live' : job.status === 'failed' ? ' red' : ''}`} /> Studying the video: {job.status === 'failed' ? `failed: ${job.log.at(-1) ?? ''}` : job.log.at(-1) ?? 'starting…'}</span>
      {job.status === 'failed' ? <div><button className="btn sm" onClick={() => setJob(null)}>Try another</button></div> : <span className="muted" style={{fontSize: 13}}>It downloads the video (720p at most), makes contact sheets, takes the words from its captions or Whisper and measures the pace. The video file is deleted afterwards. Then Claude drafts the template.</span>}
    </div>
  );
  return (
    <div style={{display: 'flex', flexDirection: 'column', gap: 10}}>
      <div className="row" style={{gap: 8, flexWrap: 'wrap'}}>
        <input className="input" style={{flex: '1 1 260px'}} placeholder="A YouTube, Instagram, TikTok, X or Vimeo link" value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Example video link" />
        <button className="btn sm inv" disabled={!/^https?:\/\//.test(url.trim())} onClick={() => void go((id) => api.studyVideo(channel, url.trim(), id))}>Study it</button>
        <label className={`btn sm${up !== null ? ' busy' : ''}`} aria-disabled={up !== null}>
          {up !== null ? `Uploading ${Math.round(up * 100)}%` : 'Upload a video'}
          <input type="file" accept="video/*,.mkv" className="sr" disabled={up !== null} onChange={(e) => {
            const f = e.target.files?.[0]; e.target.value = '';
            if (!f) return;
            setUp(0);
            void go((id) => api.uploadStyleVideo(channel, f, setUp, id)).finally(() => setUp(null));
          }} />
        </label>
      </div>
      <span className="muted" style={{fontSize: 13}}>Claude works out how it was made: format, shots, look, narration and pace, music and structure. It borrows techniques and never the creator's characters, logo, music or name.</span>
    </div>
  );
}

/** 1. From one of your finished videos. */
function PickVideo({onPick}: {onPick: (v: {channel: string; slug: string}) => void}) {
  const {ws} = useStudio();
  const vids = (ws?.channels ?? []).flatMap((c) => c.videos.map((v) => ({channel: c.id, channelName: c.name, ...v})));
  if (!vids.length) return <span className="muted">No videos yet.</span>;
  return (
    <div className="recent" style={{paddingTop: 0, borderTop: 0}}>
      {vids.map((v) => (
        <a key={`${v.channel}/${v.slug}`} href="#" onClick={(e) => { e.preventDefault(); onPick({channel: v.channel, slug: v.slug}); }}>
          <span>{v.title}<span className="muted"> · {v.channelName}</span></span>
          <span className="st">{v.published ? 'Published' : v.now ? `Next: ${v.now}` : 'Done'}</span>
        </a>
      ))}
    </div>
  );
}
