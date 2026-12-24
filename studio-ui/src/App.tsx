/** The studio shell: header (the pages in NAV, channel switcher, theme and power) and the page for the route. */
import {createContext, useCallback, useContext, useEffect, useState} from 'react';
import type {WorkspaceInfo} from '../../src/studio/api-types';
import {api} from './api';
import {go, href, useRoute, type Page} from './route';
import {Icon} from './icons';
import {Home} from './views/Home';
import {Ideas} from './views/Ideas';
import {NewVideo} from './views/NewVideo';
import {IdeaTalk} from './views/IdeaTalk';
import {Video} from './views/Video';
import {Settings} from './views/settings/Settings';
import {YouTubePage} from './views/YouTube';
import {NewChannel} from './views/NewChannel';
import {Bell} from './parts/Notify';
import {VideoList} from './parts/VideoList';
import {Templates} from './views/Templates';
import {LibraryPage} from './views/Library';
import {Styles} from './views/Styles';
import type {StudioInfo} from '../../src/studio/api-types';

type Toast = {text: string; err?: boolean} | null;
const Ctx = createContext<{toast: (text: string, err?: boolean) => void; ws: WorkspaceInfo | null; reload: () => void; title: (t?: string) => void}>({toast: () => {}, ws: null, reload: () => {}, title: () => {}});
export const useStudio = () => useContext(Ctx);
export const errText = (e: unknown) => (e as Error).message ?? String(e);

const THEME = 'vp-studio-theme';
/** The build this page was loaded with (undefined in dev). */
const MINE = document.querySelector<HTMLScriptElement>('script[src*="assets/index-"]')?.src.split('/').pop();
const CH = 'vp-studio-channel';
const LAUNCHER = 'vp-studio-launcher-path';
const store = {get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } }};

/** The studio's pages, in the header and in the menu drawer. `on` = the routes that belong to it (no page = videos). */
const NAV: {name: string; to: (channel?: string) => string; on: (Page | undefined)[]}[] = [
  {name: 'Videos', to: (channel) => href({channel}), on: [undefined, 'new']},
  {name: 'Ideas', to: (channel) => href({page: 'ideas', channel}), on: ['ideas', 'idea']},
  {name: 'Library', to: () => href({page: 'templates'}), on: ['templates', 'styles', 'library']},
  {name: 'YouTube', to: (channel) => href({page: 'youtube', channel}), on: ['youtube']},
  {name: 'Settings', to: (channel) => href({page: 'settings', section: 'profile', channel}), on: ['settings']},
];

/** Below this, the studio warns on every page: a full 1080p render is about 8 GB. */
const LOW_DISK = 10e9;
export function App() {
  const r = useRoute();
  const [ws, setWs] = useState<WorkspaceInfo | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast>(null);
  const [theme, setTheme] = useState(store.get(THEME) === 'light' ? 'light' : 'dark');
  const [open, setOpen] = useState(false);
  const [power, setPower] = useState<StudioInfo | null>(null);
  const [info, setInfo] = useState<StudioInfo | null>(null);
  const [going, setGoing] = useState<'restart' | 'stop' | 'start' | null>(null);
  // the launcher (the always-on page that starts the studio): remembered, so Start studio works while the studio is down
  const [launcher, setLauncher] = useState<string | null>(store.get(LAUNCHER));
  useEffect(() => {
    if (!power) return;
    const off = (e: MouseEvent) => { if (!(e.target as Element).closest('.menu, .more')) setPower(null); };
    document.addEventListener('mousedown', off); return () => document.removeEventListener('mousedown', off);
  }, [power]);
  // the channel menu closes on a click anywhere else
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => { if (!(e.target as Element).closest('.menu, .chip')) setOpen(false); };
    // the channel menu also lists the workspaces (this computer only)
    api.studio().then((s) => { setInfo(s); if (s.launcher && !ws?.client?.remote) fetch(`${s.launcher}/workspaces`).then((r) => r.json()).then(setSpaces, () => setSpaces(null)); }, () => {});
    document.addEventListener('mousedown', off); return () => document.removeEventListener('mousedown', off);
  }, [open]);
  const [title, setTitle] = useState<string | undefined>();
  // the library drawer (on a video's page, and the whole menu on narrow screens)
  const [lib, setLib] = useState(false);
  // Sticky things (library, steps, side menus, drawers) sit under the header: they read its real height.
  useEffect(() => {
    const h = document.querySelector('header.top') as HTMLElement | null;
    if (!h) return;
    const set = () => document.documentElement.style.setProperty('--toph', `${h.offsetHeight}px`);
    set(); const o = new ResizeObserver(set); o.observe(h); return () => o.disconnect();
  }, []);
  useEffect(() => { setLib(false); }, [r.slug, r.channel, r.page]);
  // workspaces, from the launcher (this computer only): switch without going to the setup page
  const [spaces, setSpaces] = useState<{current?: string; workspaces: {dir: string; name: string}[]} | null>(null);
  const reload = useCallback(() => { api.workspace().then((w) => { setWs(w); setErr(null); setGoing((g) => (g === 'stop' ? g : null)); }, (e) => setErr(errText(e))); }, []);
  // Faster while it restarts or starts, so the page comes back as soon as the studio does.
  useEffect(() => { reload(); const t = setInterval(reload, going && going !== 'stop' ? 1500 : 8000); return () => clearInterval(t); }, [reload, going]);
  const openPower = () => {
    if (power) return setPower(null);
    api.studio().then((s) => {
      setPower(s); setInfo(s);
      if (s.launcher) { store.set(LAUNCHER, s.launcher); setLauncher(s.launcher); }
    }, (e) => toastFn(errText(e), true));
  };
  const switchTo = async (dir: string) => {
    const s = info; setOpen(false);
    if (s?.working) return toastFn(`The studio is working (${s.working}): switch when it is done.`, true);
    try {
      const r = await fetch(`${s?.launcher}/workspace`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({dir})});
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? r.statusText);
      setGoing('restart'); location.hash = '#/'; setTimeout(reload, 1500);
    } catch (e) { toastFn(errText(e), true); }
  };
  const act = async (what: 'restart' | 'stop') => {
    const s = power; setPower(null);
    if (s?.working && !confirm(`${s.working === 'The lead' ? 'The lead is answering' : `${s.working} running`}. ${what === 'stop' ? 'Stop' : 'Restart'} the studio anyway? It stops that work.`)) return;
    if (what === 'stop' && !confirm(launcher ? 'Stop the studio? Start it again from this page.' : 'Stop the studio? To start it again you will need a terminal (vp studio), or install the background service: vp studio service install.')) return;
    try { await api.studioAction(what, !!s?.working); setGoing(what); setTimeout(reload, 1200); }
    catch (e) { toastFn(errText(e), true); }
  };
  const start = async () => {
    if (!launcher) return;
    setGoing('start');
    // the launcher holds this address while the studio is stopped; the studio coming back is the answer
    try { await fetch(`${launcher}/start`, {method: 'POST'}); } catch { setGoing(null); toastFn('The launcher is not answering either: start the studio with vp studio', true); }
  };
  const here = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  const startBtn = launcher && here ? <button className="btn sm" onClick={start} disabled={going === 'start'}>{going === 'start' ? 'Starting…' : 'Start studio'}</button> : null;
  const downText = going === 'stop' ? 'The studio is stopped.' : going ? 'The studio is restarting…' : 'The studio server is not answering, so this page may be out of date.';
  useEffect(() => { document.documentElement.setAttribute('data-theme', theme); store.set(THEME, theme); document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme === 'light' ? '#f2f2f2' : '#000000'); }, [theme]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), toast.err ? 7000 : 3500); return () => clearTimeout(t); }, [toast]);
  useEffect(() => { document.title = title ? `${title} · Studio` : 'Studio'; }, [title]);

  const chans = ws?.channels ?? [];
  const chId = r.channel && chans.some((c) => c.id === r.channel) ? r.channel : chans.find((c) => c.id === store.get(CH))?.id ?? chans[0]?.id;
  useEffect(() => { if (chId) store.set(CH, chId); }, [chId]);
  const ch = chans.find((c) => c.id === chId);
  const page = r.page, inVideo = !page && !!r.slug;
  const links = (cls?: string, done?: () => void) => NAV.map((n) => <a key={n.name} className={cls} href={n.to(chId)} aria-current={n.on.includes(page) ? 'page' : undefined} onClick={done}>{n.name}</a>);
  /** Another channel, on the same page: its ideas, its YouTube, its settings; from a video, its videos. */
  const toChannel = (id: string) => go(page === 'settings' ? {page, section: r.section, channel: id} : page === 'ideas' || page === 'youtube' || page === 'new' ? {page, channel: id, ...(page === 'youtube' ? {slug: r.slug} : {})} : {channel: id});
  const toastFn = useCallback((text: string, e?: boolean) => setToast({text, err: e}), []);

  return (
    <Ctx.Provider value={{toast: toastFn, ws, reload, title: setTitle}}>
      <div className="app">
        <header className="top">
          <div className="top-l">
            {chId ? <button className={`round lib-btn${inVideo ? '' : ' nav-only'}`} onClick={() => setLib(!lib)} aria-expanded={lib} aria-label="Menu and videos" title="Menu and videos"><Icon name="library" /></button> : null}
            <a className="brand" href={href({channel: chId})} aria-label="Studio home"><span className="dot" /><b>Studio</b></a>
            {chans.length ? (
              <div className="chip-wrap">
                <button className="chip" onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="menu">
                  <span className="sr">Channel</span><span className="avatar" aria-hidden>{(ch?.name ?? '?').charAt(0).toUpperCase()}</span><span className="chip-name">{ch?.name ?? 'Channel'}</span> <Icon name="down" size={14} />
                </button>
                {open ? (
                  <div className="menu ch-menu" role="menu" onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}>
                    <div className="mono sm" style={{cursor: 'default'}}>Channels</div>
                    {chans.map((c) => {
                      const waiting = c.videos.filter((x) => x.waiting && !x.dropped).length;
                      return (
                        <button key={c.id} role="menuitem" className={c.id === chId ? 'on' : ''} onClick={() => { setOpen(false); toChannel(c.id); }}>
                          {c.name} {c.id === chId ? <Icon name="check" size={14} /> : waiting ? <span className="muted" style={{fontSize: 12}}>{waiting} waiting</span> : null}
                        </button>
                      );
                    })}
                    <a className="sep" role="menuitem" href={href({page: 'settings', section: 'profile', channel: chId})} onClick={() => setOpen(false)}>{ch?.name ?? 'Channel'} settings</a>
                    <a role="menuitem" href={href({page: 'new-channel'})} onClick={() => setOpen(false)}><Icon name="plus" size={14} /> New channel</a>
                    {spaces && spaces.workspaces.length > 1 && !ws?.client?.remote ? (<>
                      <div className="mono sm sep" style={{cursor: 'default'}}>Workspace</div>
                      {spaces.workspaces.map((w) => (
                        <button key={w.dir} role="menuitem" className={w.dir === spaces.current ? 'on' : ''} title={w.dir} onClick={() => (w.dir === spaces.current ? setOpen(false) : void switchTo(w.dir))}>
                          {w.name} {w.dir === spaces.current ? <Icon name="check" size={14} /> : null}
                        </button>
                      ))}
                    </>) : null}
                  </div>
                ) : null}
              </div>
            ) : null}
            <nav className="nav" aria-label="Studio">{links('mono')}</nav>
          </div>
          {inVideo && title ? <span className="top-title">{title}</span> : null}
          <div className="top-r">
            {inVideo ? <div id="top-actions" className="top-actions" /> : null}
            {inVideo ? null : (() => {
              // Background work on any video (an archive, a render, Claude): shown on every page, not only on that video's.
              const busy = chans.flatMap((c) => c.videos.filter((v) => v.busy && !v.dropped).map((v) => ({c: c.id, v})));
              return busy.length ? <a className="pill-btn busy" href={href({channel: busy[0].c, slug: busy[0].v.slug})} title={busy.map((b) => `${b.v.job ?? 'Working'}: ${b.v.title}`).join('\n')}>
                <span className="dot live" /><span className="lbl">{busy[0].v.job ?? 'Working'}{busy.length > 1 ? ` +${busy.length - 1}` : ''}</span></a> : null;
            })()}
            <Bell channel={chId} />
            <button className="round more" onClick={openPower} aria-expanded={!!power} aria-haspopup="menu" aria-label="Studio: theme, restart or stop" title="Theme, restart or stop the studio"><Icon name="power" size={18} /></button>
            {power ? (
              <div className="menu power-menu" role="menu" onKeyDown={(e) => e.key === 'Escape' && setPower(null)}>
                <div className="mono sm" style={{cursor: 'default', flexDirection: 'column', alignItems: 'flex-start', gap: 4}}>
                  <span>Studio running since {new Date(power.startedAt).toLocaleString([], {dateStyle: 'medium', timeStyle: 'short'})}</span>
                  {power.working ? <span style={{color: 'var(--acct)'}}>Working now: {power.working}</span> : null}
                  {!power.launcher ? <span className="muted" style={{textTransform: 'none', letterSpacing: 0}}>Tip: run <code>vp studio service install</code> once, so it starts at login and has a Start page.</span> : null}
                </div>
                <button role="menuitem" onClick={() => { setTheme(theme === 'dark' ? 'light' : 'dark'); setPower(null); }}>{theme === 'dark' ? 'Light theme' : 'Dark theme'} <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={16} /></button>
                {power.launcher && !ws?.client?.remote ? <a role="menuitem" href={`${power.launcher}/setup`}>Workspaces and setup</a> : null}
                {power.canRestart ? <button role="menuitem" className="sep" onClick={() => act('restart')}>Restart studio</button> : null}
                {ws?.client?.remote ? <span className="muted sm" style={{cursor: 'default'}}>Stop is on the studio computer only, so a phone can't leave it stopped.</span> : <button role="menuitem" onClick={() => act('stop')}>Stop studio</button>}
              </div>
            ) : null}
          </div>
        </header>
        {ws?.disk && ws.disk.free < LOW_DISK && !err ? <div className="offline" role="alert"><span className="dot" />Only {(ws.disk.free / 1e9).toFixed(1)} GB left on this computer. Renders stop when it fills. <a href={href({page: 'settings', section: 'computer', channel: chId})}>Free some space</a></div> : null}
        {ws?.backup && !err ? <div className="offline" role="alert"><span className="dot" /><span>{ws.backup.error ? 'The last backup failed.' : 'The daily backup has stopped running.'} {ws.backup.lastOk ? `Your last good copy is from ${new Date(ws.backup.lastOk).toLocaleDateString(undefined, {day: 'numeric', month: 'long'})}.` : 'There is no good copy yet.'}{ws.backup.error ? <details><summary>Why</summary>{ws.backup.error}</details> : null}</span>
          <button className="btn sm" disabled={ws.backup.running} onClick={() => api.backUpNow().then(reload, (e) => toastFn(errText(e), true))}>{ws.backup.running ? 'Backing up…' : 'Back up now'}</button></div> : null}
        {ws?.build && !err && MINE && ws.build !== MINE ? <div className="offline" role="status"><span className="dot" />The studio was updated. This page is the old version. <button className="btn sm" onClick={() => location.reload()}>Reload</button></div> : null}
        {err && ws ? <div className="offline" role="alert"><span className="dot" />{downText} {startBtn ?? (going && going !== 'stop' ? null : <>Start it again with <code>vp studio</code>.</>)}</div> : null}
        {err && !ws ? <div className="page"><h1>{going === 'stop' ? 'The studio is stopped' : 'The studio server is not answering'}</h1>{startBtn ? <p>{startBtn}</p> : <p className="muted">{err === 'stopped' ? '' : `${err}. `}Start it again with <code>vp studio</code>.</p>}</div>
          : !ws ? <div className="empty">Loading…</div>
          : page === 'new-channel' ? <NewChannel />
          : page === 'templates' ? <Templates id={r.template} from={r.template === '_from' && r.channel && r.slug ? {channel: r.channel, slug: r.slug} : undefined} example={r.template === '_example' && r.channel && r.slug ? {channel: r.channel, style: r.slug} : undefined} defaultChannel={chId} />
          : page === 'library' ? <LibraryPage tab={r.slug} channel={chId} />
          : page === 'styles' ? <Styles id={r.style} />
          : page === 'settings' ? <Settings section={r.section} channel={chId} />
          : !chId ? <NoChannel />
          : page === 'ideas' ? <Ideas channel={chId} />
          : page === 'idea' && r.slug ? <IdeaTalk channel={chId} id={r.slug} />
          : page === 'new' ? <NewVideo key={`${chId}/${r.slug ?? ''}`} channel={chId} idea={r.slug} />
          : page === 'youtube' ? <YouTubePage channel={chId} tab={r.slug} />
          : r.slug ? <Video key={`${chId}/${r.slug}`} channel={chId} slug={r.slug} />
          : <Home channel={chId} />}
        {lib && chId && ws ? <div className="lib-drawer" onKeyDown={(e) => e.key === 'Escape' && setLib(false)}>
          <div className="drawer-body">
            <nav className="drawer-nav" aria-label="Studio menu">{links(undefined, () => setLib(false))}</nav>
            <VideoList channel={chId} slug={r.slug} onPick={() => setLib(false)} />
          </div>
          <div className="scrim" onClick={() => setLib(false)} /></div> : null}
        {toast ? <div className={`toast${toast.err ? ' err' : ''}`} role="status">{toast.text}</div> : null}
      </div>
    </Ctx.Provider>
  );
}

const NoChannel = () => (
  <div className="start"><div className="start-in hero">
    <h1>Set up your first channel</h1>
    <p>A channel is a folder with its own instructions, voice and YouTube account. The studio makes one for you.</p>
    <div><a className="btn red" href={href({page: 'new-channel'})}>New channel</a></div>
  </div></div>
);
