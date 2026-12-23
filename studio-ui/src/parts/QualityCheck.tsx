/** Settings › Models: do Story and Shots still come out as good as last time? Fixed topics, the channel's lead, scored by its critic. */
import {useCallback, useEffect, useState} from 'react';
import type {HarnessSettings, QualityCheck as Suite} from '../../../src/studio/api-types';
import {api} from '../api';
import {errText, useStudio} from '../App';

const NAME: Record<string, string> = {story: 'Story', shots: 'Shots'};

export function QualityCheck({channel, lead, critic, value, onSave}: {channel: string; lead: string; critic: string; value: HarnessSettings; onSave: (h: HarnessSettings) => void}) {
  const {toast} = useStudio();
  const [suites, setSuites] = useState<Suite[] | null>(null);
  const [running, setRunning] = useState(false);
  const load = useCallback(async () => {
    try {
      const [b, p] = await Promise.all([api.bench(channel), api.panels(channel)]);
      setSuites(b.suites); setRunning(p.jobs.some((j) => j.label === 'Quality check' && (j.status === 'running' || j.status === 'queued')));
    } catch { setSuites((x) => x ?? []); }
  }, [channel]);
  // A change of the lead or the critic makes the check out of date, once it is saved.
  useEffect(() => { const t = setTimeout(() => void load(), 600); return () => clearTimeout(t); }, [load, lead, critic]);
  useEffect(() => { if (!running) return; const t = setInterval(() => void load(), 15_000); return () => clearInterval(t); }, [running, load]);
  const run = async () => { try { await api.runBench(channel); setRunning(true); toast('Quality check started: you can keep working'); } catch (e) { toast(errText(e), true); } };
  const accept = async (s: Suite) => { try { setSuites((await api.acceptBench(channel, s.suite, s.batch!)).suites); toast('Kept as the new score to beat'); } catch (e) { toast(errText(e), true); } };
  return (
    <section className="panel">
      <h2>Quality check</h2>
      <p className="muted" style={{margin: 0}}>The lead makes a story and a shot list for 3 fixed topics, and the second opinion scores them. Run it after a change of model or instructions: a drop of more than 1 point shows here. It runs on your plan and can take up to an hour.</p>
      {!suites ? <span className="muted"><span className="dot live" /> Loading…</span> : suites.map((s) => (
        <div key={s.suite} className="kv">
          <span style={{display: 'flex', flexDirection: 'column', gap: 2, flex: 1, minWidth: 0}}>{NAME[s.suite] ?? s.suite}
            <span className={s.dropped ? 'err-text' : 'muted'} style={{fontSize: 12}}>{[
              s.at ? new Date(s.at).toLocaleDateString() : '',
              s.dropped && s.before !== undefined ? `Dropped from ${s.before.toFixed(1)}` : s.before !== undefined ? `Before: ${s.before.toFixed(1)}` : '',
              s.failed ? `${s.failed} of ${s.topics} gave no result, counted as 0` : '',
              !s.at ? 'Not run yet' : s.due.length ? `Run again: ${s.due.join(', ')}` : 'Up to date',
            ].filter(Boolean).join(' · ')}</span></span>
          <span className="row">{s.dropped ? <button className="btn sm ghost" onClick={() => void accept(s)}>Keep the new score</button> : null}<b>{s.mean !== undefined ? `${s.mean.toFixed(1)} / 10` : '—'}</b></span>
        </div>
      ))}
      <div className="kv">
        <label style={{display: 'flex', alignItems: 'center', gap: 8}}><input type="checkbox" checked={value.checks === 'night'} onChange={(e) => onSave({...value, checks: e.target.checked ? 'night' : 'ask'})} /> Run by itself at night when something changed</label>
        <button className="btn sm" disabled={running || !suites} onClick={() => void run()}>{running ? 'Running…' : 'Run now'}</button>
      </div>
    </section>
  );
}
