/**
 * A module panel (queue, costs, QA, YouTube, Shorts, assets): data from the server drawn with the studio's own parts.
 * Buttons run the vp command the panel declares, as a job under "Running for you" (or the channel's job list).
 */
import {useCallback, useEffect, useState} from 'react';
import type {PanelView, Section} from '../../../src/studio/extension';
import type {PanelRef} from '../../../src/studio/api-types';
import {api} from '../api';
import {errText, useStudio} from '../App';
import {Markdown} from './Markdown';

export function Panel({channel, slug, p, onRan}: {channel: string; slug?: string; p: PanelRef; onRan?: () => void}) {
  const {toast} = useStudio();
  const [view, setView] = useState<PanelView | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => api.panel(channel, p, slug).then((x) => { setView(x); setErr(null); }, (e) => setErr(errText(e))), [channel, p, slug]);
  useEffect(() => { void load(); }, [load]);
  if (err) return <p className="failed">{err}</p>;
  if (!view) return <span className="muted">Loading…</span>;
  if (!view.sections.length) return <span className="muted">Nothing here yet.</span>;
  const run = async (id: string, confirmText?: string) => {
    if (confirmText && !confirm(confirmText)) return;
    try { const r = await api.panelAction(channel, {ext: p.ext, panel: p.id, id}, slug); toast(`Started: ${r.job.label}`); onRan?.(); setTimeout(load, 1500); } catch (e) { toast(errText(e), true); }
  };
  return <div className="group" style={{gap: 18}}>{view.sections.map((s, i) => <SectionView key={i} s={s} channel={channel} run={run} />)}</div>;
}

function SectionView({s, channel, run}: {s: Section; channel: string; run: (id: string, confirm?: string) => void}) {
  const title = s.title ? <span className="mono sm">{s.title}</span> : null;
  switch (s.kind) {
    case 'stats':
      return <div className="group">{title}<div className="cols" style={{gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))'}}>
        {s.items.map((x) => <div key={x.label} className="stat" style={{background: 'var(--bg)'}}><span className="mono sm">{x.label}</span><b style={{fontSize: 22}}>{x.value}</b>{x.hint ? <span className="muted" style={{fontSize: 12}}>{x.hint}</span> : null}</div>)}
      </div></div>;
    case 'table':
      return <div className="group">{title}{s.rows.length === 0 ? <span className="muted">{s.empty ?? 'Nothing yet.'}</span> : (
        <div style={{overflowX: 'auto'}}><table className="t panel-t"><caption className="sr">{s.caption}</caption>
          <thead><tr>{s.columns.map((c) => <th key={c.key} className={c.numeric ? 'num' : ''}>{c.label}</th>)}</tr></thead>
          <tbody>{s.rows.map((r, k) => <tr key={k}>{s.columns.map((c) => <td key={c.key} className={c.numeric ? 'num' : ''}>{r[c.key] ?? '–'}</td>)}</tr>)}</tbody>
        </table></div>)}</div>;
    case 'files':
      return <div className="group">{title}{s.items.map((f) => <a key={f.path} href={api.file(channel, f.path)} target="_blank" rel="noreferrer" style={{fontSize: 14}}>{f.label}</a>)}</div>;
    case 'markdown':
      return <div className="group">{title}<div className="md"><Markdown text={s.text} /></div></div>;
    case 'alert':
      return <div className="job" style={s.variant === 'error' ? {border: '1px solid var(--acc)'} : undefined}>{s.title ? <b style={{fontWeight: 500}}>{s.title}</b> : null}<span style={{fontSize: 14}}>{s.text}</span></div>;
    case 'actions':
      return <div className="group">{title}<div className="row">{s.items.map((a) => (
        <span key={a.id} className="row" style={{gap: 6}}>
          <button className={`btn sm${a.primary ? ' inv' : ''}`} disabled={!!a.disabled} title={a.disabled} onClick={() => run(a.id, a.confirm)}>{a.label}</button>
          {a.disabled ? <span className="muted" style={{fontSize: 12}}>{a.disabled}</span> : null}
        </span>))}</div></div>;
  }
}

/** A panel opened from a list: a sheet over the page. */
export function PanelSheet({channel, slug, p, onClose, onRan}: {channel: string; slug?: string; p: PanelRef; onClose: () => void; onRan?: () => void}) {
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [onClose]);
  return (
    <div className="sheet-bg" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={p.title} onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{justifyContent: 'space-between'}}><h2 style={{margin: 0, fontWeight: 500, fontSize: 20}}>{p.title}</h2><button className="btn sm ghost" onClick={onClose}>Close</button></div>
        <Panel channel={channel} slug={slug} p={p} onRan={onRan} />
      </div>
    </div>
  );
}
