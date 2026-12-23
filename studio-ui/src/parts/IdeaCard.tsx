/** One proposed video on the Ideas page: what, why now (with its sources), and the owner's choices. */
import {useState} from 'react';
import type {IdeaView} from '../api';

/** Same words as dropping a video (Video page "Drop idea"); the reason feeds the next scout. */
export const DROP_REASONS = ['Not our audience', 'Done before', 'Too newsy', 'Too hard', 'Not now'];
const KIND: Record<string, string> = {news: 'News', season: 'Season', comments: 'From comments', numbers: 'From your numbers', evergreen: 'Evergreen', saved: 'Saved'};

export const ideaTag = (i: IdeaView, seriesTitle?: string, due?: string) => i.series
  ? `${seriesTitle ?? i.series.id}${i.series.episode ? ` · Episode ${i.series.episode}` : ''}${due ? ` · due ${due}` : ''}`
  : `${KIND[i.kind] ?? i.kind}${i.kind === 'news' ? `, ${i.sources.length} source${i.sources.length === 1 ? '' : 's'}` : ''} · single video`;

export function IdeaCard({idea, num, tag, onStart, onTalk, onSave, onDrop, onRestore, busy}: {
  idea: IdeaView; num?: number; tag: string; busy?: boolean;
  onStart?: () => void; onTalk?: () => void; onSave?: () => void; onDrop?: (reason?: string) => void; onRestore?: () => void;
}) {
  const [dropping, setDropping] = useState(false);
  const [why, setWhy] = useState('');
  return (
    <article className={`card idea${dropping ? ' chosen' : ''}`}>
      <div className="row">
        {num ? <span className="mono ink">{String(num).padStart(2, '0')}</span> : null}
        <span className="mono">{tag}</span>
        <span style={{flex: 1}} />
        <span className="mono">{{S: 'Quick to make', M: 'Medium effort', L: 'Big effort'}[idea.effort]}</span>
      </div>
      <h2>{idea.title}</h2>
      {idea.pitch ? <p>{idea.pitch}</p> : null}
      {idea.why || idea.sources.length ? (
        <div className="idea-why">
          <span className="mono sm">Why now</span>
          {idea.why ? <span>{idea.why}</span> : null}
          {idea.sources.length ? (
            <div className="idea-src">{idea.sources.map((s, k) => s.url
              ? <a key={k} href={s.url} target="_blank" rel="noreferrer noopener">↗ {s.label}{s.date ? `, ${s.date}` : ''}</a>
              : <span key={k}>{s.label}{s.date ? `, ${s.date}` : ''}</span>)}</div>
          ) : null}
        </div>
      ) : null}
      {idea.status === 'dropped' ? (
        <div className="row">
          <span className="muted" style={{flex: 1}}>Dropped {idea.dropped ? new Date(idea.dropped.at).toLocaleDateString() : ''}{idea.dropped?.reason ? `: ${idea.dropped.reason}` : ''}</span>
          {onRestore ? <button className="btn sm" disabled={busy} onClick={onRestore}>Restore</button> : null}
        </div>
      ) : dropping ? (
        <div className="row" role="group" aria-label="Why drop it">
          <span className="mono sm">Why drop it? (optional)</span>
          {DROP_REASONS.map((r) => <button key={r} className="chip sm" disabled={busy} onClick={() => { setDropping(false); onDrop?.(r); }}>{r}</button>)}
          <input className="input sm" aria-label="Another reason" placeholder="Another reason" value={why} onChange={(e) => setWhy(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { setDropping(false); onDrop?.(why.trim() || undefined); } if (e.key === 'Escape') setDropping(false); }} />
          <button className="btn sm" disabled={busy} onClick={() => { setDropping(false); onDrop?.(why.trim() || undefined); }}>Drop</button>
          <button className="btn sm ghost" onClick={() => setDropping(false)}>Cancel</button>
        </div>
      ) : (
        <div className="row">
          {onStart ? <button className="btn inv" disabled={busy} onClick={onStart}>Start video</button> : null}
          {onTalk ? <button className="btn" disabled={busy} onClick={onTalk}>Talk it through</button> : null}
          {onSave ? <button className="btn ghost" disabled={busy} onClick={onSave} aria-pressed={idea.status === 'saved'}>{idea.status === 'saved' ? 'Saved' : 'Save'}</button> : null}
          {onDrop ? <button className="btn ghost" disabled={busy} onClick={() => setDropping(true)}>Drop idea</button> : null}
        </div>
      )}
    </article>
  );
}
