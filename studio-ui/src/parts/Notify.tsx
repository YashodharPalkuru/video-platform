/** What waits for you: the bell in the header, and the switch for notifications on this device. */
import {useEffect, useState} from 'react';
import type {VideoSummary, WorkspaceInfo} from '../../../src/studio/api-types';
import {api} from '../api';
import {errText, useStudio} from '../App';
import {Icon} from '../icons';
import {cannot, current, turnOff, turnOn} from '../notify';
import {href} from '../route';

/** A finished video, or a plain answer you have read, waits for nothing: it is listed only while it is new. */
const waits = (v: VideoSummary) => !!v.need && !v.dropped && !v.archived && (!!v.need.unread || (!v.done && v.need.kind !== 'answer'));
const waiting = (ws: WorkspaceInfo) => ws.channels.flatMap((c) => c.videos.filter(waits).map((v) => ({channel: c, v})))
  .sort((a, b) => Number(!!b.v.need!.unread) - Number(!!a.v.need!.unread) || b.v.updated - a.v.updated);

/** Notifications on this device. `on` is undefined until the browser has answered. */
const useNotify = () => {
  const {toast} = useStudio();
  const [id, setId] = useState<string | null | undefined>();
  const [busy, setBusy] = useState(false);
  useEffect(() => { current().then(setId, () => setId(null)); }, []);
  const act = async (f: () => Promise<void>) => { setBusy(true); try { await f(); } catch (e) { toast(errText(e), true); } finally { setBusy(false); } };
  return {
    on: id === undefined ? undefined : !!id, busy, why: cannot(),
    turnOn: () => act(async () => { setId(await turnOn()); toast('Notifications are on for this device'); }),
    turnOff: () => act(async () => { if (id) await turnOff(id); setId(null); toast('Notifications are off for this device'); }),
    test: () => act(async () => { if (id) await api.notifyTest(id); toast('Sent. It should appear in a few seconds.'); }),
  };
};

export function Bell({channel}: {channel?: string}) {
  const {ws} = useStudio();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => { if (!(e.target as Element).closest('.bell-menu, .bell')) setOpen(false); };
    document.addEventListener('mousedown', off); return () => document.removeEventListener('mousedown', off);
  }, [open]);
  const list = ws ? waiting(ws) : [], many = (ws?.channels.length ?? 0) > 1, fresh = list.filter((x) => x.v.need!.unread).length;
  return (<>
    <button className="round bell" onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="dialog" title="What waits for you"
      aria-label={list.length ? `${list.length} waiting for you${fresh ? `, ${fresh} new` : ''}` : 'Nothing is waiting for you'}>
      <Icon name="bell" size={18} />{list.length ? <span className={`bell-n${fresh ? ' new' : ''}`} aria-hidden>{list.length > 99 ? '99+' : list.length}</span> : null}
    </button>
    {open ? (
      <div className="menu bell-menu" role="dialog" aria-label="Waiting for you" onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}>
        <div className="mono sm" style={{cursor: 'default'}}>Waiting for you</div>
        <div className="bell-list">
          {list.map(({channel: c, v}) => (
            <a key={`${c.id}/${v.slug}`} href={href({channel: c.id, slug: v.slug})} onClick={() => setOpen(false)}>
              <span className={`dot${v.need!.unread ? ' red' : ''}`} aria-hidden />
              <span className="two"><b>{v.title}</b><span className="muted">{v.need!.text}</span>{many ? <span className="muted sm">{c.name}</span> : null}</span>
            </a>
          ))}
          {list.length ? null : <p className="muted">Nothing. Your videos are working or done.</p>}
        </div>
        <BellSwitch channel={channel} close={() => setOpen(false)} />
      </div>
    ) : null}
  </>);
}
/** The last line of the bell: turning notifications on, or where to change them. */
function BellSwitch({channel, close}: {channel?: string; close: () => void}) {
  const n = useNotify();
  const settings = <a className="sep" href={href({page: 'settings', section: 'devices', channel})} onClick={close}>{n.on ? 'Notifications are on for this device' : 'Notifications on this device'}</a>;
  return n.on === false && !n.why ? <button className="sep" disabled={n.busy} onClick={n.turnOn}><Icon name="bell" size={16} />{n.busy ? 'Asking the browser…' : 'Turn on notifications on this device'}</button> : settings;
}

export function NotifyPanel() {
  const n = useNotify();
  return (
    <section className="panel">
      <h2>Notifications</h2>
      <p className="muted" style={{margin: 0}}>When a video waits for you (a pick, a publish card, an answer, or something that stopped), this device tells you, even with the studio closed. You are not told about a video you are looking at.</p>
      <div className="kv">
        <span className="two">On this device<span className="muted">{n.why ?? (n.on === undefined ? 'Checking…' : n.on ? 'On' : 'Off. Each phone and computer has its own switch.')}</span></span>
        {n.why || n.on === undefined ? null : n.on
          ? <span style={{display: 'flex', gap: 8, flexWrap: 'wrap'}}><button className="btn sm" disabled={n.busy} onClick={n.test}>Send a test</button><button className="btn sm" disabled={n.busy} onClick={n.turnOff}>Turn off</button></span>
          : <button className="btn sm inv" disabled={n.busy} onClick={n.turnOn}>Turn on</button>}
      </div>
    </section>
  );
}
