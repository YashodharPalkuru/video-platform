/**
 * Full-screen image viewer inside the studio (no new browser tab): ← → move, Z or a click zooms to full size,
 * Esc closes. A side panel shows what the image is (scene, narration) and, for scenes, Approve / Ask for changes:
 * A approves, C asks for changes, like the scene review.
 * Controlled: the caller owns the list and the index, so the side panel always shows fresh state.
 */
import {useEffect, useRef, useState, type ReactNode} from 'react';
import {IconButton, Text} from '../ui';

export type ViewerItem = {src: string; title: string; caption?: string};

export function ImageViewer({items, index, onIndex, onClose, side}: {items: ViewerItem[]; index: number; onIndex: (i: number) => void; onClose: () => void; side?: ReactNode}) {
  const [zoom, setZoom] = useState(false);
  const close = useRef<HTMLButtonElement | null>(null);
  const back = useRef<Element | null>(null);
  const item = items[index];
  useEffect(() => { back.current = document.activeElement; (document.querySelector('.st-viewer-close button, .st-viewer-close') as HTMLElement | null)?.focus(); return () => (back.current as HTMLElement | null)?.focus?.(); }, []);
  useEffect(() => setZoom(false), [index]);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select, [contenteditable]')) { if (e.key === 'Escape') (e.target as HTMLElement).blur(); return; }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight' && index < items.length - 1) onIndex(index + 1);
      else if (e.key === 'ArrowLeft' && index > 0) onIndex(index - 1);
      else if (k === 'z') setZoom((z) => !z);
      else if (k === 'a') (document.querySelector('.st-viewer .st-decide button') as HTMLButtonElement | null)?.click();
      else if (k === 'c') { e.preventDefault(); ([...document.querySelectorAll('.st-viewer .st-decide button')].find((b) => /changes/i.test(b.textContent ?? '')) as HTMLButtonElement | undefined)?.click(); }
      else return;
      e.stopPropagation();
    };
    addEventListener('keydown', on, true);
    return () => removeEventListener('keydown', on, true);
  }, [index, items.length, onClose, onIndex]);
  if (!item) return null;
  return (
    <div className="st-viewer" role="dialog" aria-modal="true" aria-label={`Image viewer: ${item.title}`}>
      <div className="st-viewer-bar">
        <Text variant="label" className="st-grow st-viewer-title">{item.title}</Text>
        <Text variant="caption" className="st-viewer-count">{index + 1} of {items.length}</Text>
        <IconButton icon="chevron-left" label="Previous (←)" disabled={index === 0} onClick={() => onIndex(index - 1)} />
        <IconButton icon="chevron-right" label="Next (→)" disabled={index >= items.length - 1} onClick={() => onIndex(index + 1)} />
        <a className="st-viewer-link" href={item.src} target="_blank" rel="noreferrer">Open file</a>
        <span className="st-viewer-close" ref={(el) => { close.current = el?.querySelector('button') ?? null; }}><IconButton icon="x" label="Close (Esc)" onClick={onClose} /></span>
      </div>
      <div className={`st-viewer-body${side ? ' has-side' : ''}`}>
        <button className={`st-viewer-stage${zoom ? ' is-zoom' : ''}`} onClick={() => setZoom(!zoom)} aria-label={zoom ? 'Fit to screen (Z)' : 'Zoom to full size (Z)'}>
          <img src={item.src} alt={item.caption ?? item.title} />
        </button>
        {side && <aside className="st-viewer-side">{side}</aside>}
      </div>
      <Text variant="caption" className="st-viewer-keys">← → move · Z zoom{side ? ' · A approve · C ask for changes' : ''} · Esc close</Text>
    </div>
  );
}
