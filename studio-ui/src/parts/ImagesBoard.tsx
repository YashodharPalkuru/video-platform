/**
 * The Images step's review board: every shot in story order, its composed still (every layer in place) next to each
 * layer on its own (painted picture, reveal, 3D scene, photos), with the spoken line and the picture's description.
 * A painted layer can be repainted with a note, or taken to Claude in the chat; "Good with all of them" approves the step.
 */
import {useCallback, useEffect, useState} from 'react';
import {createPortal} from 'react-dom';
import type {BoardLayer, BoardShot, ImagesBoard as Board} from '../../../src/studio/api-types';
import {api} from '../api';
import {errText} from '../App';

const KIND: Record<BoardLayer['kind'], string> = {picture: 'Painted', reveal: 'Painted', scene: '3D scene', photo: 'Photo'};

export function ImagesBoard({channel, slug, updated, file, zoom, onClose, onAsk}: {channel: string; slug: string; updated?: string | number;
  file: (p: string) => string; zoom: (u: string) => void; onClose: () => void; onAsk: (text: string) => void}) {
  const [b, setB] = useState<Board | null>(null);
  const [err, setErr] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api.imagesBoard(channel, slug).then(setB, (e) => setErr(errText(e))), [channel, slug]);
  useEffect(() => { void load(); }, [load, updated]);
  // While a repaint or the stills run, look again every few seconds.
  const running = !!b && (b.previews?.status === 'running' || b.previews?.status === 'queued' || b.shots.some((s) => s.layers.some((l) => l.job && (l.job.status === 'running' || l.job.status === 'queued'))));
  useEffect(() => { if (!running) return; const t = setInterval(() => void load(), 4000); return () => clearInterval(t); }, [running, load]);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [onClose]);
  const act = async (f: () => Promise<unknown>) => { setBusy(true); setErr(''); try { await f(); await load(); } catch (e) { setErr(errText(e)); } finally { setBusy(false); } };
  const painted = b?.shots.flatMap((s) => s.layers.filter((l) => l.paintable)) ?? [];
  const missing = painted.filter((l) => !l.path).length;
  return createPortal(
    <div className="board-wrap" role="dialog" aria-modal="true" aria-label="Review the images">
      <div className="board">
        <header className="board-head">
          <div>
            <h2>Images, shot by shot</h2>
            <span className="muted sm">{b ? `${b.shots.length} shots · ${new Set(painted.map((l) => l.path)).size} painted images${missing ? ` · ${missing} not painted yet` : ''}` : 'Loading…'}
              {b?.previews && (b.previews.status === 'running' || b.previews.status === 'queued') ? ' · making the stills…' : ''}</span>
          </div>
          <div className="row">
            {b?.approved ? <span className="mono sm">Approved</span> : null}
            <button className="btn sm" disabled={busy} onClick={() => void act(() => api.imagesPreviews(channel, slug))}>{b?.shots.some((s) => s.preview) ? 'Make the stills again' : 'Make the stills'}</button>
            <button className="btn inv" disabled={busy || !b?.ready || b.approved} onClick={() => void act(async () => { await api.imagesApprove(channel, slug); onClose(); })}>I'm good with all the images</button>
            <button className="btn sm ghost" onClick={onClose} aria-label="Close the board">✕</button>
          </div>
        </header>
        {err ? <div className="job failed" role="alert">{err}</div> : null}
        <ol className="board-shots">
          {b?.shots.map((s: BoardShot) => (
            <li key={s.id} className="board-shot" id={`shot-${s.id}`}>
              <div className="board-n"><span className="mono">{String(s.n).padStart(2, '0')}</span><span className="mono sm muted">{s.id}</span></div>
              <div className="board-still">
                {s.preview ? <button className="pic" aria-label={`Open shot ${s.n} as it will look`} onClick={() => zoom(file(s.preview!))}><img src={file(s.preview)} alt="" loading="lazy" /></button>
                  : <div className="board-empty mono sm">No still yet</div>}
                <span className="mono sm muted">As it will look</span>
              </div>
              <div className="board-text">
                <p className="board-line">“{s.line}”</p>
                {s.picture ? <p className="muted sm board-pic">{s.picture.length > 220 ? `${s.picture.slice(0, 220)}…` : s.picture}</p> : null}
                <div className="board-layers">
                  {s.layers.length ? s.layers.map((l, k) => {
                    const key = `${s.id}:${k}`, img = l.image;
                    const job = l.job && (l.job.status === 'running' || l.job.status === 'queued');
                    return (
                      <div key={key} className={`layer ${l.kind}`}>
                        {l.path ? <button className="pic" aria-label={`Open ${l.label}`} onClick={() => zoom(file(l.path!))}><img src={file(l.path)} alt="" loading="lazy" /></button>
                          : <div className="board-empty mono sm">{l.paintable ? 'Not painted' : 'Not rendered'}</div>}
                        <span className="mono sm">{k + 1} · {KIND[l.kind]}{l.kind === 'reveal' ? ' (dissolves in)' : ''}</span>
                        <span className="sm">{l.kind === 'photo' || l.kind === 'scene' ? l.label : img}</span>
                        {l.alsoIn?.length ? <span className="muted sm">Also in shot {l.alsoIn.join(', ')}</span> : null}
                        {job ? <span className="mono sm">Repainting…</span> : l.job?.status === 'failed' ? <span className="mono sm" style={{color: 'var(--acct)'}}>Repaint failed</span> : null}
                        {l.earlier?.length ? <div className="earlier">{l.earlier.slice(0, 3).map((p) => <button key={p} className="pic" aria-label="Open an earlier version" onClick={() => zoom(file(p))}><img src={file(p)} alt="" loading="lazy" /></button>)}<span className="muted sm">earlier</span></div> : null}
                        {l.paintable && img ? (open === key ? (
                          <div className="redo">
                            <textarea aria-label={`What should change in ${img}`} placeholder="What should change? (optional)" value={note} onChange={(e) => setNote(e.target.value)} rows={3} />
                            <div className="row">
                              <button className="btn sm inv" disabled={busy || job} onClick={() => void act(async () => { await api.imagesRedo(channel, slug, img, note); setOpen(null); setNote(''); })}>Repaint</button>
                              <button className="btn sm" onClick={() => { onAsk(`About shot ${s.n} (${s.id}), ${img}: ${note}`.trim()); }}>Ask Claude instead</button>
                              <button className="btn sm ghost" onClick={() => { setOpen(null); setNote(''); }}>Cancel</button>
                            </div>
                          </div>
                        ) : <button className="btn sm" disabled={job} onClick={() => { setOpen(key); setNote(''); }}>Change this</button>) : null}
                      </div>
                    );
                  }) : <span className="muted sm">No images: drawn only</span>}
                </div>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </div>,
    document.body,
  );
}
