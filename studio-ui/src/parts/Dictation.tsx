/**
 * Talk instead of type. Uses the browser's own speech recognition (Chrome, Edge, Safari): free, live text while you speak.
 * Chrome sends the audio to Google's speech service; Safari uses Apple's. Firefox has none: the mic hides and the hint
 * points to macOS dictation (press Fn twice), which works in any box.
 * The language is one setting for the whole studio (profile menu), stored in this browser.
 */
import {useCallback, useEffect, useRef, useState} from 'react';
import {IconButton, Text} from '@studio/monodot-react';

type Rec = {lang: string; continuous: boolean; interimResults: boolean; start(): void; stop(): void; abort(): void;
  onresult: ((e: {resultIndex: number; results: ArrayLike<ArrayLike<{transcript: string}> & {isFinal: boolean}>}) => void) | null;
  onerror: ((e: {error: string}) => void) | null; onend: (() => void) | null};
const Ctor = (): (new () => Rec) | undefined => (globalThis as any).SpeechRecognition ?? (globalThis as any).webkitSpeechRecognition;
export const speechSupported = () => !!Ctor();

export const DICTATION_LANGS = [
  {value: 'en-IN', label: 'English (India)'}, {value: 'en-US', label: 'English (US)'},
  {value: 'hi-IN', label: 'Hindi'}, {value: 'te-IN', label: 'Telugu'},
];
const KEY = 'vp-studio-dictation-lang';
export const getDictationLang = () => { try { return localStorage.getItem(KEY) || 'en-IN'; } catch { return 'en-IN'; } };
export const setDictationLang = (l: string) => { try { localStorage.setItem(KEY, l); } catch { /* private mode */ } };

const ERRORS: Record<string, string> = {
  'not-allowed': 'Microphone blocked. Allow it for this site in the browser (address bar, site settings), then try again.',
  'service-not-allowed': 'Microphone blocked. Allow it for this site in the browser (address bar, site settings), then try again.',
  'audio-capture': 'No microphone found. Check System Settings › Sound › Input.',
  network: 'The speech service could not be reached. Chrome sends speech to Google: check the connection, or use macOS dictation (Fn twice).',
  'language-not-supported': 'This browser cannot recognise that language. Pick another in the profile menu.',
};

/** One recording. start() / stop(); onText gets the final words when recording ends (and nothing if nothing was said). */
export function useDictation(onText: (text: string) => void) {
  const rec = useRef<Rec | null>(null);
  const finals = useRef('');
  const cb = useRef(onText); cb.current = onText;
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState<string | null>(null);
  const stop = useCallback(() => rec.current?.stop(), []);
  const start = useCallback(() => {
    const C = Ctor();
    if (!C || rec.current) return;
    const r = new C();
    r.lang = getDictationLang(); r.continuous = true; r.interimResults = true;
    finals.current = ''; setInterim(''); setError(null);
    r.onresult = (e) => {
      let live = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) finals.current += res[0].transcript; else live += res[0].transcript;
      }
      setInterim((finals.current + live).trim());
    };
    r.onerror = (e) => { if (e.error !== 'no-speech' && e.error !== 'aborted') setError(ERRORS[e.error] ?? `Dictation stopped: ${e.error}`); };
    r.onend = () => {
      rec.current = null; setListening(false); setInterim('');
      const text = finals.current.replace(/\s+/g, ' ').trim();
      if (text) cb.current(text);
    };
    rec.current = r;
    try { r.start(); setListening(true); } catch (e) { rec.current = null; setError((e as Error).message); }
  }, []);
  useEffect(() => () => rec.current?.abort(), []);
  return {listening, interim, error, start, stop, supported: speechSupported()};
}

/** Adds spoken words to the end of a text: "fix the title" + "and the colour" -> "fix the title and the colour". */
export const appendSpoken = (text: string, spoken: string) => (text.trim() ? `${text.replace(/\s+$/, '')} ${spoken}` : spoken.charAt(0).toUpperCase() + spoken.slice(1));

/** Mic toggle for a text box: press, talk, press again. Live words show beside it; the final words are appended. */
export function MicButton({onText, what = 'this box'}: {onText: (spoken: string) => void; what?: string}) {
  const d = useDictation(onText);
  if (!d.supported) return null;
  return (
    <span className={`st-mic${d.listening ? ' is-live' : ''}`}>
      <IconButton icon="mic" size="sm" variant={d.listening ? 'primary' : 'ghost'} aria-pressed={d.listening}
        label={d.listening ? 'Stop dictation' : `Dictate into ${what}`} onClick={d.listening ? d.stop : d.start} />
      <span className="st-mic-live" aria-live="polite">
        {d.listening ? <Text variant="caption" tone="secondary">{d.interim || 'Listening… press the mic again to stop'}</Text>
          : d.error ? <Text variant="caption" className="st-danger">{d.error}</Text> : null}
      </span>
    </span>
  );
}

/**
 * Hold a key (default V) anywhere on the page except in a text box, talk, release: the words go to onText.
 * For the Scenes and Watch tabs, where talking beats typing most.
 */
export function useHoldToTalk(onText: (spoken: string) => void, key = 'v') {
  const d = useDictation(onText);
  const held = useRef(false);
  useEffect(() => {
    if (!d.supported) return;
    const typing = (e: KeyboardEvent) => !!(e.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable]');
    const down = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== key || e.metaKey || e.ctrlKey || e.altKey || typing(e)) return;
      e.preventDefault();
      if (!e.repeat && !held.current) { held.current = true; d.start(); }
    };
    const up = (e: KeyboardEvent) => { if (e.key.toLowerCase() === key && held.current) { held.current = false; d.stop(); } };
    const blur = () => { if (held.current) { held.current = false; d.stop(); } };
    addEventListener('keydown', down); addEventListener('keyup', up); addEventListener('blur', blur);
    return () => { removeEventListener('keydown', down); removeEventListener('keyup', up); removeEventListener('blur', blur); };
  }, [d.supported, d.start, d.stop, key]); // eslint-disable-line react-hooks/exhaustive-deps
  return d;
}

/** The floating "listening" pill for hold-to-talk. */
export function TalkPill({d, target}: {d: ReturnType<typeof useDictation>; target: string}) {
  if (!d.listening && !d.error) return null;
  return (
    <div className={`st-talk${d.error ? ' is-error' : ''}`} role="status" aria-live="polite">
      {d.listening ? <><span className="st-talk-dot" aria-hidden /> <span><strong>Listening</strong> · {target}. Release V to save.</span>{d.interim && <span className="st-talk-text">{d.interim}</span>}</>
        : <span>{d.error}</span>}
    </div>
  );
}
