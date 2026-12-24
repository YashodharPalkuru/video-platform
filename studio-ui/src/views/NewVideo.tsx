/**
 * New video: say what it should explain, check the name, start. What it is made with (template, format, style, host,
 * voice, music) comes from the channel and is changed inside the video, so nothing here has to be decided first.
 * From an idea (#/_new-video/<channel>/<idea>) it goes straight to the name.
 */
import {useEffect, useRef, useState} from 'react';
import type {ChannelSettings, SeriesSummary, TemplateSummary, VideoName} from '../../../src/studio/api-types';
import {seriesSlug, slugify} from '../../../src/studio/naming';
import {choiceTitles} from '../../../src/templates/choices';
import {channelChoices, layered} from '../../../src/templates/defaults';
import {api} from '../api';
import {errText, useStudio} from '../App';
import {Composer} from '../parts/Composer';
import {useLibrary} from '../parts/Decides';
import {agentOf, leadNote, MODEL_OPTIONS, modelLabel} from '../parts/models';
import {PageHead} from '../parts/Page';
import {useUploads} from '../parts/uploads';
import {go, href} from '../route';

const STARTERS = ['How does a dam hold back a lake?', "Why don't skyscrapers snap in the wind?", 'How does a submarine sink on purpose?'];
/** The owner's words waiting for a name: Claude proposes a title and a folder name, the owner edits and starts. */
type Pending = {text: string; name: VideoName | null; slugEdited?: boolean; idea?: string};

export function NewVideo({channel, idea}: {channel: string; idea?: string}) {
  const {ws, toast, reload, title} = useStudio();
  const ch = ws?.channels.find((c) => c.id === channel);
  const lib = useLibrary(channel);
  const [settings, setSettings] = useState<ChannelSettings | null>(null);
  const [templates, setTemplates] = useState<TemplateSummary[]>([]);
  const [series, setSeries] = useState<SeriesSummary[]>([]);
  const [inSeries, setInSeries] = useState('');
  const [newSeries, setNewSeries] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [notes, setNotes] = useState('');
  const [lead, setLead] = useState('');
  const [pending, setPending] = useState<Pending | null>(null);
  const [starting, setStarting] = useState(false);
  const uploads = useUploads(channel, '_new');
  useEffect(() => {
    title('New video');
    api.settings(channel).then(setSettings, () => setSettings(null));
    api.series(channel).then((r) => setSeries(r.series), () => setSeries([]));
    api.templates().then((r) => setTemplates(r.templates), () => setTemplates([]));
  }, [channel, title]);
  /** A series' next episode follows the template its latest episode used; any other video, the channel's. */
  const last = inSeries ? (ch?.videos ?? []).filter((v) => v.series?.id === inSeries && v.template).sort((a, b) => (b.series?.episode ?? 0) - (a.series?.episode ?? 0))[0]?.template : undefined;
  const template = templates.find((t) => t.id === (last ?? settings?.models.defaults?.template));

  const propose = async (t: string, from?: {idea: string; series?: string; title: string}) => {
    if (from) setInSeries(from.series ?? '');
    const sr = from ? from.series : inSeries;
    setPending({text: t, name: null, ...(from ? {idea: from.idea} : {})});
    try {
      let n = await api.nameVideo(channel, t, notes.trim() || undefined, sr || undefined);
      // Without Claude the name falls back to the words sent: for an idea, that is its title, not the whole pitch.
      if (from && !n.fromClaude) {
        const x = series.find((y) => y.id === n.series);
        n = {...n, title: from.title, slug: (x && n.episode ? seriesSlug(x.code, n.episode, from.title) : slugify(from.title, 6)) || n.slug};
      }
      setPending((p) => (p && p.text === t ? {...p, name: n} : p));
    } catch (e) { setPending(null); if (!from) setText(t); toast(errText(e), true); }
  };
  const asked = useRef('');
  useEffect(() => {
    if (!idea || asked.current === idea) return;
    asked.current = idea;
    api.ideas(channel).then((v) => {
      const i = v.ideas.find((x) => x.id === idea);
      if (i) void propose(i.start, {idea: i.id, title: i.title, ...(i.series ? {series: i.series.id} : {})});
      else toast('That idea is gone: a new scout replaced it.', true);
    }, (e) => toast(errText(e), true));
  }, [idea, channel]); // eslint-disable-line react-hooks/exhaustive-deps
  const start = async () => {
    if (!pending?.name) return;
    setStarting(true);
    try {
      const n = pending.name;
      const r = await api.newVideo(channel, pending.text, notes.trim() || undefined, {title: n.title.trim(), slug: n.slug.trim(), ...(n.series ? {series: n.series, episode: n.episode} : {}), ...(last ? {template: last} : {}), ...(pending.idea ? {idea: pending.idea} : {}), ...(lead ? {lead} : {}), ...(uploads.ids.length ? {files: uploads.ids} : {})});
      uploads.sent();
      if (r.warning) toast(r.warning, true);
      reload();
      go({channel, slug: r.slug});
    } catch (e) { toast(errText(e), true); } finally { setStarting(false); }
  };
  const back = () => { if (pending?.idea) return go({page: 'ideas', channel}); if (pending) setText(pending.text); setPending(null); };
  const addSeries = async () => {
    const t = newSeries?.trim();
    if (!t) return;
    try { const x = await api.newSeries(channel, t); setSeries((s) => [...s, x]); setInSeries(x.id); setNewSeries(null); toast(`Series "${x.title}" made: its bible is series/${x.id}/bible.md`); } catch (e) { toast(errText(e), true); }
  };
  const leads = lead || settings?.models.chat || '';
  const with_ = settings && lib ? choiceTitles(layered({template: template?.choices, channel: channelChoices({style: settings.models.style ?? undefined, voice: settings.models.voice, defaults: settings.models.defaults ?? undefined}), lib}).choices, lib)
    .filter((x) => ['format', 'style', 'host', 'voice'].includes(x.key)).map((x) => x.title) : null;
  const seriesOf = (n: VideoName) => series.find((x) => x.id === n.series);

  return (
    <main className="page narrow">
      <PageHead title="New video" about="Say what it should explain. I name it, start on the facts and the story, and stop when a choice needs your eye." />
      {ws?.claude && !ws.claude.available && agentOf(leads || 'account') === 'claude' ? <p className="failed">Claude Code is not set up on this computer yet. <a href={href({page: 'settings', section: 'accounts', channel})}>Open Settings</a>.</p> : null}
      {pending ? (
        <section className="panel" aria-live="polite" aria-label="Name this video">
          <h2>Name this video</h2>
          {!pending.name ? <span className="muted"><span className="dot live" /> Claude is naming it…</span> : (<>
            <div className="field">
              <label htmlFor="vtitle">Title</label>
              <input id="vtitle" className="input" value={pending.name.title} onChange={(e) => {
                // The folder name follows the title until the owner types their own.
                const n = pending.name!, t = e.target.value, sr = seriesOf(n);
                const slug = pending.slugEdited ? n.slug : (sr && n.episode ? seriesSlug(sr.code, n.episode, t) : slugify(t, 6)) || n.slug;
                setPending({...pending, name: {...n, title: t, slug}});
              }} />
            </div>
            <div className="field">
              <label htmlFor="vslug">Folder name <span className="muted">(fixed after the first render)</span></label>
              <input id="vslug" className="input code" value={pending.name.slug} spellCheck={false} autoCapitalize="off"
                onChange={(e) => setPending({...pending, slugEdited: true, name: {...pending.name!, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, '-')}})} />
            </div>
            {pending.name.series ? <span className="muted">Episode {pending.name.episode} of {seriesOf(pending.name)?.title ?? pending.name.series}</span> : null}
            {uploads.ids.length ? <span className="muted">With {uploads.items.filter((x) => x.up).map((x) => x.name).join(', ')}</span> : null}
            {!pending.name.fromClaude ? <span className="muted">The lead could not name it, so the name comes from your words. Edit it if you like.</span> : null}
            <div className="row">
              <button className="btn inv" disabled={starting || !pending.name.title.trim() || !/^[a-z0-9][a-z0-9-]*$/.test(pending.name.slug)} onClick={() => void start()}>{starting ? 'Starting…' : 'Start the video'}</button>
              <button className="btn ghost" disabled={starting} onClick={back}>Back</button>
            </div>
          </>)}
        </section>
      ) : (<>
        <Composer placeholder="Why don't jet engine turbine blades melt?" onSend={(t) => propose(t)} autoFocus value={text} onValue={setText} uploads={uploads} needsWords />
        {text ? null : <div className="sugg">{STARTERS.map((s) => <button key={s} onClick={() => setText(s)}>{s}</button>)}</div>}
      </>)}
      <section className="new-opts" aria-label="Options">
        <div className="kv"><label htmlFor="series">Series</label>
          {newSeries !== null ? (
            <form className="row" onSubmit={(e) => { e.preventDefault(); void addSeries(); }}>
              <input className="input" aria-label="New series name" placeholder="AI, from the name to now" autoFocus value={newSeries} onChange={(e) => setNewSeries(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setNewSeries(null); }} />
              <button className="btn sm inv" disabled={!newSeries.trim()}>Create</button><button type="button" className="btn sm ghost" onClick={() => setNewSeries(null)}>Cancel</button>
            </form>
          ) : (
            <select id="series" className="pill" value={inSeries} disabled={!!pending} onChange={(e) => (e.target.value === '+' ? setNewSeries('') : setInSeries(e.target.value))}>
              <option value="">None, a single video</option>
              {series.map((x) => <option key={x.id} value={x.id}>{x.title}, episode {x.next}</option>)}
              <option value="+">New series…</option>
            </select>)}
        </div>
        <div className="kv"><span className="two">Made with<span className="muted">{with_ ? `${template ? `${template.title} template: ` : ''}${with_.join(', ')}` : 'Reading the channel…'}</span></span>
          <a href={href({page: 'settings', section: 'defaults', channel})}>Change the defaults</a></div>
        <p className="muted">Inside the video I open the library on the templates, styles and formats that suit it, with previews to pick from.</p>
        <details>
          <summary>More options</summary>
          <div className="kv"><label className="two" htmlFor="lead">Lead<span className="muted">{leadNote(leads) || 'Who makes this video with you, kept once it starts'}</span></label>
            <select id="lead" className="pill" value={lead} disabled={!!pending} onChange={(e) => setLead(e.target.value)}>
              <option value="">{settings ? `Channel's (${modelLabel(settings.models.chat)})` : "Channel's"}</option>
              {MODEL_OPTIONS.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
            </select></div>
          <div className="field"><label htmlFor="notes">Instructions for this video</label>
            <textarea id="notes" className="notes" rows={3} value={notes} disabled={!!pending} onChange={(e) => setNotes(e.target.value)} placeholder="Start from the real thing and zoom inside. Keep it under 90 seconds." /></div>
        </details>
      </section>
    </main>
  );
}
