/**
 * YouTube, without YouTube Studio: Releases (every video with its Shorts, their state and release times), All uploads
 * (bulk visibility, playlist, delete), Playlists, the Channel page and Comments. Every change is a click here and goes
 * straight to YouTube through the owner's own sign-in. What no API can do is listed with a link to the exact Studio page.
 */
import {Fragment, useCallback, useEffect, useMemo, useState} from 'react';
import {type ShortLinkItem, api, type Quota, type ReleaseRow, type YtChannel, type YtItem, type YtListed, type YtPlaylist, type YtThread} from '../api';
import {errText, useStudio} from '../App';
import {href} from '../route';
import {count} from '../format';
import {Icon} from '../icons';
import {CommentText, ReplyEnglish} from '../parts/Translate';
import {Dashboard, Thumb, ToDoView, VideoNumbers, WatchHost} from './YouTubeHome';

/** Under More: everything the owner rarely needs. To do and Dashboard are the YouTube page's own tabs. */
const MORE = [
  {id: 'releases', label: 'Schedule'}, {id: 'uploads', label: 'Uploads'}, {id: 'playlists', label: 'Playlists'},
  {id: 'channel', label: 'Channel'}, {id: 'comments', label: 'Comments'},
] as const;
type More = (typeof MORE)[number]['id'];

/** ISO time → the value a datetime-local input shows (this device's time zone), and back. */
export const toLocal = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(iso); if (isNaN(+d)) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
export const fromLocal = (v: string) => (v ? new Date(v).toISOString() : '');
export const when = (iso?: string) => (iso ? new Date(iso).toLocaleString([], {dateStyle: 'medium', timeStyle: 'short'}) : '');

export function QuotaLine({q}: {q?: Quota | null}) {
  if (!q) return null;
  const pct = Math.min(100, Math.round((q.units / q.limit) * 100));
  return (
    <div className="meter" title="Counted by this studio. YouTube resets it at midnight Pacific time.">
      <div className="meter-top"><span>YouTube quota today</span><span className={q.left.units < 1000 ? 'meter-low' : 'muted'}>{q.units.toLocaleString()} of {q.limit.toLocaleString()} used · {q.left.uploads} uploads left</span></div>
      <div className="meter-bar" aria-hidden="true"><span className="meter-studio" style={{width: `${pct}%`}} /></div>
    </div>
  );
}

export const StateBadge = ({privacy, publishAt, stale}: {privacy?: string; publishAt?: string; stale?: boolean}) => {
  const label = !privacy ? 'Not uploaded' : publishAt && privacy === 'private' ? `Scheduled · ${when(publishAt)}` : privacy === 'public' ? 'Public' : privacy === 'unlisted' ? 'Unlisted' : 'Private';
  return <span className={`mono sm${privacy === 'public' ? '' : ' muted'}`} title={stale ? 'Last known state (YouTube was not asked this time)' : undefined}>{label}{stale ? ' ·' : ''}</span>;
};

export function YouTubePage({channel, tab}: {channel: string; tab?: string}) {
  const {title} = useStudio();
  const more = MORE.find((x) => x.id === tab)?.id as More | undefined;
  const video = tab?.startsWith('v.') ? tab.slice(2) : undefined;
  const t = more ? 'more' : video || tab === 'dashboard' ? 'dashboard' : tab === 'more' ? 'more' : 'todo';
  const [q, setQ] = useState<Quota | null>(null);
  const [n, setN] = useState<number | null>(null);
  useEffect(() => { title('YouTube'); }, [title]);
  useEffect(() => { api.yt.quota(channel).then(setQ, () => setQ(null)); }, [channel, tab]);
  useEffect(() => { if (t !== 'todo') api.yt.todo(channel).then((x) => setN(x.count), () => setN(null)); }, [channel, t]);
  const tabLink = (id: string, label: React.ReactNode, on: boolean) =>
    <a key={id} href={href({page: 'youtube', channel, slug: id})} aria-current={on ? 'page' : undefined}>{label}</a>;
  return (
    <WatchHost channel={channel}>
    <main className="page wide">
      <div className="group">
        <h1>YouTube</h1>
      </div>
      <nav className="yt-tabs" aria-label="YouTube">
        {tabLink('todo', <>To do{n ? <span className="yt-count">{n}</span> : null}</>, t === 'todo')}
        {tabLink('dashboard', 'Dashboard', t === 'dashboard')}
        {MORE.map((x) => tabLink(x.id, x.label, t === 'more' && x.id === (more ?? 'releases')))}
      </nav>
      {t === 'todo' ? <ToDoView channel={channel} onCount={setN} />
        : video ? <VideoNumbers channel={channel} slug={video} />
        : t === 'dashboard' ? <Dashboard channel={channel} />
        : (<>
          <QuotaLine q={q} />
          {(more ?? 'releases') === 'releases' ? <Releases channel={channel} onQuota={setQ} />
            : more === 'uploads' ? <Uploads channel={channel} onQuota={setQ} />
            : more === 'playlists' ? <Playlists channel={channel} />
            : more === 'channel' ? <ChannelPage channel={channel} onQuota={setQ} />
            : <Comments channel={channel} onQuota={setQ} />}
        </>)}
    </main>
    </WatchHost>
  );
}

// ---- Releases -----------------------------------------------------------------------------------------------------

function Releases({channel, onQuota}: {channel: string; onQuota: (q: Quota) => void}) {
  const {toast} = useStudio();
  const [rows, setRows] = useState<ReleaseRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [edit, setEdit] = useState<Record<string, string>>({}); // videoId -> datetime-local value ('' = cancel)
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState<Record<string, boolean>>({});
  const [spread, setSpread] = useState<string | null>(null);
  const [every, setEvery] = useState(24); const [first, setFirst] = useState(24);
  const load = useCallback(() => api.yt.releases(channel).then((r) => { setRows(r.rows); setErr(r.error ?? null); onQuota(r.quota); }, (e) => setErr(errText(e))), [channel]);
  useEffect(() => { void load(); }, [load]);
  const groups = useMemo(() => {
    const g = new Map<string, {main: ReleaseRow[]; shorts: ReleaseRow[]}>();
    for (const r of rows ?? []) { const x = g.get(r.slug) ?? {main: [], shorts: []}; (r.kind === 'video' ? x.main : x.shorts).push(r); g.set(r.slug, x); }
    return [...g];
  }, [rows]);
  const changed = Object.keys(edit);
  const run = async (items: Parameters<typeof api.yt.schedule>[1], msg: string) => {
    setBusy(true);
    try {
      const r = await api.yt.schedule(channel, items); onQuota(r.quota);
      if (r.failed.length) toast(`${r.done.length} done, ${r.failed.length} failed: ${r.failed[0].error}`, true); else toast(msg);
      setEdit({}); await load();
    } catch (e) { toast(errText(e), true); } finally { setBusy(false); }
  };
  const saveAll = () => run(changed.map((id) => ({videoId: id, publishAt: edit[id] ? fromLocal(edit[id]) : null})), `Saved ${changed.length} release time${changed.length === 1 ? '' : 's'}`);
  const goPublic = (r: ReleaseRow) => { if (confirm(`Make "${r.title}" public now? Everyone can see it right away.`)) void run([{videoId: r.videoId!, privacy: 'public'}], 'Public now'); };
  const doSpread = async (slug: string, main?: ReleaseRow) => {
    const shorts = (rows ?? []).filter((x) => x.slug === slug && x.kind === 'short' && x.videoId && x.privacy !== 'public');
    if (!shorts.length) return toast('No uploaded Shorts to spread (upload them from the video page first)', true);
    const start = main?.publishAt ?? (main?.publishedAt && main.privacy === 'public' ? main.publishedAt : new Date(Date.now() + 3600_000).toISOString());
    try {
      const {times} = await api.yt.stagger(channel, start, shorts.length, every, first);
      setEdit((e) => ({...e, ...Object.fromEntries(shorts.map((s, i) => [s.videoId!, toLocal(times[i])]))}));
      setSpread(null); toast('Times filled in: check them, then Save all');
    } catch (e) { toast(errText(e), true); }
  };
  if (err && !rows) return <p className="failed">{err}</p>;
  if (!rows) return <div className="empty">Loading…</div>;
  if (!rows.length) return <section className="panel"><span className="muted">Nothing uploaded yet. Upload a video from its page (Publish card); it lands here as private, ready to schedule.</span></section>;
  const Row = ({r, child}: {r: ReleaseRow; child?: boolean}) => {
    const v = r.videoId;
    const val = v && v in edit ? edit[v] : toLocal(r.privacy === 'private' ? r.publishAt : undefined);
    const canSchedule = !!v && r.privacy !== 'public';
    return (
      <tr style={{cursor: 'default'}}>
        <td style={{paddingLeft: child ? 28 : 8}}>
          <div style={{display: 'flex', gap: 10, alignItems: 'center'}}>
            <Thumb w={{title: r.title, file: r.file, videoId: r.videoId, vertical: r.kind === 'short'}} src={r.thumbnail} />
            <span style={{display: 'flex', flexDirection: 'column', gap: 2}}>
              <a href={href({channel, slug: r.slug})}>{r.title}</a>
              <span className="muted" style={{fontSize: 12}}>{r.kind === 'short' ? `Short ${r.shortId}` : 'Video'} · {r.lang}{r.views !== undefined ? ` · ${count(r.views)} views` : ''}</span>
            </span>
          </div>
        </td>
        <td>{canSchedule && r.publishAt && r.privacy === 'private' ? <span className="mono sm muted">Scheduled</span> : <StateBadge privacy={r.privacy} publishAt={r.publishAt} stale={r.stale} />}</td>
        <td>
          {canSchedule && !(v! in edit) && !pick[v!] ? (
            <span style={{display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'nowrap'}}>
              <span style={{fontSize: 13, whiteSpace: 'nowrap'}}>{r.publishAt && r.privacy === 'private' ? when(r.publishAt) : 'Not set'}</span>
              <button className="btn sm ghost" onClick={() => setPick((x) => ({...x, [v!]: true}))}>{r.publishAt && r.privacy === 'private' ? 'Change' : 'Set time'}</button>
            </span>
          ) : canSchedule ? (
            <span style={{display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'nowrap'}}>
              <input type="datetime-local" className="input" style={{padding: '6px 8px', fontSize: 13, width: 'auto'}} value={val} aria-label={`Release time for ${r.title}`}
                onChange={(e) => setEdit((x) => ({...x, [v!]: e.target.value}))} />
            </span>
          ) : r.privacy === 'public' ? <span className="muted" style={{fontSize: 13}}>{when(r.publishedAt)}</span> : <span className="muted" style={{fontSize: 13}}>Upload from the video page</span>}
        </td>
        <td style={{textAlign: 'right', whiteSpace: 'nowrap'}}>
          {canSchedule && r.publishAt && r.privacy === 'private' ? <button className="btn sm ghost" title="Cancel the schedule (stays private)" onClick={() => setEdit((x) => ({...x, [v!]: ''}))}>Cancel release</button> : null}
          {v && r.privacy !== 'public' ? <button className="btn sm" disabled={busy} onClick={() => goPublic(r)}>Go public now</button> : null}
          {v ? <a className="btn sm ghost" href={`https://studio.youtube.com/video/${v}/edit`} target="_blank" rel="noreferrer" title="Open in YouTube Studio"><Icon name="ext" size={13} /></a> : null}
        </td>
      </tr>
    );
  };
  return (
    <section className="panel">
      <div className="row" style={{justifyContent: 'space-between', flexWrap: 'wrap', gap: 10}}>
        <span className="muted" style={{fontSize: 13, maxWidth: 620}}>Set a time and YouTube makes it public by itself, even with this computer off. A schedule works only on a video that was never public. Times are in this device's time zone.</span>
        <span className="row" style={{gap: 8}}>
          <button className="btn sm ghost" onClick={() => void load()} disabled={busy}>Refresh</button>
          <button className="btn sm inv" disabled={!changed.length || busy} onClick={() => void saveAll()}>{busy ? 'Saving…' : `Save all${changed.length ? ` (${changed.length})` : ''}`}</button>
        </span>
      </div>
      {err ? <span className="failed" style={{fontSize: 13}}>YouTube did not answer ({err}); showing the last known state.</span> : null}
      <div style={{overflowX: 'auto'}}>
        <table className="t stack">
          <thead><tr><th>Video</th><th>State</th><th>Release time</th><th>Actions</th></tr></thead>
          <tbody>
            {groups.map(([slug, g]) => (<Fragment key={slug}>
              {g.main.map((r) => <Row key={r.key} r={r} />)}
              {g.main.length === 0 ? <tr key={`${slug}-h`} style={{cursor: 'default'}}><td colSpan={4}><a href={href({channel, slug})}>{slug}</a> <span className="muted" style={{fontSize: 12}}>main video not uploaded</span></td></tr> : null}
              {g.shorts.map((r) => <Row key={r.key} r={r} child />)}
              {g.shorts.some((s) => s.videoId && s.privacy !== 'public') ? (
                <tr key={`${slug}-spread`} style={{cursor: 'default'}}><td colSpan={4}>
                  {spread === slug ? (
                    <span className="row" style={{gap: 8, flexWrap: 'wrap', alignItems: 'center', fontSize: 13}}>
                      First Short <input className="input" type="number" min={0} max={720} value={first} onChange={(e) => setFirst(Number(e.target.value))} style={{width: 72, padding: '6px 8px'}} aria-label="Hours after the video" /> h after the video, then one every
                      <input className="input" type="number" min={1} max={720} value={every} onChange={(e) => setEvery(Number(e.target.value))} style={{width: 72, padding: '6px 8px'}} aria-label="Hours between Shorts" /> h
                      <button className="btn sm inv" onClick={() => void doSpread(slug, g.main[0])}>Fill times</button>
                      <button className="btn sm ghost" onClick={() => setSpread(null)}>Close</button>
                    </span>
                  ) : <button className="btn sm" onClick={() => setSpread(slug)}>Spread these Shorts over the days after the video…</button>}
                </td></tr>
              ) : null}
            </Fragment>))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// ---- All uploads --------------------------------------------------------------------------------------------------

/** Shorts on YouTube without their full video's link: check (1 unit), see the planned description, add on confirm (50 units each). */
function ShortsLinks({channel, onQuota}: {channel: string; onQuota: (q: Quota) => void}) {
  const {toast} = useStudio();
  const [items, setItems] = useState<ShortLinkItem[] | null>(null);
  const [per, setPer] = useState(50);
  const [busy, setBusy] = useState(false);
  const check = async () => { setBusy(true); try { const r = await api.yt.shortsLinks(channel); setItems(r.items); setPer(r.cost.perShort); onQuota(r.quota); } catch (e) { toast(errText(e), true); } finally { setBusy(false); } };
  const missing = (items ?? []).filter((i) => i.state === 'missing');
  const apply = async () => {
    if (!confirm(`Add the full video link to ${missing.length} Short${missing.length === 1 ? '' : 's'} on YouTube? Uses ${missing.length * per} quota units.`)) return;
    setBusy(true);
    try {
      const r = await api.yt.addShortsLinks(channel, missing.map((i) => i.videoId)); onQuota(r.quota);
      toast(r.failed.length ? `${r.done.length} done, ${r.failed.length} failed: ${r.failed[0].error}` : `Link added to ${r.done.length} Short${r.done.length === 1 ? '' : 's'}`, !!r.failed.length);
      await check();
    } catch (e) { toast(errText(e), true); } finally { setBusy(false); }
  };
  return (
    <section className="panel shorts-links">
      <div className="row" style={{gap: 8, alignItems: 'center', flexWrap: 'wrap'}}>
        <b>Shorts → full video link</b>
        <span className="muted" style={{fontSize: 13}}>New Shorts get it at upload. Check the ones already on YouTube.</span>
        <span style={{flex: 1}} />
        {missing.length ? <button className="btn sm inv" disabled={busy} onClick={() => void apply()}>Add link to {missing.length} Short{missing.length === 1 ? '' : 's'} ({missing.length * per} units)</button> : null}
        <button className="btn sm" disabled={busy} onClick={() => void check()}>{busy ? 'Working…' : items ? 'Check again' : 'Check Shorts'}</button>
      </div>
      {items ? (items.length === 0 ? <span className="muted">No Shorts on YouTube yet.</span> : (
        <div className="group" style={{gap: 10}}>
          {items.map((i) => (
            <div key={i.videoId} className="job" style={{gap: 6}}>
              <div className="h"><b>{i.title}</b><span className={`mono sm${i.state === 'missing' ? ' acct' : ''}`}>{i.state === 'missing' ? 'No link' : i.state === 'linked' ? 'Linked' : i.state}</span></div>
              {i.full ? <span className="muted" style={{fontSize: 12}}>Full video: {i.full.title}</span> : null}
              {i.planned ? <pre className="planned" style={{whiteSpace: 'pre-wrap', margin: 0, fontSize: 13, background: 'var(--bg)', borderRadius: 8, padding: 10}}>{i.planned.split('\n')[0]}<span className="muted">{'\n' + i.planned.split('\n').slice(1).join('\n')}</span></pre> : null}
              <a className="btn sm ghost" style={{alignSelf: 'flex-start'}} href={i.related} target="_blank" rel="noreferrer" title="YouTube Studio: set Related video (the API can't)">Set Related video in YouTube Studio <Icon name="ext" size={13} /></a>
            </div>
          ))}
        </div>
      )) : null}
    </section>
  );
}

function Uploads({channel, onQuota}: {channel: string; onQuota: (q: Quota) => void}) {
  const {toast} = useStudio();
  const [items, setItems] = useState<YtListed[] | null>(null);
  const [next, setNext] = useState<string | undefined>();
  const [total, setTotal] = useState<number | undefined>();
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [lists, setLists] = useState<YtPlaylist[]>([]);
  const [pl, setPl] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const load = async (page?: string) => {
    try { const r = await api.yt.uploads(channel, page); setItems((x) => (page ? [...(x ?? []), ...r.items] : r.items)); setNext(r.next); setTotal(r.total); onQuota(r.quota); setErr(null); }
    catch (e) { setErr(errText(e)); }
  };
  useEffect(() => { setItems(null); setSel(new Set()); void load(); api.yt.playlists(channel).then((r) => setLists(r.playlists), () => {}); }, [channel]);
  const ids = [...sel];
  const act = async (action: 'private' | 'unlisted' | 'public' | 'playlist' | 'delete') => {
    const n = ids.length;
    let confirmText: string | undefined;
    if (action === 'public' && !confirm(`Make ${n} video${n === 1 ? '' : 's'} public now?`)) return;
    if (action === 'delete') {
      const typed = prompt(`Delete ${n} video${n === 1 ? '' : 's'} from YouTube for good? Views, comments and the link are lost; YouTube has no undo. Type "delete ${n}" to confirm.`);
      if (typed !== `delete ${n}`) return;
      confirmText = typed;
    }
    if (action === 'playlist' && !pl) return toast('Pick a playlist first', true);
    setBusy(true);
    try {
      const r = await api.yt.bulk(channel, ids, action, {...(action === 'playlist' ? {playlistId: pl} : {}), ...(confirmText ? {confirm: confirmText} : {})});
      onQuota(r.quota);
      toast(r.failed.length ? `${r.done.length} done, ${r.failed.length} failed: ${r.failed[0].error}` : `${r.done.length} done`, !!r.failed.length);
      setSel(new Set()); await load();
    } catch (e) { toast(errText(e), true); } finally { setBusy(false); }
  };
  if (err && !items) return <p className="failed">{err}</p>;
  if (!items) return <div className="empty">Loading…</div>;
  const all = items.length > 0 && items.every((x) => sel.has(x.id));
  return (<>
    <ShortsLinks channel={channel} onQuota={onQuota} />
    <section className="panel">
      <div className="row" style={{gap: 8, flexWrap: 'wrap', alignItems: 'center', position: 'sticky', top: 'var(--toph)', background: 'var(--sf)', zIndex: 2, padding: '6px 0'}}>
        <span className="mono sm">{sel.size ? `${sel.size} picked` : `${total ?? items.length} videos`}</span>
        <button className="btn sm" disabled={!sel.size || busy} onClick={() => void act('private')}>Make private</button>
        <button className="btn sm" disabled={!sel.size || busy} onClick={() => void act('unlisted')}>Unlisted</button>
        <button className="btn sm" disabled={!sel.size || busy} onClick={() => void act('public')}>Public</button>
        <select className="pill" value={pl} onChange={(e) => setPl(e.target.value)} aria-label="Playlist"><option value="">Playlist…</option>{lists.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</select>
        <button className="btn sm" disabled={!sel.size || !pl || busy} onClick={() => void act('playlist')}>Add to playlist</button>
        <button className="btn sm ghost" style={{color: 'var(--acct)'}} disabled={!sel.size || busy} onClick={() => void act('delete')}>Delete…</button>
        <span className="muted" style={{fontSize: 12}}>Up to 50 at a time · 50 quota units each</span>
      </div>
      <div style={{overflowX: 'auto'}}>
        <table className="t">
          <thead><tr><th><input type="checkbox" checked={all} aria-label="Pick all shown" onChange={() => setSel(all ? new Set() : new Set(items.slice(0, 50).map((x) => x.id)))} /></th><th>Video</th><th>State</th><th className="num">Views</th><th>Made here</th></tr></thead>
          <tbody>
            {items.map((x) => (
              <tr key={x.id} className={sel.has(x.id) ? 'sel' : ''} onClick={() => setSel((s) => { const n = new Set(s); if (n.has(x.id)) n.delete(x.id); else if (n.size < 50) n.add(x.id); return n; })}>
                <td><input type="checkbox" checked={sel.has(x.id)} readOnly aria-label={`Pick ${x.title}`} /></td>
                <td><div style={{display: 'flex', gap: 10, alignItems: 'center'}}>{x.thumbnail ? <img src={x.thumbnail} alt="" width={64} style={{borderRadius: 6}} /> : null}
                  <span style={{display: 'flex', flexDirection: 'column', gap: 2}}><span>{x.title}</span><span className="muted" style={{fontSize: 12}}>{when(x.publishedAt)}{x.seconds !== undefined && x.seconds <= 180 ? ' · maybe a Short' : ''}</span></span></div></td>
                <td><StateBadge privacy={x.privacy} publishAt={x.publishAt} /></td>
                <td className="num">{count(x.stats.views)}</td>
                <td>{x.studio ? <a href={href({channel, slug: x.studio.slug})} onClick={(e) => e.stopPropagation()}>{x.studio.slug}{x.studio.shortId ? ` · Short ${x.studio.shortId}` : ''}</a> : <span className="muted">–</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {next ? <button className="btn sm" style={{alignSelf: 'center'}} onClick={() => void load(next)}>Load 50 more</button> : null}
    </section>
  </>);
}

// ---- Playlists ----------------------------------------------------------------------------------------------------

function Playlists({channel}: {channel: string}) {
  const {toast} = useStudio();
  const [lists, setLists] = useState<YtPlaylist[] | null>(null);
  const [cur, setCur] = useState<string | null>(null);
  const [items, setItems] = useState<YtItem[] | null>(null);
  const [form, setForm] = useState({title: '', description: '', privacy: 'public'});
  const [add, setAdd] = useState('');
  const [busy, setBusy] = useState(false);
  const load = () => api.yt.playlists(channel).then((r) => setLists(r.playlists), (e) => toast(errText(e), true));
  useEffect(() => { void load(); }, [channel]);
  const p = lists?.find((x) => x.id === cur);
  useEffect(() => {
    if (!cur) { setItems(null); setForm({title: '', description: '', privacy: 'public'}); return; }
    const x = lists?.find((y) => y.id === cur); if (x) setForm({title: x.title, description: x.description, privacy: x.privacy});
    setItems(null); api.yt.items(channel, cur).then((r) => setItems(r.items), (e) => toast(errText(e), true));
  }, [cur]);
  const go = async (f: () => Promise<unknown>, msg: string) => { setBusy(true); try { await f(); toast(msg); } catch (e) { toast(errText(e), true); } finally { setBusy(false); } };
  const move = (i: number, d: -1 | 1) => {
    const it = items![i]; const to = i + d;
    if (!cur || to < 0 || to >= items!.length) return;
    void go(async () => { await api.yt.moveItem(channel, it.id, cur, it.videoId, to); const n = [...items!]; n.splice(i, 1); n.splice(to, 0, it); setItems(n); }, 'Moved');
  };
  const vid = (s: string) => /(?:v=|youtu\.be\/|shorts\/|^)([\w-]{11})(?:\b|$)/.exec(s.trim())?.[1];
  if (!lists) return <div className="empty">Loading…</div>;
  return (
    <div className="cols" style={{display: 'grid', gridTemplateColumns: 'minmax(220px, 320px) 1fr', gap: 16, alignItems: 'start'}}>
      <section className="panel" style={{padding: 16, gap: 6}}>
        <button className={`btn sm${cur === null ? ' inv' : ''}`} onClick={() => setCur(null)}><Icon name="plus" size={14} /> New playlist</button>
        {lists.map((x) => (
          <button key={x.id} className={`btn sm ghost${x.id === cur ? ' on' : ''}`} style={{justifyContent: 'space-between', background: x.id === cur ? 'var(--sf2)' : undefined}} onClick={() => setCur(x.id)}>
            <span style={{textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'}}>{x.title}</span><span className="muted">{x.count}</span>
          </button>
        ))}
      </section>
      <section className="panel">
        <h2>{p ? p.title : 'New playlist'}</h2>
        <div className="field"><label className="mono sm" htmlFor="pl-t">Title</label><input id="pl-t" className="input" maxLength={150} value={form.title} onChange={(e) => setForm({...form, title: e.target.value})} /></div>
        <div className="field"><label className="mono sm" htmlFor="pl-d">Description</label><textarea id="pl-d" className="input" maxLength={5000} value={form.description} onChange={(e) => setForm({...form, description: e.target.value})} /></div>
        <div className="row" style={{gap: 8, flexWrap: 'wrap'}}>
          <select className="pill" value={form.privacy} onChange={(e) => setForm({...form, privacy: e.target.value})} aria-label="Who can see it"><option value="public">Public</option><option value="unlisted">Unlisted</option><option value="private">Private</option></select>
          <button className="btn sm inv" disabled={busy || !form.title.trim()} onClick={() => void go(async () => {
            if (p) await api.yt.savePlaylist(channel, p.id, form); else { const r = await api.yt.newPlaylist(channel, form); setCur(r.id); }
            await load();
          }, p ? 'Saved' : 'Playlist made')}>{p ? 'Save' : 'Make playlist'}</button>
          {p ? <button className="btn sm ghost" style={{color: 'var(--acct)'}} disabled={busy} onClick={() => { if (confirm(`Delete the playlist "${p.title}"? Its videos stay on the channel.`)) void go(async () => { await api.yt.deletePlaylist(channel, p.id); setCur(null); await load(); }, 'Playlist deleted'); }}>Delete playlist</button> : null}
        </div>
        {p ? (<>
          <h2 style={{marginTop: 8}}>Videos in order</h2>
          {!items ? <span className="muted">Loading…</span> : items.length === 0 ? <span className="muted">Empty.</span> : (
            <table className="t"><tbody>{items.map((it, i) => (
              <tr key={it.id} style={{cursor: 'default'}}>
                <td className="num" style={{width: 32}}>{i + 1}</td>
                <td><div style={{display: 'flex', gap: 10, alignItems: 'center'}}>{it.thumbnail ? <img src={it.thumbnail} alt="" width={48} style={{borderRadius: 4}} /> : null}<span>{it.title}</span></div></td>
                <td style={{textAlign: 'right', whiteSpace: 'nowrap'}}>
                  <button className="btn sm ghost" disabled={busy || i === 0} onClick={() => move(i, -1)} aria-label={`Move ${it.title} up`}>↑</button>
                  <button className="btn sm ghost" disabled={busy || i === items.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${it.title} down`}>↓</button>
                  <button className="btn sm ghost" disabled={busy} onClick={() => void go(async () => { await api.yt.removeItem(channel, it.id); setItems(items.filter((y) => y.id !== it.id)); }, 'Removed from playlist')}>Remove</button>
                </td>
              </tr>))}</tbody></table>
          )}
          <div className="row" style={{gap: 8, flexWrap: 'wrap'}}>
            <input className="input" style={{flex: '1 1 260px'}} placeholder="Add a video: its link or id" value={add} onChange={(e) => setAdd(e.target.value)} aria-label="Video link or id to add" />
            <button className="btn sm" disabled={busy || !vid(add)} onClick={() => void go(async () => { await api.yt.addItem(channel, p.id, vid(add)!); setAdd(''); setItems((await api.yt.items(channel, p.id)).items); }, 'Added')}>Add</button>
          </div>
        </>) : null}
      </section>
    </div>
  );
}

// ---- Channel page -------------------------------------------------------------------------------------------------

function ChannelPage({channel, onQuota}: {channel: string; onQuota: (q: Quota) => void}) {
  const {toast} = useStudio();
  const [c, setC] = useState<YtChannel | null>(null);
  const [f, setF] = useState({description: '', keywords: '', country: '', defaultLanguage: '', trailer: ''});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const load = () => api.yt.channel(channel).then((x) => { setC(x); onQuota(x.quota); setF({description: x.description, keywords: x.keywords, country: x.country, defaultLanguage: x.defaultLanguage, trailer: x.trailer}); setErr(null); }, (e) => setErr(errText(e)));
  useEffect(() => { void load(); }, [channel]);
  const go = async (fn: () => Promise<unknown>, msg: string) => { setBusy(true); try { await fn(); toast(msg); await load(); } catch (e) { toast(errText(e), true); } finally { setBusy(false); } };
  if (err) return <p className="failed">{err}</p>;
  if (!c) return <div className="empty">Loading…</div>;
  return (
    <div className="group" style={{gap: 16}}>
      <section className="panel">
        <div className="row" style={{gap: 14, alignItems: 'center'}}>
          {c.avatar ? <img src={c.avatar} alt="" width={56} height={56} style={{borderRadius: '50%'}} /> : null}
          <span style={{display: 'flex', flexDirection: 'column', gap: 2}}><b style={{fontSize: 18}}>{c.title}</b><span className="muted" style={{fontSize: 13}}>{c.handle ?? ''} · {count(c.subscribers)} subscribers · {count(c.videos)} videos</span></span>
        </div>
        <div className="field"><label className="mono sm" htmlFor="ch-d">Description · {f.description.length}/1000</label><textarea id="ch-d" className="input" maxLength={1000} value={f.description} onChange={(e) => setF({...f, description: e.target.value})} /></div>
        <div className="field"><label className="mono sm" htmlFor="ch-k">Keywords (space separated; "quotes" for phrases)</label><input id="ch-k" className="input" maxLength={500} value={f.keywords} onChange={(e) => setF({...f, keywords: e.target.value})} /></div>
        <div className="row" style={{gap: 12, flexWrap: 'wrap'}}>
          <div className="field" style={{flex: '0 1 120px'}}><label className="mono sm" htmlFor="ch-c">Country</label><input id="ch-c" className="input" maxLength={2} placeholder="IN" value={f.country} onChange={(e) => setF({...f, country: e.target.value.toUpperCase()})} /></div>
          <div className="field" style={{flex: '0 1 140px'}}><label className="mono sm" htmlFor="ch-l">Language</label><input id="ch-l" className="input" maxLength={10} placeholder="en" value={f.defaultLanguage} onChange={(e) => setF({...f, defaultLanguage: e.target.value})} /></div>
          <div className="field" style={{flex: '1 1 200px'}}><label className="mono sm" htmlFor="ch-t">Trailer for new visitors (video id)</label><input id="ch-t" className="input" maxLength={11} value={f.trailer} onChange={(e) => setF({...f, trailer: e.target.value.trim()})} /></div>
        </div>
        <button className="btn sm inv" style={{alignSelf: 'flex-start'}} disabled={busy} onClick={() => void go(() => api.yt.saveChannel(channel, f), 'Channel page saved')}>{busy ? 'Saving…' : 'Save to YouTube'}</button>
      </section>
      <section className="panel">
        <h2>Banner</h2>
        {c.banner ? <img src={`${c.banner}=w1060`} alt="Current banner" style={{width: '100%', borderRadius: 12, aspectRatio: '6.2/1', objectFit: 'cover'}} /> : <span className="muted">No banner.</span>}
        <span className="muted" style={{fontSize: 13}}>2048 × 1152 px or larger, 6 MB at most. Keep text and logos inside the middle 1235 × 338 px: that is all a phone shows.</span>
        <label className="btn sm" style={{alignSelf: 'flex-start', cursor: 'pointer'}}>{busy ? 'Uploading…' : 'Upload a new banner'}<input type="file" accept="image/png,image/jpeg" hidden disabled={busy} onChange={(e) => { const x = e.target.files?.[0]; if (x) void go(() => api.yt.image(channel, 'banner', x), 'Banner changed'); }} /></label>
      </section>
      <section className="panel">
        <h2>Watermark</h2>
        <span className="muted" style={{fontSize: 13}}>The small subscribe badge in the corner of every video, for the last 15 seconds. Square PNG, 150 × 150 px, 1 MB at most.</span>
        <div className="row" style={{gap: 8}}>
          <label className="btn sm" style={{cursor: 'pointer'}}>Upload watermark<input type="file" accept="image/png,image/jpeg" hidden disabled={busy} onChange={(e) => { const x = e.target.files?.[0]; if (x) void go(() => api.yt.image(channel, 'watermark', x), 'Watermark set'); }} /></label>
          <button className="btn sm ghost" disabled={busy} onClick={() => { if (confirm('Remove the watermark from all videos?')) void go(() => api.yt.removeWatermark(channel), 'Watermark removed'); }}>Remove</button>
        </div>
      </section>
      <TodoPanel items={c.todo} />
    </div>
  );
}

export function TodoPanel({items, onTick}: {items: {id: string; label: string; why: string; url: string; done?: string}[]; onTick?: (id: string, done: boolean) => void}) {
  if (!items.length) return null;
  return (
    <section className="panel" style={{gap: 10}}>
      <h2>Do in YouTube</h2>
      <span className="muted" style={{fontSize: 13}}>YouTube has no API for these, so they stay in YouTube Studio. Each link opens the right page.</span>
      {items.map((t) => (
        <div key={t.id} className="kv">
          <span style={{display: 'flex', gap: 10, alignItems: 'flex-start'}}>
            {onTick ? <input type="checkbox" checked={!!t.done} onChange={(e) => onTick(t.id, e.target.checked)} aria-label={`Done: ${t.label}`} style={{marginTop: 4}} /> : null}
            <span style={{display: 'flex', flexDirection: 'column', gap: 2}}><span style={t.done ? {textDecoration: 'line-through', opacity: .6} : undefined}>{t.label}</span><span className="muted" style={{fontSize: 12}}>{t.why}</span></span>
          </span>
          <a className="btn sm" href={t.url} target="_blank" rel="noreferrer">Open <Icon name="ext" size={13} /></a>
        </div>
      ))}
    </section>
  );
}

/** A reply the channel posted: Edit changes it on YouTube (comments.update, 50 units), after a confirm. */
function MyReply({channel, reply, busy, onSave}: {channel: string; reply: {id: string; text: string}; busy: boolean; onSave: (text: string) => Promise<boolean>}) {
  const [text, setText] = useState<string | null>(null);
  if (text === null) return (
    <div className="my-reply" style={{fontSize: 14}}><b>You</b><CommentText small channel={channel} id={reply.id} text={reply.text} />
      <button className="btn sm ghost" style={{alignSelf: 'flex-start'}} onClick={() => setText(reply.text)} aria-label="Edit your reply">Edit</button></div>
  );
  const changed = text.trim() && text.trim() !== reply.text.trim();
  return (
    <div className="my-reply editing group" style={{gap: 6}}>
      <b style={{fontSize: 14}}>You</b>
      <textarea className="input" style={{minHeight: 60}} value={text} onChange={(e) => setText(e.target.value)} aria-label="Your reply" autoFocus />
      <div className="row" style={{gap: 8}}>
        <button className="btn sm ghost" onClick={() => setText(null)}>Cancel</button>
        <button className="btn sm inv" disabled={busy || !changed} onClick={() => {
          if (confirm('Change this reply on YouTube? Viewers see it marked as edited.')) void onSave(text.trim()).then((ok) => { if (ok) setText(null); });
        }}>{busy ? 'Saving…' : 'Save on YouTube'}</button>
      </div>
    </div>
  );
}

// ---- Comments -----------------------------------------------------------------------------------------------------

function Comments({channel, onQuota}: {channel: string; onQuota: (q: Quota) => void}) {
  const {toast} = useStudio();
  const [mode, setMode] = useState<'reply' | 'all' | 'heldForReview' | 'likelySpam'>('reply');
  const [threads, setThreads] = useState<YtThread[] | null>(null);
  const [next, setNext] = useState<string | undefined>();
  const [draft, setDraft] = useState<Record<string, string>>({});
  // Claude's drafts per comment, oldest first, so a redraft never loses one the owner liked better.
  const [drafts, setDrafts] = useState<Record<string, string[]>>({});
  const [change, setChange] = useState<Record<string, string>>({});
  const addDraft = (id: string, text: string) => { setDrafts((d) => ({...d, [id]: [...(d[id] ?? []), text]})); setDraft((d) => ({...d, [id]: text})); };
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const status = mode === 'heldForReview' || mode === 'likelySpam' ? mode : undefined;
  const load = async (page?: string) => {
    try { const r = await api.yt.comments(channel, {...(status ? {status} : {}), ...(page ? {page} : {})}); setThreads((x) => (page ? [...(x ?? []), ...r.threads] : r.threads)); setNext(r.next); onQuota(r.quota); setErr(null); }
    catch (e) { setErr(errText(e)); }
  };
  useEffect(() => { setThreads(null); void load(); }, [channel, mode]);
  const shown = (threads ?? []).filter((t) => mode !== 'reply' || t.needsReply);
  const go = async (id: string, fn: () => Promise<unknown>, msg: string) => { setBusy(id); try { await fn(); toast(msg); return true; } catch (e) { toast(errText(e), true); return false; } finally { setBusy(null); } };
  return (
    <section className="panel">
      <div className="seg" role="group" aria-label="Which comments">
        {([['reply', 'Needs a reply'], ['all', 'All'], ['heldForReview', 'Held for review'], ['likelySpam', 'Likely spam']] as const).map(([k, l]) => <button key={k} className={`btn sm${mode === k ? ' on' : ''}`} onClick={() => setMode(k)}>{l}</button>)}
      </div>
      {err ? <p className="failed">{err}</p> : !threads ? <div className="empty">Loading…</div> : shown.length === 0 ? <span className="muted">Nothing here{mode === 'reply' ? ': every comment has your reply' : ''}.</span> : shown.map((t) => (
        <div key={t.id} className="job" style={{gap: 8}}>
          <div className="h"><b>{t.author}</b><span className="mono sm">{when(t.at)}</span></div>
          <span className="muted" style={{fontSize: 12}}>on {t.videoTitle || t.videoId}{t.likes ? ` · ${t.likes} likes` : ''}</span>
          <CommentText channel={channel} id={t.id} text={t.text} />
          {t.replies.length ? <div className="group" style={{gap: 6, paddingLeft: 14, borderLeft: '2px solid var(--line)'}}>{t.replies.map((r) => r.mine ? <MyReply key={r.id} channel={channel} reply={r} busy={busy === r.id}
            onSave={(text) => go(r.id, async () => { const x = await api.yt.editReply(channel, r.id, text); onQuota(x.quota);
              setThreads((ts) => (ts ?? []).map((th) => th.id !== t.id ? th : {...th, replies: th.replies.map((y) => y.id === r.id ? {...y, text: x.text} : y)})); }, 'Reply changed on YouTube')} />
            : <div key={r.id} style={{fontSize: 14}}><b>{r.author}</b><CommentText small channel={channel} id={r.id} text={r.text} /></div>)}</div> : null}
          {status ? (
            <div className="row" style={{gap: 8}}>
              <button className="btn sm inv" disabled={busy === t.id} onClick={() => void go(t.id, async () => { await api.yt.moderate(channel, [t.id], 'published'); setThreads(threads.filter((x) => x.id !== t.id)); }, 'Published')}>Publish</button>
              <button className="btn sm" disabled={busy === t.id} onClick={() => void go(t.id, async () => { await api.yt.moderate(channel, [t.id], 'rejected'); setThreads(threads.filter((x) => x.id !== t.id)); }, 'Removed')}>Remove</button>
            </div>
          ) : (<>
            <textarea className="input" style={{minHeight: 70}} placeholder="Your reply" value={draft[t.id] ?? ''} onChange={(e) => setDraft({...draft, [t.id]: e.target.value})} aria-label={`Reply to ${t.author}`} />
            <ReplyEnglish channel={channel} text={draft[t.id] ?? ''} comment={t.text} setText={(x) => setDraft((d) => ({...d, [t.id]: x}))} disabled={busy === t.id} />
            {(drafts[t.id]?.length ?? 0) > 1 ? (
              <div className="row draft-versions" style={{gap: 6, flexWrap: 'wrap'}} role="group" aria-label="Claude's drafts">
                <span className="mono sm">Drafts</span>
                {drafts[t.id].map((x, k) => <button key={k} className={`btn sm${draft[t.id] === x ? ' on' : ''}`} onClick={() => setDraft((d) => ({...d, [t.id]: x}))} title={x}>{k + 1}</button>)}
              </div>
            ) : null}
            {(
              <div className="row redraft" style={{gap: 8}}>
                <input className="input" style={{flex: 1}} placeholder={(draft[t.id] ?? '').trim() ? 'Tell Claude what to change: shorter, warmer, add the full video link…' : 'Tell Claude what to write: thank them, add the full video link…'} value={change[t.id] ?? ''}
                  onChange={(e) => setChange({...change, [t.id]: e.target.value})} aria-label={`What to change in the reply to ${t.author}`}
                  onKeyDown={(e) => { if (e.key === 'Enter' && (change[t.id] ?? '').trim()) (e.currentTarget.nextElementSibling as HTMLButtonElement | null)?.click(); }} />
                <button className="btn sm" disabled={busy === t.id || !(change[t.id] ?? '').trim()} onClick={() => void go(t.id, async () => {
                  const r = await api.yt.draftReply(channel, {text: t.text, author: t.author, videoTitle: t.videoTitle, videoId: t.videoId, context: t.replies.map((x) => `${x.mine ? 'Channel' : x.author}: ${x.text}`).join('\n'),
                    ...((draft[t.id] ?? '').trim() ? {previous: draft[t.id]} : {}), change: change[t.id]});
                  if ((draft[t.id] ?? '').trim() && !drafts[t.id]?.includes(draft[t.id])) setDrafts((d) => ({...d, [t.id]: [...(d[t.id] ?? []), draft[t.id]]}));
                  addDraft(t.id, r.text); setChange((c) => ({...c, [t.id]: ''}));
                }, 'Claude wrote the reply your way: read it, edit, then Send')}>{busy === t.id ? 'Working…' : (draft[t.id] ?? '').trim() ? 'Redraft' : 'Draft'}</button>
              </div>
            )}
            <div className="row" style={{gap: 8, flexWrap: 'wrap'}}>
              <button className="btn sm" disabled={busy === t.id} onClick={() => void go(t.id, async () => {
                const r = await api.yt.draftReply(channel, {text: t.text, author: t.author, videoTitle: t.videoTitle, videoId: t.videoId, context: t.replies.map((x) => `${x.mine ? 'Channel' : x.author}: ${x.text}`).join('\n')});
                addDraft(t.id, r.text);
              }, 'Claude drafted a reply: read it, edit, then Send')}>{busy === t.id ? 'Working…' : 'Draft with Claude'}</button>
              <button className="btn sm inv" disabled={busy === t.id || !(draft[t.id] ?? '').trim()} onClick={() => void go(t.id, async () => {
                await api.yt.reply(channel, t.id, draft[t.id]); setDraft((d) => ({...d, [t.id]: ''})); setDrafts((d) => ({...d, [t.id]: []})); await load();
              }, 'Reply posted')}>Send reply</button>
              <a className="btn sm ghost" href={`https://www.youtube.com/watch?v=${t.videoId}&lc=${t.id}`} target="_blank" rel="noreferrer" title="Heart or pin it on YouTube (no API)">Heart or pin <Icon name="ext" size={13} /></a>
              {!t.mine ? <button className="btn sm ghost" disabled={busy === t.id} onClick={() => { if (confirm('Hide this comment? YouTube rejects it, so nobody else sees it.')) void go(t.id, async () => { await api.yt.moderate(channel, [t.id], 'rejected'); setThreads(threads.filter((x) => x.id !== t.id)); }, 'Comment hidden'); }}>Hide</button> : null}
            </div>
          </>)}
        </div>
      ))}
      {next ? <button className="btn sm" style={{alignSelf: 'center'}} onClick={() => void load(next)}>Load more</button> : null}
    </section>
  );
}
