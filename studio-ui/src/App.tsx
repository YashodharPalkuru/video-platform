/** The studio shell: header (Videos, Analytics, Setup, channel switcher, theme) and the page for the route. */
import {createContext, useCallback, useContext, useEffect, useState} from 'react';
import type {WorkspaceInfo} from '../../src/studio/api-types';
import {api} from './api';
import {go, href, useRoute} from './route';
import {Icon} from './icons';
import {Start} from './views/Start';
import {Video} from './views/Video';
import {ChannelPage, Setup} from './views/Setup';
import {AnalyticsPage} from './views/Analytics';
import {NewChannel} from './views/NewChannel';
import {Library} from './parts/Library';
import {Templates} from './views/Templates';
import type {StudioInfo} from '../../src/studio/api-types';

type Toast = {text: string; err?: boolean} | null;
const Ctx = createContext<{toast: (text: string, err?: boolean) => void; ws: WorkspaceInfo | null; reload: () => void; title: (t?: string) => void}>({toast: () => {}, ws: null, reload: () => {}, title: () => {}});
export const useStudio = () => useContext(Ctx);
export const errText = (e: unknown) => (e as Error).message ?? String(e);

const THEME = 'vp-studio-theme';
const CH = 'vp-studio-channel';
const LAUNCHER = 'vp-studio-launcher-path';
const store = {get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } }};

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
  const [going, setGoing] = useState<'restart' | 'stop' | 'start' | null>(null);
  // the launcher (the always-on page that starts the studio): remembered, so Start studio works while the studio is down
  const [launcher, setLauncher] = useState<string | null>(store.get(LAUNCHER));
  useEffect(() => {
    if (!power) return;
    const off = (e: MouseEvent) => { if (!(e.target as Element).closest('.menu, .power')) setPower(null); };
    document.addEventListener('mousedown', off); return () => document.removeEventListener('mousedown', off);
  }, [power]);
  // the channel menu closes on a click anywhere else
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => { if (!(e.target as Element).closest('.menu, .chip')) setOpen(false); };
    document.addEventListener('mousedown', off); return () => document.removeEventListener('mousedown', off);
  }, [open]);
  const [title, setTitle] = useState<string | undefined>();
  // the library drawer (on a video's page and on narrow screens; beside the Videos page on wide ones)
  const [lib, setLib] = useState(false);
  useEffect(() => { setLib(false); }, [r.slug, r.channel, r.page]);
  // workspaces, from the launcher (this computer only): switch without going to the setup page
  const [spaces, setSpaces] = useState<{current?: string; workspaces: {dir: string; name: string}[]} | null>(null);
  const reload = useCallback(() => { api.workspace().then((w) => { setWs(w); setErr(null); setGoing((g) => (g === 'stop' ? g : null)); }, (e) => setErr(errText(e))); }, []);
  // Faster while it restarts or starts, so the page comes back as soon as the studio does.
  useEffect(() => { reload(); const t = setInterval(reload, going && going !== 'stop' ? 1500 : 8000); return () => clearInterval(t); }, [reload, going]);
  const openPower = () => {
    if (power) return setPower(null);
    api.studio().then((s) => {
      setPower(s);
      if (s.launcher) {
        store.set(LAUNCHER, s.launcher); setLauncher(s.launcher);
        if (!ws?.client?.remote) fetch(`${s.launcher}/workspaces`).then((r) => r.json()).then(setSpaces, () => setSpaces(null));
      }
    }, (e) => toastFn(errText(e), true));
  };
  const switchTo = async (dir: string) => {
    const s = power; setPower(null);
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
    if (s?.working && !confirm(`${s.working === 'Claude' ? 'Claude is answering' : `${s.working} running`}. ${what === 'stop' ? 'Stop' : 'Restart'} the studio anyway? It stops that work.`)) return;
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
  const page = r.page ?? 'videos';
  const toastFn = useCallback((text: string, e?: boolean) => setToast({text, err: e}), []);

  return (
    <Ctx.Provider value={{toast: toastFn, ws, reload, title: setTitle}}>
      <div className="app">
        <header className="top">
          <div className="top-l">
            {chId && (page === 'videos') ? <button className={`round lib-btn${r.slug ? "" : " home"}`} onClick={() => setLib(!lib)} aria-expanded={lib} aria-label="Library: all videos" title="All videos"><Icon name="library" /></button> : null}
            <a className="brand" href={href({channel: chId})}><span className="dot" /><b>Studio</b></a>
            <nav className="nav" aria-label="Studio">
              <a className="mono" href={href({channel: chId})} aria-current={page === 'videos' ? 'page' : undefined}>Videos</a>
              <a className="mono" href={href({page: 'templates'})} aria-current={page === 'templates' ? 'page' : undefined}>Templates</a>
              <a className="mono" href={href({page: 'analytics', channel: chId})} aria-current={page === 'analytics' ? 'page' : undefined}>Analytics</a>
              <a className="mono" href={href({page: 'setup', channel: chId})} aria-current={page === 'setup' || page === 'new-channel' ? 'page' : undefined}>Setup</a>
            </nav>
          </div>
          {r.slug && title ? <span className="top-title">{title}</span> : null}
          <div className="top-r">
            {chans.length ? (
              <button className="chip" onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="menu">
                <span className="avatar">{(ch?.name ?? '?').charAt(0).toUpperCase()}</span><span className="chip-name">{ch?.name ?? 'Channel'}</span> <Icon name="down" size={14} />
              </button>
            ) : null}
            {open ? (
              <div className="menu" role="menu" onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}>
                <div className="mono sm" style={{cursor: 'default'}}>Your channels</div>
                {chans.map((c) => {
                  const waiting = c.videos.filter((x) => x.waiting).length;
                  return (
                    <button key={c.id} role="menuitem" className={c.id === chId ? 'on' : ''} onClick={() => { setOpen(false); go({channel: c.id}); }}>
                      {c.name} {c.id === chId ? <Icon name="check" size={14} /> : waiting ? <span className="muted" style={{fontSize: 12}}>{waiting} waiting</span> : null}
                    </button>
                  );
                })}
                <a className="sep" role="menuitem" href={href({page: 'channel', channel: chId})} onClick={() => setOpen(false)}>{ch?.name ?? 'Channel'} settings</a>
                <a role="menuitem" href={href({page: 'new-channel'})} onClick={() => setOpen(false)}><Icon name="plus" size={14} /> New channel</a>
              </div>
            ) : null}
            <button className="round power" onClick={openPower} aria-expanded={!!power} aria-haspopup="menu" aria-label="Studio server: restart or stop" title="Restart or stop the studio"><Icon name="power" /></button>
            {power ? (
              <div className="menu power-menu" role="menu" onKeyDown={(e) => e.key === 'Escape' && setPower(null)}>
                <div className="mono sm" style={{cursor: 'default', flexDirection: 'column', alignItems: 'flex-start', gap: 4}}>
                  <span>Studio running since {new Date(power.startedAt).toLocaleString([], {dateStyle: 'medium', timeStyle: 'short'})}</span>
                  {power.working ? <span style={{color: 'var(--acct)'}}>Working now: {power.working}</span> : null}
                  {!power.launcher ? <span className="muted" style={{textTransform: 'none', letterSpacing: 0}}>Tip: run <code>vp studio service install</code> once, so it starts at login and has a Start page.</span> : null}
                </div>
                {spaces && spaces.workspaces.length > 1 && !ws?.client?.remote ? (<>
                  <div className="mono sm" style={{cursor: 'default'}}>Workspace</div>
                  {spaces.workspaces.map((w) => (
                    <button key={w.dir} role="menuitem" className={w.dir === spaces.current ? 'on' : ''} title={w.dir} onClick={() => (w.dir === spaces.current ? setPower(null) : void switchTo(w.dir))}>
                      {w.name} {w.dir === spaces.current ? <Icon name="check" size={14} /> : null}
                    </button>
                  ))}
                </>) : null}
                {power.launcher && !ws?.client?.remote ? <a role="menuitem" className={spaces && spaces.workspaces.length > 1 ? 'sep' : ''} href={`${power.launcher}/setup`}>Workspaces and setup</a> : null}
                {power.canRestart ? <button role="menuitem" onClick={() => act('restart')}>Restart studio</button> : null}
                {ws?.client?.remote ? <span className="muted sm" style={{cursor: 'default'}}>Stop is on the studio computer only, so a phone can't leave it stopped.</span> : <button role="menuitem" onClick={() => act('stop')}>Stop studio</button>}
              </div>
            ) : null}
            <button className="round" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}><Icon name={theme === 'dark' ? 'sun' : 'moon'} /></button>
          </div>
        </header>
        {ws?.disk && ws.disk.free < LOW_DISK && !err ? <div className="offline" role="alert"><span className="dot" />Only {(ws.disk.free / 1e9).toFixed(1)} GB left on this computer. Renders stop when it fills. <a href={href({page: 'setup', channel: chId})}>Free space in Setup › Storage</a></div> : null}
        {err && ws ? <div className="offline" role="alert"><span className="dot" />{downText} {startBtn ?? (going && going !== 'stop' ? null : <>Start it again with <code>vp studio</code>.</>)}</div> : null}
        {err && !ws ? <div className="page"><h1>{going === 'stop' ? 'The studio is stopped' : 'The studio server is not answering'}</h1>{startBtn ? <p>{startBtn}</p> : <p className="muted">{err === 'stopped' ? '' : `${err}. `}Start it again with <code>vp studio</code>.</p>}</div>
          : !ws ? <div className="empty">Loading…</div>
          : page === 'setup' ? <Setup channel={chId} />
          : page === 'channel' ? <ChannelPage channel={chId} />
          : page === 'new-channel' ? <NewChannel />
          : page === 'templates' ? <Templates id={r.template} from={r.template === '_from' && r.channel && r.slug ? {channel: r.channel, slug: r.slug} : undefined} example={r.template === '_example' && r.channel && r.slug ? {channel: r.channel, style: r.slug} : undefined} defaultChannel={chId} />
          : page === 'analytics' ? (chId ? <AnalyticsPage channel={chId} /> : <NoChannel />)
          : !chId ? <NoChannel />
          : r.slug ? <Video key={`${chId}/${r.slug}`} channel={chId} slug={r.slug} />
          : <div className="with-lib"><Library channel={chId} /><Start channel={chId} /></div>}
        {lib && chId && ws ? <div className="lib-drawer" onKeyDown={(e) => e.key === 'Escape' && setLib(false)}><Library channel={chId} slug={r.slug} onPick={() => setLib(false)} /><div className="scrim" onClick={() => setLib(false)} /></div> : null}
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
