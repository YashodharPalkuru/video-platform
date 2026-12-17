/** Start page: what should the next video explain? One message starts a video; Claude takes it from there. */
import {useEffect, useState} from 'react';
import type {ChannelSettings, SeriesSummary, TemplateSummary, VideoName, VideoSummary} from '../../../src/studio/api-types';
import {api} from '../api';
import {errText, useStudio} from '../App';
import {Composer, modelName} from '../parts/Composer';
import {go, href} from '../route';
import {ago} from '../format';
import {seriesSlug, slugify} from '../../../src/studio/naming';

const STARTERS = ['How does a dam hold back a lake?', "Why don't skyscrapers snap in the wind?", 'How does a submarine sink on purpose?'];

export function Start({channel}: {channel: string}) {
  const {ws, toast, reload, title} = useStudio();
  const ch = ws?.channels.find((c) => c.id === channel);
  const [settings, setSettings] = useState<ChannelSettings | null>(null);
  const [notes, setNotes] = useState('');
  const [text, setText] = useState('');
  const [series, setSeries] = useState<SeriesSummary[]>([]);
  const [inSeries, setInSeries] = useState('');
  const [templates, setTemplates] = useState<TemplateSummary[]>([]);
  const [tpl, setTpl] = useState('');
  useEffect(() => { api.templates().then((r) => setTemplates(r.templates), () => setTemplates([])); }, []);
  // a series' next episode starts from the template its latest episode used
  const pickSeries = (id: string) => {
    setInSeries(id);
    const last = (ch?.videos ?? []).filter((v) => v.series?.id === id && v.template).sort((a, b) => (b.series?.episode ?? 0) - (a.series?.episode ?? 0))[0];
    if (last?.template && templates.some((t) => t.id === last.template)) setTpl(last.template);
  };
  // The owner's message waiting for its name: Claude proposes a title and folder name, the owner edits and starts.
  const [pending, setPending] = useState<{text: string; name: VideoName | null; slugEdited?: boolean} | null>(null);
  const [starting, setStarting] = useState(false);
  useEffect(() => { title(undefined); api.settings(channel).then(setSettings, () => setSettings(null)); api.series(channel).then((r) => setSeries(r.series), () => setSeries([])); }, [channel, title]);
  const propose = async (t: string) => {
    setPending({text: t, name: null});
    try { const n = await api.nameVideo(channel, t, notes.trim() || undefined, inSeries || undefined); setPending((p) => (p && p.text === t ? {text: t, name: n} : p)); }
    catch (e) { setPending(null); setText(t); toast(errText(e), true); }
  };
  const start = async () => {
    if (!pending?.name) return;
    setStarting(true);
    try {
      const n = pending.name;
      const r = await api.newVideo(channel, pending.text, notes.trim() || undefined, {title: n.title.trim(), slug: n.slug.trim(), ...(n.series ? {series: n.series, episode: n.episode} : {}), ...(tpl ? {template: tpl} : {})});
      if (r.warning) toast(r.warning, true);
      reload();
      go({channel, slug: r.slug});
    } catch (e) { toast(errText(e), true); } finally { setStarting(false); }
  };
  const back = () => { if (pending) setText(pending.text); setPending(null); };
  const [newSeries, setNewSeries] = useState<string | null>(null);
  const addSeries = async () => {
    const t = newSeries?.trim();
    if (!t) return;
    try { const x = await api.newSeries(channel, t); setSeries((s) => [...s, x]); setInSeries(x.id); setNewSeries(null); toast(`Series "${x.title}" made: its bible is series/${x.id}/bible.md`); } catch (e) { toast(errText(e), true); }
  };
  const videos = (ch?.videos ?? []).filter((v) => !v.dropped);
  return (
    <main className="start">
      <div className="start-in">
        <div className="hero">
          <span className="mono">{ch?.name ?? channel} · new video</span>
          <h1>What should the next video explain?</h1>
          <p>Say it in your own words. I do the research and the busy work, and stop whenever a choice needs your eye.</p>
        </div>
        {ws?.claude && !ws.claude.available ? <p className="failed">Claude Code is not set up on this computer yet. <a href={href({page: 'setup', channel})}>Open Setup</a>.</p> : null}
        {ch ? (
          <div className="row" style={{gap: 8, alignItems: 'center', flexWrap: 'wrap'}}>
            <label className="mono" htmlFor="series">Series</label>
            <select id="series" className="pill" value={inSeries} disabled={!!pending} onChange={(e) => (e.target.value === '+' ? setNewSeries('') : pickSeries(e.target.value))}>
              <option value="">None (a single video)</option>
              {series.map((x) => <option key={x.id} value={x.id}>{x.title} · episode {x.next}</option>)}
              <option value="+">New series…</option>
            </select>
            <label className="mono" htmlFor="tpl" style={{marginLeft: 12}}>Template</label>
            <select id="tpl" className="pill" value={tpl} disabled={!!pending} onChange={(e) => (e.target.value === '+' ? go({page: 'templates', template: '_new'}) : setTpl(e.target.value))}>
              <option value="">None</option>
              {templates.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
              <option value="+">New template…</option>
            </select>
            {newSeries !== null ? (<>
              <input className="input" aria-label="New series name" placeholder="AI, from the name to now" autoFocus value={newSeries} style={{width: 260}}
                onChange={(e) => setNewSeries(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void addSeries(); if (e.key === 'Escape') setNewSeries(null); }} />
              <button className="btn sm inv" disabled={!newSeries.trim()} onClick={() => void addSeries()}>Create</button>
              <button className="btn sm ghost" onClick={() => setNewSeries(null)}>Cancel</button>
            </>) : null}
          </div>
        ) : null}
        {pending ? (
          <div className="panel" aria-live="polite">
            <span className="mono">Name this video</span>
            {!pending.name ? <span className="muted">Claude is naming it…</span> : (<>
              <div className="field">
                <label className="mono sm" htmlFor="vtitle">Title</label>
                <input id="vtitle" className="input" value={pending.name.title} onChange={(e) => {
                  // The folder name follows the title until the owner types their own.
                  const n = pending.name!, t = e.target.value, sr = series.find((x) => x.id === n.series);
                  const slug = pending.slugEdited ? n.slug : (sr && n.episode ? seriesSlug(sr.code, n.episode, t) : slugify(t, 6)) || n.slug;
                  setPending({...pending, name: {...n, title: t, slug}});
                }} />
              </div>
              <div className="field">
                <label className="mono sm" htmlFor="vslug">Folder name · videos/…, fixed after the first render</label>
                <input id="vslug" className="input" style={{fontFamily: "'Space Mono', ui-monospace, monospace", fontSize: 14}} value={pending.name.slug} spellCheck={false} autoCapitalize="off"
                  onChange={(e) => setPending({...pending, slugEdited: true, name: {...pending.name!, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, '-')}})} />
              </div>
              {pending.name.series ? <span className="muted">Episode {pending.name.episode} of {series.find((x) => x.id === pending.name!.series)?.title ?? pending.name.series}</span> : null}
              {!pending.name.fromClaude ? <span className="muted">Claude could not name it, so the name comes from your words. Edit it if you like.</span> : null}
              <div className="row">
                <button className="btn sm inv" disabled={starting || !pending.name.title.trim() || !/^[a-z0-9][a-z0-9-]*$/.test(pending.name.slug)} onClick={() => void start()}>{starting ? 'Starting…' : 'Start the video'}</button>
                <button className="btn sm ghost" disabled={starting} onClick={back}>Back</button>
              </div>
            </>)}
          </div>
        ) : (
          <Composer placeholder="Why don't jet engine turbine blades melt?" onSend={propose} model={modelName(settings?.models.chat)} autoFocus value={text} onValue={setText} />
        )}
        <div className="group">
          <label className="mono" htmlFor="notes">Instructions for this video (optional)</label>
          <textarea id="notes" className="notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)}
            placeholder="Adults who like how things work. Start from the real thing and zoom inside. Keep it under 90 seconds." />
        </div>
        <div className="group">
          <span className="mono">Or start from one of these</span>
          <div className="sugg">
            {STARTERS.map((s) => <button key={s} onClick={() => setText(s)}>{s}</button>)}
            <button onClick={() => void propose('Suggest three topics for this channel that would make great explainers.')}>Suggest topics for my channel</button>
          </div>
        </div>
        {videos.length ? (
          <div className="recent">
            <span className="mono">Recent</span>
            {videos.slice(0, 12).map((v) => <Row key={v.slug} channel={channel} v={v} />)}
          </div>
        ) : null}
      </div>
    </main>
  );
}

const Row = ({channel, v}: {channel: string; v: VideoSummary}) => (
  <a href={href({channel, slug: v.slug})}>
    <span>{v.title}{v.series ? <span className="muted"> · {v.series.title}{v.series.episode ? `, ep ${v.series.episode}` : ''}</span> : null}</span>
    <span className="st">
      {v.waiting ? <><span className="dot red" /><span>Waiting for you{v.now ? ` · ${v.now.toLowerCase()}` : ''}</span></>
        : v.busy ? <><span className="dot live" /><span>Claude is working</span></>
        : v.published ? <span>Published</span>
        : <span>{v.now ? `Next: ${v.now}` : 'Done'} · {ago(v.updated)}</span>}
    </span>
  </a>
);
