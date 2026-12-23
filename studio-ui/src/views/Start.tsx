/**
 * Home: Claude's ideas for the next video (scouted once a day, 8:00 by default: series due, news, numbers, comments), each one a click
 * from the naming card. Or the owner's own idea in the composer below. One message starts a video; Claude takes it from there.
 */
import {useCallback, useEffect, useRef, useState} from 'react';
import type {ChannelSettings, SeriesSummary, StyleSummary, TemplateSummary, VideoName, VideoSummary} from '../../../src/studio/api-types';
import {agentOf, leadNote, MODEL_OPTIONS, modelLabel} from '../parts/models';
import {api, type IdeaView, type IdeasView} from '../api';
import {IdeaCard, ideaTag} from '../parts/IdeaCard';
import {errText, useStudio} from '../App';
import {decides} from '../../../src/templates/choices';
import {Decides, useLibrary, withChanges, type Changes} from '../parts/Decides';
import {forVideo} from '../parts/StylePicks';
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
  const [tpl, setTplId] = useState('');
  // What the template decides, and what the owner changed for this one video.
  const lib = useLibrary(channel);
  const [mine, setMine] = useState<Changes>({});
  const setTpl = (id: string) => { setTplId(id); setMine({}); };
  const chosen = templates.find((t) => t.id === tpl), decided = chosen && decides(chosen.choices) ? chosen : undefined;
  // Who leads this video: the channel's (Setup) unless picked here. Kept for the whole video once it starts.
  const [lead, setLead] = useState('');
  // The style this video is drawn in: the channel's main one unless picked here; 'suggest' = the lead offers some.
  const [style, setStyle] = useState('');
  const [styles, setStyles] = useState<StyleSummary[]>([]);
  useEffect(() => { api.styles().then((r) => setStyles(forVideo(r.styles)), () => setStyles([])); }, []);
  useEffect(() => { api.templates().then((r) => setTemplates(r.templates), () => setTemplates([])); }, []);
  // a series' next episode starts from the template its latest episode used
  const pickSeries = (id: string) => {
    setInSeries(id);
    const last = (ch?.videos ?? []).filter((v) => v.series?.id === id && v.template).sort((a, b) => (b.series?.episode ?? 0) - (a.series?.episode ?? 0))[0];
    if (last?.template && templates.some((t) => t.id === last.template)) setTpl(last.template);
  };
  // The owner's message waiting for its name: Claude proposes a title and folder name, the owner edits and starts.
  const [pending, setPending] = useState<{text: string; name: VideoName | null; slugEdited?: boolean; idea?: string} | null>(null);
  const [ideas, setIdeas] = useState<IdeasView | null>(null);
  const [show, setShow] = useState<'new' | 'saved' | 'dropped'>('new');
  const [acting, setActing] = useState(false);
  const loadIdeas = useCallback(() => api.ideas(channel).then(setIdeas, () => setIdeas(null)), [channel]);
  useEffect(() => { setShow('new'); void loadIdeas(); }, [loadIdeas]);
  // While a scout runs (Scout now, or a run time), look again every few seconds.
  useEffect(() => { if (!ideas?.running) return; const t = setInterval(() => void loadIdeas(), 5000); return () => clearInterval(t); }, [ideas?.running, loadIdeas]);
  const nameRef = useRef<HTMLDivElement>(null);
  const [starting, setStarting] = useState(false);
  useEffect(() => { title(undefined); api.settings(channel).then(setSettings, () => setSettings(null)); api.series(channel).then((r) => setSeries(r.series), () => setSeries([])); }, [channel, title]);
  const propose = async (t: string, from?: {idea: string; series?: string; title?: string}) => {
    const sr = from ? from.series ?? '' : inSeries;
    if (from) { if (sr) pickSeries(sr); else setInSeries(''); }
    setPending({text: t, name: null, ...(from ? {idea: from.idea} : {})});
    setTimeout(() => nameRef.current?.scrollIntoView({behavior: 'smooth', block: 'center'}), 50);
    try {
      let n = await api.nameVideo(channel, t, notes.trim() || undefined, sr || undefined);
      // Without Claude the name falls back to the words sent: for an idea, that is its title, not the whole pitch.
      if (from?.title && !n.fromClaude) {
        const x = series.find((y) => y.id === n.series);
        n = {...n, title: from.title, slug: (x && n.episode ? seriesSlug(x.code, n.episode, from.title) : slugify(from.title, 6)) || n.slug};
      }
      setPending((p) => (p && p.text === t ? {...p, name: n} : p));
    }
    catch (e) { setPending(null); if (!from) setText(t); toast(errText(e), true); }
  };
  const startIdea = (i: IdeaView) => void propose(i.start, {idea: i.id, title: i.title, ...(i.series ? {series: i.series.id} : {})});
  // "Start video" on the Talk it through page comes back here with the idea to start.
  useEffect(() => {
    if (!ideas) return;
    const id = sessionStorage.getItem('vp-start-idea'); if (!id) return;
    sessionStorage.removeItem('vp-start-idea');
    const i = ideas.ideas.find((x) => x.id === id); if (i) startIdea(i);
  }, [ideas]); // eslint-disable-line react-hooks/exhaustive-deps
  const act = async (i: IdeaView, action: 'save' | 'unsave' | 'drop' | 'restore', reason?: string) => {
    setActing(true);
    try {
      setIdeas(await api.ideaAction(channel, i.id, action, reason));
      if (action === 'drop') toast(`Dropped${reason ? `: ${reason}` : ''}. The next scout reads this; Dropped can restore it.`);
    } catch (e) { toast(errText(e), true); } finally { setActing(false); }
  };
  const scoutNow = async () => {
    try { setIdeas(await api.scoutIdeas(channel)); toast('Scouting ideas: this takes a few minutes. You can keep working.'); } catch (e) { toast(errText(e), true); }
  };
  const start = async () => {
    if (!pending?.name) return;
    setStarting(true);
    try {
      const n = pending.name;
      const r = await api.newVideo(channel, pending.text, notes.trim() || undefined, {title: n.title.trim(), slug: n.slug.trim(), ...(n.series ? {series: n.series, episode: n.episode} : {}), ...(tpl ? {template: tpl} : {}), ...(decided ? {choices: mine} : style ? {style} : {}), ...(pending.idea ? {idea: pending.idea} : {}), ...(lead ? {lead} : {})});
      if (r.warning) toast(r.warning, true);
      reload();
      go({channel, slug: r.slug});
    } catch (e) { toast(errText(e), true); } finally { setStarting(false); }
  };
  const back = () => { if (pending && !pending.idea) setText(pending.text); setPending(null); };
  const [newSeries, setNewSeries] = useState<string | null>(null);
  const addSeries = async () => {
    const t = newSeries?.trim();
    if (!t) return;
    try { const x = await api.newSeries(channel, t); setSeries((s) => [...s, x]); setInSeries(x.id); setNewSeries(null); toast(`Series "${x.title}" made: its bible is series/${x.id}/bible.md`); } catch (e) { toast(errText(e), true); }
  };
  const narrator = lib?.voices.find((v) => v.from === 'narrator');
  const mainStyle = settings?.models.style?.main;
  const videos = (ch?.videos ?? []).filter((v) => !v.dropped);
  const all = ideas?.ideas ?? [];
  const waiting = all.filter((i) => i.status === 'new');
  const saved = all.filter((i) => i.status === 'saved');
  const dropped = all.filter((i) => i.status === 'dropped');
  const list = show === 'saved' ? saved : show === 'dropped' ? dropped : waiting;
  const seriesTitle = (id: string) => ideas?.series.find((x) => x.id === id)?.title ?? series.find((x) => x.id === id)?.title;
  const dueOf = (id: string) => { const d = ideas?.series.find((x) => x.id === id)?.dueAt; return d ? new Date(d).toLocaleDateString(undefined, {day: 'numeric', month: 'short'}) : undefined; };
  const time = (iso: string) => new Date(iso).toLocaleTimeString(undefined, {hour: 'numeric', minute: '2-digit'});
  const status = [ch?.name ?? channel, 'ideas', ideas?.last ? `${ideas.last.ok ? 'scouted' : 'last scout failed'} ${time(ideas.last.at)}` : 'not scouted yet', ideas?.next ? `next ${time(ideas.next)}` : 'scout off'].join(' · ');
  const NUM = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];
  const withIdeas = !!ideas && (waiting.length > 0 || saved.length > 0 || !!ideas.last || ideas.running);
  const heading = show === 'saved' ? `${NUM[saved.length] ?? saved.length} saved idea${saved.length === 1 ? '' : 's'}`
    : show === 'dropped' ? `${NUM[dropped.length] ?? dropped.length} dropped idea${dropped.length === 1 ? '' : 's'}`
    : waiting.length ? `${NUM[waiting.length] ?? waiting.length} idea${waiting.length === 1 ? '' : 's'} for the next video`
    : ideas?.running ? 'Looking for ideas…' : 'What should the next video explain?';
  const toggle = (v: 'saved' | 'dropped') => setShow(show === v ? 'new' : v);
  return (
    <main className="start">
      <div className="start-in">
        <div className="hero">
          <span className="mono">{withIdeas ? status : `${ch?.name ?? channel} · new video`}</span>
          <h1>{withIdeas ? heading : 'What should the next video explain?'}</h1>
          <p>{withIdeas
            ? (show === 'dropped' ? 'The next scout reads why you dropped these and stays away from them. Restore one to bring it back.'
              : 'From your series, your numbers and this week\'s news. Start one, talk it through with me, or say your own below.')
            : 'Say it in your own words, or let me scout ideas from your series, your numbers and the news. I stop whenever a choice needs your eye.'}</p>
          {ideas ? (
            <div className="row" style={{gap: 8}}>
              <button className="btn sm" disabled={ideas.running} onClick={() => void scoutNow()}>{ideas.running ? 'Scouting…' : 'Scout now'}</button>
              {saved.length || show === 'saved' ? <button className="btn sm ghost" aria-pressed={show === 'saved'} onClick={() => toggle('saved')}>Saved ({saved.length})</button> : null}
              {dropped.length || show === 'dropped' ? <button className="btn sm ghost" aria-pressed={show === 'dropped'} onClick={() => toggle('dropped')}>Dropped ({dropped.length})</button> : null}
              {show !== 'new' ? <button className="btn sm ghost" onClick={() => setShow('new')}>Back to new ideas</button> : null}
            </div>
          ) : null}
        </div>
        {ideas?.running ? <div className="scouting" role="status"><span className="dot live" /><span>Claude is reading your channel and this week's news ({ideas.model}). A few minutes; new ideas replace the waiting ones.</span></div> : null}
        {ideas?.last && !ideas.last.ok && !ideas.running ? <p className="failed">The last scout failed: {ideas.last.error ?? 'no answer'}. The next run time tries again, or press Scout now.</p> : null}
        {list.length ? (
          <div className="ideas">
            {list.map((i, k) => (
              <IdeaCard key={i.id} idea={i} num={show === 'new' ? k + 1 : undefined} busy={acting || !!pending}
                tag={ideaTag(i, i.series ? seriesTitle(i.series.id) : undefined, i.series && show === 'new' ? dueOf(i.series.id) : undefined)}
                onStart={() => startIdea(i)} onTalk={() => go({page: 'idea', channel, slug: i.id})}
                onSave={() => void act(i, i.status === 'saved' ? 'unsave' : 'save')}
                onDrop={(r) => void act(i, 'drop', r)} onRestore={() => void act(i, 'restore')} />
            ))}
          </div>
        ) : null}
        {ws?.claude && !ws.claude.available && agentOf(lead || settings?.models.chat || 'account') === 'claude' ? <p className="failed">Claude Code is not set up on this computer yet. <a href={href({page: 'setup', channel})}>Open Setup</a>.</p> : null}
        <div className="group" ref={nameRef}>
          {withIdeas ? <span className="mono">Or your own idea</span> : null}
          {ch ? (
            <div className="row picks">
              <span className="pair"><label className="mono" htmlFor="tpl">Template</label>
              <select id="tpl" className="pill" value={tpl} disabled={!!pending} onChange={(e) => (e.target.value === '+' ? go({page: 'templates', template: '_new'}) : setTpl(e.target.value))}>
                <option value="">None</option>
                {templates.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
                <option value="+">New template…</option>
              </select></span>
              <span className="pair"><label className="mono" htmlFor="series">Series</label>
              <select id="series" className="pill" value={inSeries} disabled={!!pending} onChange={(e) => (e.target.value === '+' ? setNewSeries('') : pickSeries(e.target.value))}>
                <option value="">None (a single video)</option>
                {series.map((x) => <option key={x.id} value={x.id}>{x.title} · episode {x.next}</option>)}
                <option value="+">New series…</option>
              </select></span>
              {decided ? null : <span className="pair"><label className="mono" htmlFor="style">Style</label>
              <select id="style" className="pill" value={style} disabled={!!pending} title="How the whole video looks and moves" onChange={(e) => setStyle(e.target.value)}>
                <option value="">{tpl ? "The template's" : mainStyle ? `Channel's (${styles.find((x) => x.id === mainStyle)?.title ?? mainStyle})` : settings ? 'Suggest some for me' : "Channel's"}</option>
                {tpl || mainStyle || !settings ? <option value="suggest">Suggest some for me</option> : null}
                {styles.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
              </select></span>}
              <span className="pair"><label className="mono" htmlFor="lead">Lead</label>
              <select id="lead" className="pill" value={lead} disabled={!!pending} title="Kept for the whole video once it starts" onChange={(e) => setLead(e.target.value)}>
                <option value="">{settings ? `Channel's (${modelLabel(settings.models.chat)})` : "Channel's"}</option>
                {MODEL_OPTIONS.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
              </select></span>
              {leadNote(lead || settings?.models.chat || '') ? <span className="muted" style={{fontSize: 12, flexBasis: '100%'}}>{leadNote(lead || settings?.models.chat || '')}</span> : null}
              {newSeries !== null ? (<>
                <input className="input" aria-label="New series name" placeholder="AI, from the name to now" autoFocus value={newSeries} style={{width: 260}}
                  onChange={(e) => setNewSeries(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void addSeries(); if (e.key === 'Escape') setNewSeries(null); }} />
                <button className="btn sm inv" disabled={!newSeries.trim()} onClick={() => void addSeries()}>Create</button>
                <button className="btn sm ghost" onClick={() => setNewSeries(null)}>Cancel</button>
              </>) : null}
            </div>
          ) : null}
          {decided && lib ? (
            <section className="panel tight" aria-label="What the template decides">
              <b>{decided.title} decides these. I won't stop to ask.</b>
              <span className="muted" style={{fontSize: 13}}>Change a line and it changes for this video only. You still pick the topic, the story and the shots.</span>
              <Decides lib={lib} wide disabled={!!pending} choices={withChanges({...(settings?.models.style?.main ? {style: settings.models.style.main} : {}), ...(narrator ? {voice: {id: narrator.id, name: narrator.name}} : {}), guests: [], ...decided.choices}, mine)} onChange={(k, v) => setMine({...mine, [k]: v})} />
            </section>
          ) : null}
        </div>
        {pending ? (
          <div className="panel" aria-live="polite">
            <span className="mono">Name this video{pending.idea ? ' · from an idea' : ''}</span>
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
              {!pending.name.fromClaude ? <span className="muted">The lead could not name it, so the name comes from your words. Edit it if you like.</span> : null}
              <div className="row">
                <button className="btn sm inv" disabled={starting || !pending.name.title.trim() || !/^[a-z0-9][a-z0-9-]*$/.test(pending.name.slug)} onClick={() => void start()}>{starting ? 'Starting…' : 'Start the video'}</button>
                <button className="btn sm ghost" disabled={starting} onClick={back}>Back</button>
              </div>
            </>)}
          </div>
        ) : (
          <Composer placeholder="Why don't jet engine turbine blades melt?" onSend={(t) => propose(t)} model={modelName(lead || settings?.models.chat)} autoFocus={!withIdeas} value={text} onValue={setText} />
        )}
        <div className="group">
          <label className="mono" htmlFor="notes">Instructions for this video (optional)</label>
          <textarea id="notes" className="notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)}
            placeholder="Adults who like how things work. Start from the real thing and zoom inside. Keep it under 90 seconds." />
        </div>
        {!withIdeas ? (
          <div className="group">
            <span className="mono">Or start from one of these</span>
            <div className="sugg">
              {STARTERS.map((s) => <button key={s} onClick={() => setText(s)}>{s}</button>)}
            </div>
          </div>
        ) : null}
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
        : v.busy ? <><span className="dot live" /><span>The lead is working</span></>
        : v.published ? <span>Published</span>
        : <span>{v.now ? `Next: ${v.now}` : 'Done'} · {ago(v.updated)}</span>}
    </span>
  </a>
);
