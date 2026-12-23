/**
 * YouTube, action first. "To do" is everything on the channel that needs the owner (release a waiting Short or video,
 * upload cut Shorts, answer comments, the few steps only YouTube Studio can do, what is scheduled). "Dashboard" is
 * how the channel and each video are doing, with Claude's suggestions. Everything else lives under More.
 */
import {createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode} from 'react';
import {api, type ReleaseRow, type Suggestion, type YtDashboard, type YtNumbers, type YtThread, type YtToDo} from '../api';
import {errText, useStudio} from '../App';
import {href} from '../route';
import {ago, count, usd} from '../format';
import {AreaChart} from '../vendor/monodot-charts/charts.js';
import '../vendor/monodot-charts/charts.css';
import {ChannelTools} from './Analytics';
import {Icon} from '../icons';
import {CommentText, ReplyEnglish} from '../parts/Translate';
import {fromLocal, toLocal, when} from './YouTube';
import {todoKey} from '../../../src/youtube/manage';
import type {ToDoSection} from '../api';

type Skip = (key: string, what: string) => void;
type Off = (section: ToDoSection) => void;
const SECTION_NAMES: Record<ToDoSection, string> = {release: 'Release', upload: 'Upload', reply: 'Comments', inYouTube: 'Do in YouTube'};
/** A section's own switch, in its header: the whole kind of to-do goes away until turned on below the list. */
const OffBtn = ({section, off}: {section: ToDoSection; off: Off}) =>
  <button className="btn sm ghost" style={{marginLeft: 'auto'}} title={`Stop showing ${SECTION_NAMES[section]} in To do`} onClick={() => off(section)}>Hide</button>;

/** Tomorrow at 18:00 on this device: the default first release time. */
const tomorrowEvening = () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(18, 0, 0, 0); return d.toISOString(); };
/** n release times, one a day at the same hour, starting at `start`. */
const daily = (start: string, n: number) => Array.from({length: n}, (_, k) => new Date(Date.parse(start) + k * 86_400_000).toISOString());
const secs = (s?: number) => (s === undefined ? '' : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`);
const pct = (x?: number | null) => (x === undefined || x === null ? '—' : `${x}%`);

/** One studio call at a time per row: the button shows Working… and errors become a toast. */
const useBusy = () => {
  const {toast} = useStudio();
  const [busy, setBusy] = useState<string | null>(null);
  const run = useCallback(async (key: string, f: () => Promise<unknown>, ok?: string) => {
    setBusy(key);
    try { await f(); if (ok) toast(ok); return true; } catch (e) { toast(errText(e), true); return false; } finally { setBusy(null); }
  }, [toast]);
  return {busy, run};
};


// ---- Watch before acting: the local render when it is here, else YouTube's player ---------------------------------

export type WatchItem = {title: string; file?: string; videoId?: string; vertical?: boolean};
const WatchCtx = createContext<(w: WatchItem) => void>(() => {});
export const useWatch = () => useContext(WatchCtx);

function Watch({channel, w, onClose}: {channel: string; w: WatchItem; onClose: () => void}) {
  const ref = useRef<HTMLButtonElement>(null);
  const [yt, setYt] = useState(!w.file);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null; ref.current?.focus();
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    addEventListener('keydown', k); return () => { removeEventListener('keydown', k); back?.focus(); };
  }, [onClose]);
  return (
    <div className="watch-bg" onClick={onClose} role="presentation">
      <div className={`watch${w.vertical ? ' vertical' : ''}`} role="dialog" aria-modal="true" aria-label={`Watch ${w.title}`} onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{justifyContent: 'space-between', gap: 8, flexWrap: 'nowrap'}}>
          <b style={{minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'}}>{w.title}</b>
          <button ref={ref} className="btn sm ghost" onClick={onClose}>Close</button>
        </div>
        {!yt && w.file ? <video className="watch-media" src={api.file(channel, w.file)} controls autoPlay playsInline />
          : w.videoId ? <iframe className="watch-media" src={`https://www.youtube-nocookie.com/embed/${w.videoId}?autoplay=1&rel=0`} title={w.title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
          : <span className="muted">No render on this computer yet.</span>}
        <div className="row muted sm" style={{gap: 8}}>
          {w.file && w.videoId ? <button className="btn sm ghost" onClick={() => setYt(!yt)}>{yt ? 'Play the file on this computer' : 'Play the YouTube copy'}</button> : null}
          {yt && w.videoId ? <span>A private video plays here only if this browser is signed in to your YouTube account.</span> : null}
          {w.videoId ? <a className="btn sm ghost" href={`https://www.youtube.com/watch?v=${w.videoId}`} target="_blank" rel="noreferrer">Open on YouTube <Icon name="ext" size={13} /></a> : null}
        </div>
      </div>
    </div>
  );
}
/** Wraps the YouTube page: any thumbnail can open the player. */
export function WatchHost({channel, children}: {channel: string; children: ReactNode}) {
  const [w, setW] = useState<WatchItem | null>(null);
  return <WatchCtx.Provider value={setW}>{children}{w ? <Watch channel={channel} w={w} onClose={() => setW(null)} /> : null}</WatchCtx.Provider>;
}
/** A thumbnail that plays the video: YouTube's picture, or a plain tile for a render not uploaded yet. */
export function Thumb({w, src}: {w: WatchItem; src?: string}) {
  const watch = useWatch();
  const tile = src ? <img className={`todo-thumb${w.vertical ? ' short' : ''}`} src={src} alt="" /> : <span className={`todo-thumb${w.vertical ? ' short' : ''}`} aria-hidden="true" />;
  if (!w.file && !w.videoId) return tile;
  return (
    <button className="thumb-btn" onClick={(e) => { e.stopPropagation(); watch(w); }} aria-label={`Watch ${w.title}`} title="Watch">
      {tile}
      <svg className="thumb-play" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" /><path d="M10 8l6 4-6 4z" /></svg>
    </button>
  );
}

// ---- To do --------------------------------------------------------------------------------------------------------

export function ToDoView({channel, onCount}: {channel: string; onCount?: (n: number) => void}) {
  const [t, setT] = useState<YtToDo | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => api.yt.todo(channel).then((x) => { setT(x); setErr(null); onCount?.(x.count); }, (e) => setErr(errText(e))), [channel, onCount]);
  useEffect(() => { void load(); }, [load]);
  // A Short that is uploading moves to Release when its job ends.
  useEffect(() => {
    if (!t?.upload.some((g) => g.shorts.some((s) => s.sending))) return;
    const id = setInterval(() => void load(), 5000); return () => clearInterval(id);
  }, [t, load]);
  const {toast} = useStudio();
  const pref = (b: Parameters<typeof api.yt.todoPrefs>[1], ok: string) => api.yt.todoPrefs(channel, b).then(() => { toast(ok); return load(); }, (e) => toast(errText(e), true));
  const skip: Skip = (key, what) => void pref({skip: key}, `Skipped ${what}`);
  const off: Off = (section) => { if (confirm(`Stop showing ${SECTION_NAMES[section]} in To do? You can turn it back on at the bottom of the list.`)) void pref({section, on: false}, `${SECTION_NAMES[section]} turned off`); };
  if (err) return <p className="failed">{err}</p>;
  if (!t) return <div className="empty">Loading…</div>;
  return (
    <div className="todo">
      {!t.connected ? <div className="panel"><b>YouTube is not connected</b><span className="muted">Releases, comments and numbers need your YouTube sign-in.</span><div><a className="btn inv" href={href({page: 'settings', section: 'profile', channel})}>Connect YouTube</a></div></div> : null}
      {t.error ? <p className="failed">YouTube did not answer: {t.error}. The list shows what the studio last knew.</p> : null}
      {t.connected && t.count === 0 && !t.upcoming.length ? <div className="panel"><b>Nothing needs you</b><span className="muted">New Shorts to release, comments to answer and YouTube-only steps show up here.</span></div> : null}
      {t.release.map((g) => <ReleaseGroup key={g.slug} channel={channel} g={g} reload={load} skip={skip} off={off} />)}
      {t.upload.map((g) => <UploadGroup key={g.slug} channel={channel} g={g} reload={load} skip={skip} off={off} />)}
      {t.reply.count || t.reply.error ? <Replies channel={channel} r={t.reply} reload={load} skip={skip} off={off} /> : null}
      {t.inYouTube.length ? <InYouTube channel={channel} items={t.inYouTube} reload={load} skip={skip} off={off} /> : null}
      {t.upcoming.length ? <ComingUp channel={channel} rows={t.upcoming} reload={load} /> : null}
      {t.skipped || t.off.length ? (
        <div className="row muted sm" style={{gap: 8}}>
          {t.skipped ? <>{t.skipped} skipped <button className="btn sm ghost" onClick={() => void pref({unskipAll: true}, 'Skipped items are back')}>Show them again</button></> : null}
          {t.off.map((x) => <span key={x} className="row" style={{gap: 4}}>{SECTION_NAMES[x]} is off <button className="btn sm ghost" onClick={() => void pref({section: x, on: true}, `${SECTION_NAMES[x]} back in To do`)}>Turn on</button></span>)}
        </div>
      ) : null}
    </div>
  );
}

function ReleaseRowView({channel, r, reload, skip}: {channel: string; r: ReleaseRow; reload: () => void; skip: Skip}) {
  const {busy, run} = useBusy();
  const [at, setAt] = useState<string | null>(null);
  return (
    <div className="todo-row">
      <Thumb w={{title: r.title, file: r.file, videoId: r.videoId, vertical: r.kind === 'short'}} src={r.thumbnail} />
      <div className="todo-what"><b>{r.title}</b><span className="muted sm">{r.kind === 'short' ? 'Short' : 'Video'}{r.lang ? ` · ${r.lang}` : ''} · private, not scheduled</span></div>
      {at !== null ? (
        <span className="todo-acts">
          <label className="sr" htmlFor={`at-${r.key}`}>Release time</label>
          <input id={`at-${r.key}`} className="input" type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} />
          <button className="btn sm red" disabled={!at || busy !== null} onClick={() => void run('s', () => api.yt.schedule(channel, [{videoId: r.videoId!, publishAt: fromLocal(at)}]), `Scheduled for ${when(fromLocal(at))}`).then((ok) => ok && reload())}>Save</button>
          <button className="btn sm ghost" onClick={() => setAt(null)}>Cancel</button>
        </span>
      ) : (
        <span className="todo-acts">
          <button className="btn sm ghost" onClick={() => skip(todoKey.release(r.videoId!), `"${r.title}"`)}>Skip</button>
          <button className="btn sm" onClick={() => setAt(toLocal(tomorrowEvening()))}>Schedule…</button>
          <button className="btn sm red" disabled={busy !== null} onClick={() => { if (!confirm(`Make "${r.title}" public now?`)) return; void run('p', () => api.yt.schedule(channel, [{videoId: r.videoId!, privacy: 'public'}]), 'Public on YouTube').then((ok) => ok && reload()); }}>
            {busy === 'p' ? 'Publishing…' : 'Publish now'}</button>
        </span>
      )}
    </div>
  );
}

function ReleaseGroup({channel, g, reload, skip, off}: {channel: string; g: YtToDo['release'][number]; reload: () => void; skip: Skip; off: Off}) {
  const {busy, run} = useBusy();
  const [spread, setSpread] = useState<string | null>(null);
  const shorts = g.items.filter((x) => x.kind === 'short');
  return (
    <section className="todo-group">
      <header><b>Release</b><span className="muted">{g.items.length} waiting · {g.title}</span>
        <OffBtn section="release" off={off} />
        {shorts.length > 1 && spread === null ? <button className="btn sm" onClick={() => setSpread(toLocal(tomorrowEvening()))}>Spread the Shorts: one a day</button> : null}
      </header>
      {spread !== null ? (
        <div className="todo-row">
          <div className="todo-what"><b>One Short a day</b><span className="muted sm">{shorts.length} Shorts, the first at this time, then one every 24 hours.</span></div>
          <span className="todo-acts">
            <label className="sr" htmlFor={`sp-${g.slug}`}>First release</label>
            <input id={`sp-${g.slug}`} className="input" type="datetime-local" value={spread} onChange={(e) => setSpread(e.target.value)} />
            <button className="btn sm red" disabled={!spread || busy !== null} onClick={() => void run('sp', () => api.yt.schedule(channel, shorts.map((s, k) => ({videoId: s.videoId!, publishAt: daily(fromLocal(spread), shorts.length)[k]}))),
              `${shorts.length} Shorts scheduled, one a day`).then((ok) => ok && reload())}>Schedule {shorts.length}</button>
            <button className="btn sm ghost" onClick={() => setSpread(null)}>Cancel</button>
          </span>
        </div>
      ) : null}
      {g.items.map((r) => <ReleaseRowView key={r.key} channel={channel} r={r} reload={reload} skip={skip} />)}
    </section>
  );
}

function UploadGroup({channel, g, reload, skip, off}: {channel: string; g: YtToDo['upload'][number]; reload: () => void; skip: Skip; off: Off}) {
  const {busy, run} = useBusy();
  const [how, setHow] = useState<'private' | 'spread'>('private');
  const [first, setFirst] = useState(toLocal(tomorrowEvening()));
  const waiting = g.shorts.filter((s) => !s.sending);
  return (
    <section className="todo-group">
      <header><b>Upload</b><span className="muted">{g.shorts.length} Short{g.shorts.length === 1 ? '' : 's'} of “{g.title}” {g.shorts.length === 1 ? 'is' : 'are'} cut, not on YouTube</span>
        <OffBtn section="upload" off={off} /><a className="btn sm ghost" href={href({channel, slug: g.slug})}>Open the video</a></header>
      {g.shorts.map((s) => (
        <div key={s.id} className="todo-row">
          <Thumb w={{title: s.title, file: s.file, vertical: true}} />
          <div className="todo-what"><b>{s.title}</b><span className="muted sm">Short {s.id}{s.seconds ? ` · ${secs(s.seconds)}` : ''}{s.sending ? ' · uploading…' : ''}</span></div>
          {s.sending ? null : <span className="todo-acts"><button className="btn sm ghost" onClick={() => skip(todoKey.upload(g.slug, s.id), `"${s.title}"`)}>Skip</button></span>}
        </div>
      ))}
      {waiting.length ? (
        <div className="todo-row">
          <fieldset className="todo-what" style={{border: 'none', margin: 0, padding: 0}}>
            <legend className="sr">After the upload</legend>
            <label><input type="radio" name={`how-${g.slug}`} checked={how === 'private'} onChange={() => setHow('private')} /> Keep private: release them from this list later</label>
            <label><input type="radio" name={`how-${g.slug}`} checked={how === 'spread'} onChange={() => setHow('spread')} /> Schedule one a day, the first at
              <input className="input" type="datetime-local" aria-label="First release" value={first} disabled={how !== 'spread'} onChange={(e) => setFirst(e.target.value)} style={{marginLeft: 8}} /></label>
          </fieldset>
          <span className="todo-acts">
            <button className="btn sm red" disabled={busy !== null || (how === 'spread' && !first)} onClick={() => void run('u', async () => {
              const times = how === 'spread' ? daily(fromLocal(first), waiting.length) : [];
              for (const [k, s] of waiting.entries()) await api.tool(channel, g.slug, 'short-upload', {short: s.id, ...(times[k] ? {schedule: times[k]} : {})});
            }, `Uploading ${waiting.length} Short${waiting.length === 1 ? '' : 's'} (private)`).then(() => reload())}>
              {busy === 'u' ? 'Starting…' : `Upload ${waiting.length} Short${waiting.length === 1 ? '' : 's'}`}</button>
          </span>
        </div>
      ) : null}
    </section>
  );
}

function Replies({channel, r, reload, skip, off}: {channel: string; r: YtToDo['reply']; reload: () => void; skip: Skip; off: Off}) {
  const {busy, run} = useBusy();
  const [k, setK] = useState(0);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const asked = useRef(new Set<string>());
  const list = r.threads as (YtThread & {videoTitle?: string; videoThumb?: string; videoFile?: string})[];
  const t = list[Math.min(k, list.length - 1)];
  // Claude drafts the comment on screen, once; the owner edits and sends.
  useEffect(() => {
    if (!t || asked.current.has(t.id)) return;
    asked.current.add(t.id);
    void run('d', async () => {
      const x = await api.yt.draftReply(channel, {text: t.text, author: t.author, videoTitle: t.videoTitle, context: t.replies.map((y) => `${y.mine ? 'Channel' : y.author}: ${y.text}`).join('\n')});
      setDraft((d) => ({...d, [t.id]: d[t.id] || x.text}));
    });
  }, [t, channel, run]);
  return (
    <section className="todo-group">
      <header><b>Reply</b><span className="muted">{r.count} comment{r.count === 1 ? '' : 's'} need an answer · Claude drafts each one, you send it</span><OffBtn section="reply" off={off} /></header>
      {r.error ? <p className="failed" style={{padding: '0 16px'}}>Comments could not be read: {r.error}</p> : null}
      {t ? (
        <div className="todo-row" style={{flexDirection: 'column', alignItems: 'stretch'}}>
          <div className="row" style={{gap: 10, flexWrap: 'nowrap'}}>
            <Thumb w={{title: t.videoTitle || 'The video', file: t.videoFile, videoId: t.videoId}} src={t.videoThumb} />
            <span className="todo-what"><span className="muted sm">Comment on</span><b>{t.videoTitle || t.videoId}</b></span>
          </div>
          <span className="muted sm">{t.author} · {when(t.at)}</span>
          <CommentText key={t.id} channel={channel} id={t.id} text={t.text} />
          <label className="muted sm" htmlFor={`rp-${t.id}`}>{busy === 'd' && !draft[t.id] ? <span className="row" style={{gap: 6, display: 'inline-flex'}}><span className="dot live" />Claude is drafting…</span> : 'Your reply (Claude\'s draft: edit before sending)'}</label>
          <textarea id={`rp-${t.id}`} className={`input${busy === 'd' && !draft[t.id] ? ' shimmer' : ''}`} rows={3} placeholder={busy === 'd' && !draft[t.id] ? 'Claude is writing a reply…' : ''} value={draft[t.id] ?? ''} onChange={(e) => setDraft((d) => ({...d, [t.id]: e.target.value}))} />
          {busy === 'd' && !draft[t.id] ? null : <ReplyEnglish key={`re-${t.id}`} channel={channel} text={draft[t.id] ?? ''} comment={t.text} setText={(x) => setDraft((d) => ({...d, [t.id]: x}))} disabled={busy !== null} />}
          <div className="todo-acts" style={{justifyContent: 'flex-start'}}>
            {busy === 'd' && !draft[t.id] ? null : <>
            <button className="btn sm red" disabled={busy !== null || !(draft[t.id] ?? '').trim()} onClick={() => void run('s', () => api.yt.reply(channel, t.id, draft[t.id]), 'Reply posted').then((ok) => { if (ok) { setK(0); reload(); } })}>Send reply</button>
            <button className="btn sm" disabled={busy !== null} onClick={() => { asked.current.delete(t.id); setDraft((d) => ({...d, [t.id]: ''})); }}>Draft again</button></>}
            <button className="btn sm ghost" onClick={() => { setK(0); skip(todoKey.reply(t.threadId), 'the comment'); }}>Skip</button>
            {list.length > 1 ? <button className="btn sm ghost" onClick={() => setK((x) => (x + 1) % list.length)}>Next</button> : null}
            <a className="btn sm ghost" href={`https://www.youtube.com/watch?v=${t.videoId}&lc=${t.id}`} target="_blank" rel="noreferrer">Heart or pin <Icon name="ext" size={13} /></a>
            <span className="muted sm" style={{marginLeft: 'auto'}}>{Math.min(k, list.length - 1) + 1} of {list.length}</span>
          </div>
        </div>
      ) : null}
    </section>
  );
}

function InYouTube({channel, items, reload, skip, off}: {channel: string; items: YtToDo['inYouTube']; reload: () => void; skip: Skip; off: Off}) {
  const {busy, run} = useBusy();
  return (
    <section className="todo-group">
      <header><b>Do in YouTube</b><span className="muted">YouTube has no API for these</span><OffBtn section="inYouTube" off={off} /></header>
      {items.map((x) => (
        <div key={`${x.videoId}-${x.item.id}`} className="todo-row">
          <div className="todo-what"><b>{x.item.label}</b><span className="muted sm">{x.title}{x.lang ? ` · ${x.lang}` : ''} · {x.item.why}</span></div>
          <span className="todo-acts">
            <button className="btn sm ghost" onClick={() => skip(todoKey.inYouTube(x.videoId, x.item.id), `"${x.item.label}"`)}>Skip</button>
            <a className="btn sm" href={x.item.url} target="_blank" rel="noreferrer">Open in YouTube <Icon name="ext" size={13} /></a>
            <button className="btn sm" disabled={busy !== null} onClick={() => void run(x.item.id, () => api.yt.tick(channel, x.slug, x.item.id, true, x.lang), 'Done').then((ok) => ok && reload())}>Mark done</button>
          </span>
        </div>
      ))}
    </section>
  );
}

function ComingUp({channel, rows, reload}: {channel: string; rows: ReleaseRow[]; reload: () => void}) {
  const {busy, run} = useBusy();
  const [edit, setEdit] = useState<Record<string, string>>({});
  return (
    <section className="todo-group">
      <header><b>Coming up</b><span className="muted">scheduled releases</span></header>
      {rows.map((r) => (
        <div key={r.key} className="todo-row">
          <div className="todo-what"><b>{r.title}</b><span className="muted sm">{r.kind === 'short' ? 'Short' : 'Video'} · {when(r.publishAt)}</span></div>
          <span className="todo-acts">
            {edit[r.key] !== undefined ? (<>
              <input className="input" type="datetime-local" aria-label="New release time" value={edit[r.key]} onChange={(e) => setEdit((x) => ({...x, [r.key]: e.target.value}))} />
              <button className="btn sm red" disabled={!edit[r.key] || busy !== null} onClick={() => void run(r.key, () => api.yt.schedule(channel, [{videoId: r.videoId!, publishAt: fromLocal(edit[r.key])}]), 'Release time changed').then((ok) => ok && reload())}>Save</button>
              <button className="btn sm ghost" onClick={() => setEdit((x) => { const y = {...x}; delete y[r.key]; return y; })}>Back</button>
            </>) : (<>
              <button className="btn sm" onClick={() => setEdit((x) => ({...x, [r.key]: toLocal(r.publishAt)}))}>Change</button>
              <button className="btn sm ghost" disabled={busy !== null} onClick={() => void run(r.key, () => api.yt.schedule(channel, [{videoId: r.videoId!, publishAt: null}]), 'Schedule cancelled: it stays private').then((ok) => ok && reload())}>Cancel release</button>
            </>)}
          </span>
        </div>
      ))}
    </section>
  );
}

// ---- Dashboard ----------------------------------------------------------------------------------------------------

/** What a suggestion's button does: open the video (thumbnail), go to To do (release), keep it as a lesson. */
function SuggestionCard({channel, s, slug}: {channel: string; s: Suggestion; slug?: string}) {
  const {busy, run} = useBusy();
  const [kept, setKept] = useState(false);
  const target = s.slug ?? slug;
  return (
    <div className="tip">
      <div>{s.text}</div>
      {s.why ? <span className="muted sm">{s.why}</span> : null}
      <span className="todo-acts" style={{justifyContent: 'flex-start'}}>
        {s.action === 'thumbnail' && target ? <a className="btn sm" href={href({channel, slug: target})}>Change the thumbnail</a> : null}
        {s.action === 'release' ? <a className="btn sm" href={href({page: 'youtube', channel, slug: 'todo'})}>Go to To do</a> : null}
        {s.action === 'lesson' ? <button className="btn sm" disabled={kept || busy !== null} onClick={() => void run('l', () => api.yt.lesson(channel, s.text, target), 'Kept in lessons/youtube.md: the next scripts read it').then((ok) => ok && setKept(true))}>{kept ? 'Kept as a lesson' : 'Keep as a lesson'}</button> : null}
      </span>
    </div>
  );
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const shortDay = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString(undefined, {day: 'numeric', month: 'short', timeZone: 'UTC'});
/** "From YouTube, live" / "Your cost ledger": where a number comes from and how fresh it is. */
const Src = ({lag, children}: {lag?: boolean; children: ReactNode}) => <span className="src"><i className={lag ? 'lag' : undefined} />{children}</span>;

export function Dashboard({channel}: {channel: string}) {
  const {busy, run} = useBusy();
  const [d, setD] = useState<YtDashboard | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [range, setRange] = useState<28 | 90 | 0>(28);
  const [list, setList] = useState<'yt' | 'studio'>('yt');
  const [loadedAt, setLoadedAt] = useState(0);
  const load = useCallback(() => api.yt.dashboard(channel).then((x) => { setD(x); setErr(null); setLoadedAt(Date.now()); return x; }, (e) => { setErr(errText(e)); return null; }), [channel]);
  const suggest = useCallback(() => run('sg', async () => { await api.yt.suggest(channel); await load(); }), [channel, load, run]);
  useEffect(() => {
    void load().then((x) => {
      // Suggestions refresh by themselves at most once a day (one Claude call), and only with something to read.
      const key = `vp-yt-suggest-${channel}-${new Date().toISOString().slice(0, 10)}`;
      if (x && x.suggestionsStale && x.live && x.videos.length && !sessionStorage.getItem(key)) { sessionStorage.setItem(key, '1'); void suggest(); }
    });
  }, [channel]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <p className="failed">{err}</p>;
  if (!d) return <div className="empty">Loading…</div>;
  const tot = d.totals;
  const vids = d.videos.filter((v) => v.kind === 'video');
  const pub = d.videos.filter((v) => v.privacy === 'public');
  const top = [...d.videos].sort((a, b) => (b.views ?? 0) - (a.views ?? 0))[0];
  const nextShort = d.videos.filter((v) => v.kind === 'short' && v.publishAt).map((v) => v.publishAt!).sort()[0];
  const month = MONTHS[Number(d.costs.month.slice(5, 7)) - 1] ?? d.costs.month;
  const headline = !tot.views ? (pub.length ? 'Published. No views counted yet.' : 'Nothing public on YouTube yet.')
    : top && top.views && top.views < tot.views ? `${count(tot.views)} views so far. ${count(top.views)} of them are on “${top.title}”.` : `${count(tot.views)} views so far.`;
  const days = d.daily ? (range ? d.daily.days.slice(-range) : d.daily.days) : [];
  const bars = [...d.videos].sort((a, b) => (b.views ?? 0) - (a.views ?? 0)).slice(0, 8);
  const most = Math.max(1, ...bars.map((v) => v.views ?? 0));
  const spentMax = Math.max(0.0001, d.costs.spentUsd);
  return (
    <div className="dash">
      <h2 className="sr">{headline}</h2>
      <div className="stats dash-stats">
        <div className="stat hot"><span className="mono sm">Views</span><b>{count(tot.views)}</b>
          <span className="muted sm">{pub.length} public{nextShort ? ` · next Short ${when(nextShort)}` : ''}{tot.subscribers !== undefined ? ` · ${count(tot.subscribers)} subscribers` : ''}</span>
          <Src>{d.live ? `Live from YouTube${loadedAt ? ` · ${ago(loadedAt)}` : ''}` : 'YouTube not connected'}</Src></div>
        <div className="stat"><span className="mono sm">Average watched</span><b>{tot.avgViewPct !== undefined ? `${tot.avgViewPct}%` : '—'}</b>
          <span className="muted sm">{tot.avgViewPct !== undefined ? 'of each video, weighted by views' : 'YouTube Analytics has this about 2 days after publish'}</span>
          <Src lag>{d.daily?.through ? `YouTube Analytics, up to ${shortDay(d.daily.through)}` : 'YouTube Analytics'}</Src></div>
        <div className="stat"><span className="mono sm">Spent in {month}</span><b>{usd(d.costs.spentUsd)}</b>
          <span className="muted sm">{d.costs.lines.filter((l) => l.usd > 0).map((l) => l.label.replace('ElevenLabs ', '')).join(' and ') || 'Nothing paid yet'}</span>
          <Src>Your cost ledger</Src></div>
        <div className="stat"><span className="mono sm">Claude work, API value</span><b>{usd(d.costs.claudeUsd)}</b>
          <span className="muted sm">In {month}, on your Claude plan, so not billed</span><Src>Your cost ledger</Src></div>
      </div>
      <div className="row" style={{gap: 8, flexWrap: 'wrap', alignItems: 'center'}}>
        <button className="btn sm" disabled={busy !== null || !d.live} onClick={() => void run('n', async () => { await api.yt.pull(channel); await api.yt.fetchReach(channel).catch(() => null); await load(); }, 'Getting new numbers: watch time arrives in a minute, impressions a day after you start them')}>
          {busy === 'n' ? 'Working…' : 'Get new numbers'}</button>
        <span className="muted sm">{d.reach ? `Impressions and click rate lag 1-2 days${d.reach.checkedAt ? ` · checked ${when(d.reach.checkedAt)}` : ''}.` : 'Impressions and click rate start the first time you get new numbers, then arrive a day later.'}</span>
      </div>
      <section className="panel" style={{gap: 12}}>
        <div className="row" style={{justifyContent: 'space-between', gap: 8, flexWrap: 'wrap'}}>
          <h2>Views per day</h2>
          {d.daily && d.daily.days.length > 1 ? <div className="seg" role="group" aria-label="Range">{([[28, '28 days'], [90, '90 days'], [0, 'Since launch']] as const).map(([k, l]) => <button key={k} className={`btn sm${range === k ? ' on' : ''}`} aria-pressed={range === k} onClick={() => setRange(k)}>{l}</button>)}</div> : null}
        </div>
        {days.length > 1 ? <AreaChart title={<span className="sr">Views per day</span>} table={false} data={days} x="day" xFormat={shortDay} series={[{key: 'views', label: 'Views'}]} format={(v) => count(Math.round(v))} height={220} markers={false} />
          : <span className="muted">{d.insightsError ? `YouTube Analytics did not answer: ${d.insightsError}` : days.length === 1 ? `${shortDay(days[0].day)}: ${count(days[0].views)} views. The line starts once YouTube Analytics has two days.` : 'YouTube Analytics has no days for these videos yet. It usually starts 2 days after the first video is public.'}</span>}
        <div className="row" style={{gap: 14, flexWrap: 'wrap'}}>
          <Src lag>{d.daily?.through ? `YouTube Analytics, final up to ${shortDay(d.daily.through)}` : 'YouTube Analytics'}</Src>
          {d.daily?.notCounted ? <span className="src"><i className="hot" />{count(d.daily.notCounted)} live views are not in Analytics yet</span> : null}
        </div>
      </section>
      <div className="dash-two">
        <section className="panel" style={{gap: 12}}>
          <div className="row" style={{justifyContent: 'space-between'}}><h2>Views by video</h2><Src>Live</Src></div>
          {bars.length ? <div className="hbars">{bars.map((v, i) => (
            <div key={v.videoId} className={`hbar${i === 0 && v.views ? ' lead' : ''}`}><span className="t" title={v.title}>{v.kind === 'short' ? 'Short · ' : ''}{v.title}</span>
              <span className="track"><span className="fill" style={{width: `${((v.views ?? 0) / most) * 100}%`}} /></span><span className="v">{count(v.views ?? 0)}</span></div>))}</div>
            : <span className="muted">Nothing on YouTube yet.</span>}
        </section>
        <section className="panel" style={{gap: 12}}>
          <div className="row" style={{justifyContent: 'space-between'}}><h2>Where {month}'s money went</h2><Src>Ledger</Src></div>
          {d.costs.spentUsd > 0 ? null : <span className="muted" style={{fontSize: 14}}>Nothing paid yet this month.</span>}
          <div className="stack-bar" hidden={!(d.costs.spentUsd > 0)} role="img" aria-label={`${usd(d.costs.spentUsd)} in total`}>{d.costs.lines.filter((l) => l.usd > 0).map((l, i) => <span key={l.label} style={{width: `${(l.usd / spentMax) * 100}%`, background: ['var(--ink)', 'var(--ink2)', 'var(--line)'][i] ?? 'var(--line)'}} title={`${l.label} ${usd(l.usd)}`} />)}</div>
          <div>{d.costs.lines.map((l) => <div key={l.label} className="kv"><span style={{display: 'flex', flexDirection: 'column', gap: 2}}>{l.label}<span className="muted" style={{fontSize: 13}}>{l.detail}</span></span><b className="num">{usd(l.usd)}</b></div>)}</div>
          <span className="muted sm">Claude and images run on your plans, so they show as $0.</span>
        </section>
      </div>
      <section className="panel" style={{gap: 12}}>
        <div className="row" style={{justifyContent: 'space-between', gap: 8, flexWrap: 'wrap'}}>
          <h2>Claude suggests</h2>
          <button className="btn sm ghost" disabled={busy !== null || !d.videos.length} onClick={() => void suggest()}>{busy === 'sg' ? 'Claude is reading the numbers…' : d.suggestions ? `Ask again · last ${when(d.suggestions.at)}` : 'Ask Claude'}</button>
        </div>
        {d.suggestions?.channel.length ? d.suggestions.channel.map((s, i) => <SuggestionCard key={i} channel={channel} s={s} />)
          : <span className="muted">{busy === 'sg' ? 'Reading the numbers…' : 'No suggestions yet. They come once a day, or when you ask.'}</span>}
      </section>
      <section className="panel" style={{gap: 8}}>
        <div className="row" style={{justifyContent: 'space-between', gap: 8, flexWrap: 'wrap'}}>
          <h2>Each video</h2>
          <div className="seg" role="group" aria-label="Show">
            <button className={`btn sm${list === 'yt' ? ' on' : ''}`} aria-pressed={list === 'yt'} onClick={() => setList('yt')}>On YouTube ({d.videos.length})</button>
            <button className={`btn sm${list === 'studio' ? ' on' : ''}`} aria-pressed={list === 'studio'} onClick={() => setList('studio')}>Still in the studio ({d.studio.length})</button>
          </div>
        </div>
        {list === 'yt' ? (d.videos.length === 0 ? <span className="muted">Nothing on YouTube yet.</span> : (
          <div style={{overflowX: 'auto'}}>
            <table className="t">
              <thead><tr><th>Video</th><th>State</th><th className="num">Views</th><th className="num">Avg watched</th><th className="num">Click rate</th><th className="num">Cost to make</th><th className="num">Claude value</th></tr></thead>
              <tbody>
                {d.videos.map((v) => { const c = v.kind === 'video' ? d.costs.videos[v.slug] : undefined; const out = v.privacy === 'public'; return (
                  <tr key={v.videoId} style={v.kind === 'short' ? {cursor: 'default'} : undefined} onClick={() => { if (v.kind === 'video') location.hash = href({page: 'youtube', channel, slug: `v.${v.slug}`}); }}>
                    <td><span className="row" style={{gap: 10, flexWrap: 'nowrap'}}><Thumb w={{title: v.title, file: v.file, videoId: v.videoId, vertical: v.kind === 'short'}} src={v.thumbnail} /><span>{v.kind === 'video' ? <a href={href({page: 'youtube', channel, slug: `v.${v.slug}`})} onClick={(e) => e.stopPropagation()}>{v.title}</a> : v.title}<span className="muted sm">{v.kind === 'short' ? ' · Short' : ''}{v.lang ? ` · ${v.lang}` : ''}</span></span></span></td>
                    <td>{out ? <span className="badge pub">Public</span> : v.publishAt ? <span className="badge">{when(v.publishAt)}</span> : <span className="badge">{v.privacy ?? '—'}</span>}</td>
                    <td className="num">{v.views !== undefined ? count(v.views) : '—'}</td>
                    <td className="num">{v.avgViewPct !== undefined ? pct(v.avgViewPct) : <span className="muted">{out ? 'in ~2 days' : '—'}</span>}</td>
                    <td className="num">{v.ctr !== undefined ? pct(v.ctr) : <span className="muted">{out ? (d.reach ? 'in 1-2 days' : 'not started') : '—'}</span>}</td>
                    <td className="num">{c ? usd(c.costUsd) : <span className="muted">—</span>}</td>
                    <td className="num muted">{c ? usd(c.claudeUsd) : '—'}</td>
                  </tr>); })}
              </tbody>
            </table>
          </div>
        )) : (d.studio.length === 0 ? <span className="muted">Every video is on YouTube.</span> : (
          <div style={{overflowX: 'auto'}}>
            <table className="t">
              <thead><tr><th>Video</th><th className="num">Cost so far</th><th className="num">Claude value</th></tr></thead>
              <tbody>{d.studio.map((v) => (
                <tr key={v.slug} onClick={() => { location.hash = href({channel, slug: v.slug}); }}><td><a href={href({channel, slug: v.slug})} onClick={(e) => e.stopPropagation()}>{v.title}</a></td><td className="num">{usd(v.costUsd)}</td><td className="num muted">{usd(v.claudeUsd)}</td></tr>))}</tbody>
            </table>
          </div>
        ))}
        {list === 'yt' && vids.length ? <span className="muted sm">Click a thumbnail to watch. Click a video to open its numbers.</span> : null}
      </section>
      <MoneyPerVideo d={d} />
      <ChannelTools channel={channel} />
    </div>
  );
}

/** Where each video's money went (all time): the old Analytics breakdown, one row per video, in a drawer. */
function MoneyPerVideo({d}: {d: YtDashboard}) {
  const titles = new Map<string, string>([...d.studio.map((v) => [v.slug, v.title] as const), ...d.videos.filter((v) => v.kind === 'video').map((v) => [v.slug, v.title] as const)]);
  const rows = [...titles].filter(([slug]) => d.costs.videos[slug]).map(([slug, title]) => ({slug, title, ...d.costs.videos[slug]})).sort((a, b) => b.costUsd - a.costUsd || b.claudeUsd - a.claudeUsd);
  if (!rows.length) return null;
  const cell = (x: number, note?: string) => (x > 0.004 ? usd(x) : note ? <span className="muted">{note}</span> : <span className="muted">$0</span>);
  return (
    <details className="panel">
      <summary><h2 style={{display: 'inline'}}>Where each video's money went</h2></summary>
      <div style={{overflowX: 'auto'}}>
        <table className="t">
          <thead><tr><th>Video</th><th className="num">Voice</th><th className="num">Music</th><th className="num">Images</th><th className="num">Rendering</th><th className="num">Paid in total</th><th className="num">Claude (API value)</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.slug} style={{cursor: 'default'}}>
              <td>{r.title}</td>
              <td className="num">{cell(r.voiceUsd)}{r.voiceChars ? <span className="muted sm"> · {r.voiceChars.toLocaleString('en-US')} chars</span> : null}</td>
              <td className="num">{cell(r.musicUsd)}</td>
              <td className="num">{cell(r.imagesUsd, r.images ? `${r.images} on your plan` : undefined)}</td>
              <td className="num muted">{r.renderMin ? `${r.renderMin} min` : '—'}</td>
              <td className="num"><b>{usd(r.costUsd)}</b></td>
              <td className="num muted">{usd(r.claudeUsd)}{r.claudeRuns ? ` · ${r.claudeRuns} answers` : ''}</td>
            </tr>))}</tbody>
        </table>
      </div>
      <span className="muted sm">All time, from your cost ledger. Claude and images on your plans are not billed; the Claude column is what the same work would cost on the API.</span>
    </details>
  );
}

// ---- One video's numbers ------------------------------------------------------------------------------------------

function Retention({r, dips}: {r: NonNullable<YtNumbers['retention']>; dips: NonNullable<NonNullable<YtNumbers['signals']>['dips']>}) {
  if (r.length < 2) return <span className="muted">No retention curve yet: YouTube has it a day or two after the video is public.</span>;
  const W = 560, H = 200, P = 28, end = r[r.length - 1].t || 1, top = Math.max(1, ...r.map((p) => p.watch));
  const x = (t: number) => P + ((W - 2 * P) * t) / end, y = (w: number) => H - P - ((H - 2 * P) * w) / top;
  const at = (t: number) => r.reduce((b, p) => (Math.abs(p.t - t) < Math.abs(b.t - t) ? p : b), r[0]);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Audience retention, ${Math.round(r[r.length - 1].watch * 100)}% at the end`} style={{width: '100%', height: 'auto'}}>
      <line x1={P} y1={H - P} x2={W - P} y2={H - P} stroke="var(--line)" /><line x1={P} y1={P} x2={P} y2={H - P} stroke="var(--line)" />
      <polyline fill="none" stroke="var(--ink)" strokeWidth={2} points={r.map((p) => `${x(p.t)},${y(p.watch)}`).join(' ')} />
      {dips.slice(0, 3).map((d, i) => { const p = at(d.at); return <g key={i}><circle cx={x(p.t)} cy={y(p.watch)} r={5} fill="var(--acc)" /><text x={x(p.t) + 8} y={y(p.watch) - 8} fontSize={12} fill="var(--ink2)">{secs(d.at)} drop {d.drop} pts{d.scene ? ` (${d.scene})` : ''}</text></g>; })}
      <text x={P} y={H - 8} fontSize={11} fill="var(--ink2)">0:00</text><text x={W - P - 30} y={H - 8} fontSize={11} fill="var(--ink2)">{secs(end)}</text>
      <text x={2} y={P + 4} fontSize={11} fill="var(--ink2)">{Math.round(top * 100)}%</text>
    </svg>
  );
}

export function VideoNumbers({channel, slug}: {channel: string; slug: string}) {
  const [n, setN] = useState<YtNumbers | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { api.yt.numbers(channel, slug).then(setN, (e) => setErr(errText(e))); }, [channel, slug]);
  if (err) return <p className="failed">{err}</p>;
  if (!n) return <div className="empty">Loading…</div>;
  const m = n.metrics ?? {}; const top = Math.max(1, ...(n.traffic ?? []).map((t) => t.views));
  return (
    <div className="dash">
      <div className="row" style={{gap: 12, flexWrap: 'wrap', alignItems: 'center'}}>
        <a href={href({page: 'youtube', channel, slug: 'dashboard'})}>← Dashboard</a>
        <h2 style={{margin: 0}}>{n.title}</h2>
        <a className="btn sm" style={{marginLeft: 'auto'}} href={href({channel, slug})}>Open the video</a>
      </div>
      <div className="stats dash-stats">
        <div className="stat"><span className="mono sm">Views</span><b>{m.views !== undefined ? count(m.views) : '—'}</b><span className="muted sm">{n.day ? `day ${n.day}` : 'after Get new numbers'}</span></div>
        <div className="stat"><span className="mono sm">Watch time</span><b>{m.estimatedMinutesWatched !== undefined ? `${(m.estimatedMinutesWatched / 60).toFixed(1)} h` : '—'}</b></div>
        <div className="stat"><span className="mono sm">Watched</span><b>{pct(m.averageViewPercentage !== undefined ? Math.round(m.averageViewPercentage) : undefined)}</b><span className="muted sm">on average</span></div>
        <div className="stat"><span className="mono sm">Impressions</span><b>{n.reach ? count(n.reach.impressions) : '—'}</b></div>
        <div className="stat"><span className="mono sm">Click rate</span><b>{pct(n.reach?.ctr)}</b></div>
      </div>
      <div className="dash-two">
        <section className="panel" style={{gap: 10}}>
          <h2>How many keep watching</h2>
          <Retention r={n.retention ?? []} dips={n.signals?.dips ?? []} />
          <h2 style={{marginTop: 8}}>Where viewers came from</h2>
          {(n.traffic ?? []).length ? (n.traffic ?? []).slice(0, 6).map((t) => (
            <div key={t.source} className="bar-row"><span>{t.source.replace(/_/g, ' ').toLowerCase()}</span><span className="bar" style={{width: `${(70 * t.views) / top}%`}} /><span className="muted sm">{count(t.views)}</span></div>
          )) : <span className="muted">Not yet.</span>}
        </section>
        <section className="panel" style={{gap: 12}}>
          <h2>Claude suggests</h2>
          {n.suggestions.length ? n.suggestions.map((s, i) => <SuggestionCard key={i} channel={channel} s={s} slug={slug} />) : <span className="muted">Nothing for this video yet. Ask from the Dashboard.</span>}
        </section>
      </div>
    </div>
  );
}
