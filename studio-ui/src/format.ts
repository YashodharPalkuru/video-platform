import {useEffect, useState} from 'react';

export const ago = (ms?: number | string) => {
  if (!ms) return '';
  const t = typeof ms === 'string' ? Date.parse(ms) : ms;
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(t).toLocaleDateString(undefined, {day: 'numeric', month: 'short'});
};
export const secs = (s?: number) => (s === undefined ? '' : s >= 60 ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : `${s.toFixed(1)} s`);
export const bytes = (b: number) => (b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);
export const LANG_NAMES: Record<string, string> = {en: 'English', hi: 'Hindi', te: 'Telugu', es: 'Spanish', ta: 'Tamil', kn: 'Kannada', ml: 'Malayalam', bn: 'Bengali', mr: 'Marathi', gu: 'Gujarati', fr: 'French', de: 'German', pt: 'Portuguese', ja: 'Japanese'};
export const langName = (l: string) => LANG_NAMES[l] ?? l.toUpperCase();
/** 0:07, 1:23, 12:05: fixed-width clock for timelines. */
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** True while a media query matches (window width, pointer...). */
export function useMedia(query: string) {
  const [m, setM] = useState(() => matchMedia(query).matches);
  useEffect(() => { const q = matchMedia(query); const on = () => setM(q.matches); on(); q.addEventListener('change', on); return () => q.removeEventListener('change', on); }, [query]);
  return m;
}

/**
 * Text you typed but have not sent yet, kept per box in this browser (localStorage), so a refresh or a closed tab does
 * not lose it. Set it to '' after sending and the draft is gone.
 */
export function useDraft(key: string): [string, (v: string | ((t: string) => string)) => void] {
  const k = `vp-studio-draft:${key}`;
  const read = () => { try { return localStorage.getItem(k) ?? ''; } catch { return ''; } };
  const [text, setText] = useState(read);
  useEffect(() => { setText(read()); }, [k]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (v: string | ((t: string) => string)) => setText((t) => {
    const next = typeof v === 'function' ? v(t) : v;
    try { if (next) localStorage.setItem(k, next); else localStorage.removeItem(k); } catch { /* private mode */ }
    return next;
  });
  return [text, set];
}
