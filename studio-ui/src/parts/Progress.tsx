/** What is happening, in the chat: the lead's work as it goes, what it did once it ended, and the studio's own jobs. */
import {useEffect, useState} from 'react';
import type {ChatMessage, ToolJob} from '../../../src/studio/api-types';
import {clock, jobProgress, span} from '../format';

/** Seconds since `at`, counted every second while `on`. */
const useSince = (at: string | undefined, on = true) => {
  const [now, tick] = useState(() => Date.now());
  useEffect(() => { if (!on) return; tick(Date.now()); const t = setInterval(() => tick(Date.now()), 1000); return () => clearInterval(t); }, [on, at]);
  return at ? Math.max(0, (now - Date.parse(at)) / 1000) : 0;
};
const Time = ({at}: {at?: string}) => { const s = useSince(at); return at ? <span className="time" aria-hidden="true">{clock(s)}</span> : null; };
/** A command that takes this long without news gets a line that says so. */
const QUIET = 90;

const stepsOf = (m: ChatMessage): {say: string; cmd?: string}[] => m.log ?? (m.trail ?? []).map((say) => ({say}));
const Log = ({log}: {log: {say: string; cmd?: string}[]}) => <ol className="steps-log">{log.map((x, i) => <li key={i}><span>{x.say}</span>{x.cmd ? <code>{x.cmd}</code> : null}</li>)}</ol>;

/** The lead at work: what it does now, for how long, on which step, and what waits behind it. "Details" lists every action. */
export function Working({m, who, step, waiting}: {m: ChatMessage; who: string; step?: string; waiting: number}) {
  const [open, setOpen] = useState(false);
  const log = stepsOf(m), quiet = useSince(m.progressAt);
  return (
    <div className="working">
      <div className="now"><span className="dot live" /><span className="now-t">{m.progress ?? 'Thinking…'}</span><Time at={m.at} />
        {log.length ? <button className="btn sm ghost" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide details' : 'Details'}</button> : null}</div>
      <span className="under">{[`${who} is working${step ? ` on ${step}` : ''}`, m.progressAt && quiet > QUIET ? `no news for ${span(quiet)}, which is normal for a long command` : '', waiting ? `${waiting} message${waiting === 1 ? '' : 's'} waiting` : ''].filter(Boolean).join(' · ')}</span>
      {open ? <Log log={log} /> : null}
    </div>
  );
}

/** Under an answer: how long it took, every action behind it, and Copy. */
export function Worked({m}: {m: ChatMessage}) {
  const [open, setOpen] = useState(false), [copied, setCopied] = useState(false);
  const log = stepsOf(m), secs = m.endedAt ? (Date.parse(m.endedAt) - Date.parse(m.at)) / 1000 : 0;
  const copy = () => { void navigator.clipboard?.writeText(m.text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }, () => {}); };
  if (!log.length && !m.text) return null;
  return (
    <div className="worked">
      {log.length ? <button aria-expanded={open} onClick={() => setOpen(!open)}>{secs >= 1 ? `Worked for ${span(secs)}` : 'What it did'}</button> : null}
      {m.text && globalThis.navigator?.clipboard ? <button onClick={copy}>{copied ? 'Copied' : 'Copy'}</button> : null}
      {open ? <Log log={log} /> : null}
    </div>
  );
}

/** Above the message box: the studio's jobs, running first, and the lead when its line is scrolled away. */
export function NowBar({jobs, lead, onLead, onStop}: {jobs: ToolJob[]; lead?: {who: string; m: ChatMessage}; onLead: () => void; onStop: (id: string) => void}) {
  const live = [...jobs.filter((j) => j.status === 'running'), ...jobs.filter((j) => j.status === 'queued')];
  if (!live.length && !lead) return null;
  return (
    <section className="now-bar" aria-label="Running now">
      {lead ? <button className="now-row" onClick={onLead}><span className="dot live" /><span className="now-t">{lead.who}: {lead.m.progress ?? 'Thinking…'}</span><Time at={lead.m.at} /></button> : null}
      {live.map((j) => {
        const p = j.status === 'running' ? jobProgress(j.log) : undefined;
        return (
          <div key={j.id} className="now-row">
            <span className={`dot${j.status === 'running' ? ' live' : ''}`} /><span className="now-t">{j.label}{j.status === 'queued' ? ': waiting for another job to end' : p ? `: ${p.text}` : ''}</span>
            {j.status === 'running' ? <Time at={j.startedAt} /> : null}
            <button className="btn sm ghost" aria-label={`Stop: ${j.label}`} onClick={() => onStop(j.id)}>Stop</button>
            {p ? <span className="bar" style={{width: `${p.part * 100}%`}} /> : null}
          </div>);
      })}
    </section>
  );
}
