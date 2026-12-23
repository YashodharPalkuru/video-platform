/** What waits for the owner: requests a lead filed and lessons it proposed, each with Approve and Decline. */
import {useCallback, useEffect, useState} from 'react';
import type {InboxItem, InboxView, LessonLevel} from '../../../src/studio/api-types';
import {api} from '../api';
import {errText, useStudio} from '../App';

const LEVELS: {id: LessonLevel; name: string}[] = [{id: 'video', name: 'This video only'}, {id: 'channel', name: 'This channel'}, {id: 'platform', name: 'All my channels'}];

/** The channel's inbox, read again whenever `when` changes; quiet when it cannot be read, unless asked to say so. */
export function useInbox(channel: string | undefined, when?: unknown, loud = false) {
  const {toast} = useStudio();
  const [box, setBox] = useState<InboxView | null>(null);
  const load = useCallback(() => { if (channel) api.inbox(channel).then(setBox, (e) => { if (loud) toast(errText(e), true); }); }, [channel, loud, toast]);
  useEffect(() => { load(); }, [load, when]);
  return {box, setBox, load};
}

export function InboxCards({channel, items, onChange}: {channel: string; items: InboxItem[]; onChange: (v?: InboxView) => void}) {
  const {toast} = useStudio();
  const [busy, setBusy] = useState('');
  const act = async (i: InboxItem, action: 'approve' | 'decline' | 'again', level?: LessonLevel) => {
    if (action !== 'decline' && i.kind === 'command' && (i.paid || i.outward) && !confirm(`${i.paid ? 'This can cost money' : 'This leaves your computer'}:\n\n${i.command}\n\nRun it now?`)) return;
    setBusy(i.id);
    try {
      const r = await api.inboxRequest(channel, i.id, action, level);
      if ('job' in r) { toast('Approved: running now'); onChange(); } else { toast(action === 'decline' ? 'Declined' : 'Approved'); onChange(r); }
    } catch (e) { toast(errText(e), true); onChange(); } finally { setBusy(''); }
  };
  return (<>{items.map((i) => (
    <div key={i.id} className="ask" role="group" aria-label={i.kind === 'lesson' ? 'Proposed lesson' : 'Request'}>
      <span className="mono sm">{i.kind === 'lesson' ? 'New lesson: where should it count?' : i.paid ? 'Asks to spend' : i.outward ? 'Asks to send something out' : 'Asks to run'}{i.slug ? ` · ${i.slug}` : ''}</span>
      <span>{i.text}</span>
      {i.why ? <span className="muted">Why: {i.why}</span> : null}
      {i.command ? <code>{i.command}</code> : null}
      {i.quote ? <details><summary>What it will cost</summary><pre>{i.quote}</pre></details> : null}
      {i.failed !== undefined ? <span className="err-text">It failed: {i.failed}</span> : null}
      <div className="row">
        {i.kind === 'lesson' && i.failed === undefined ? LEVELS.filter((l) => l.id !== 'video' || i.slug).map((l) => (
          <button key={l.id} className={`btn sm${l.id === i.level ? ' inv' : ''}`} disabled={!!busy} onClick={() => void act(i, 'approve', l.id)}>{l.name}</button>
        )) : <button className="btn inv sm" disabled={!!busy} onClick={() => void act(i, i.failed !== undefined ? 'again' : 'approve')}>{i.failed !== undefined ? 'Try again' : 'Approve'}</button>}
        <button className="btn sm" disabled={!!busy} onClick={() => void act(i, 'decline')}>{i.failed !== undefined ? 'Close' : 'Decline'}</button>
      </div>
    </div>
  ))}</>);
}

/** Settings › Lessons and requests: everything that waits, and the lessons every video reads. */
export function InboxPanel({channel}: {channel: string}) {
  const {toast} = useStudio();
  const {box, setBox, load} = useInbox(channel, undefined, true);
  if (!box) return <section className="panel"><span className="muted"><span className="dot live" /> Loading…</span></section>;
  return (<>
    <section className="panel">
      <h2>Waiting for you</h2>
      {box.waiting.length ? <InboxCards channel={channel} items={box.waiting} onChange={(v) => (v ? setBox(v) : load())} /> : <p className="muted" style={{margin: 0}}>Nothing is waiting. When a lead wants to spend, send something out or remember a lesson, it asks here and in its video.</p>}
    </section>
    <section className="panel">
      <h2>Lessons in use</h2>
      <p className="muted" style={{margin: 0}}>Every model reads these before it works. Where two disagree, the video's wins, then the channel's, then the one for all channels.</p>
      {box.lessons.length ? box.lessons.map((l) => (
        <div key={l.id} className="kv"><span style={{display: 'flex', flexDirection: 'column', gap: 2, flex: 1, minWidth: 0}}>{l.text}<span className="muted" style={{fontSize: 12}}>{l.level === 'video' ? `Only ${l.video}` : l.level === 'platform' ? 'All my channels' : 'This channel'} · from {l.source} · {new Date(l.at).toLocaleDateString()}</span></span>
          <button className="btn sm ghost" onClick={async () => { try { setBox(await api.retireLesson(channel, l.id)); toast('No longer used'); } catch (e) { toast(errText(e), true); } }}>Stop using</button></div>
      )) : <p className="muted" style={{margin: 0}}>None yet.</p>}
    </section>
  </>);
}
