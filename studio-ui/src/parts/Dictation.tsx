/**
 * Talk instead of type, with our own speech-to-text: the browser only records the mic; the studio computer turns the
 * recording into text (POST /api/transcribe): with Whisper on that computer, or with the service chosen in Settings.
 *
 * Recording needs a secure page (https, or the studio computer itself): over the plain-http Wi-Fi link the mic
 * explains how to use the phone keyboard's mic instead. The language is kept in this browser (Settings).
 */
import {useCallback, useEffect, useRef, useState} from 'react';
import {readRoute} from '../route';

const secure = () => (globalThis as {isSecureContext?: boolean}).isSecureContext !== false;
/** This browser can record the mic for the studio. */
export const speechUsable = () => secure() && !!globalThis.navigator?.mediaDevices?.getUserMedia && typeof globalThis.MediaRecorder !== 'undefined';
export const NO_SPEECH_HINT = !secure()
  ? 'The studio\'s mic needs a secure (https) page, and this Wi-Fi link is plain http. Use your keyboard\'s mic instead (iPhone: the mic on the keyboard; Android: the mic on Gboard), or open the studio through Tailscale (vp studio --remote), which is https.'
  : 'This browser cannot record the mic. Use your keyboard\'s or system dictation instead (Mac: press Fn twice; Windows: Win+H).';

export const DICTATION_LANGS = [
  {value: 'auto', label: 'Detect the language'}, {value: 'en', label: 'English'}, {value: 'hi', label: 'Hindi'}, {value: 'te', label: 'Telugu'},
];
const KEY = 'vp-studio-dictation-lang';
export const getDictationLang = () => { try { const v = localStorage.getItem(KEY) || 'en'; return DICTATION_LANGS.some((l) => l.value === v) ? v : v.split('-')[0]; } catch { return 'en'; } };
export const setDictationLang = (l: string) => { try { localStorage.setItem(KEY, l); } catch { /* private mode */ } };

/** Server side ready? Asked once per page, and again after a change in Settings. */
const channelNow = () => { const r = readRoute(); return r.channel; };
const here = () => { const c = channelNow(); return c ? `?channel=${encodeURIComponent(c)}` : ''; };
export const dictationChanged = () => { readyP = null; };
let readyP: Promise<{ready: boolean; fix?: string; command?: string}> | null = null;
export const dictationReady = () => (readyP ??= fetch(`/api/dictation${here()}`).then((r) => r.json()).catch(() => ({ready: false, fix: 'The studio server is not answering.'})));

const micError = (e: unknown) => {
  const n = (e as {name?: string}).name;
  if (n === 'NotAllowedError' || n === 'SecurityError') return 'Microphone blocked. Allow it for this site in the browser (address bar, site settings), then try again.';
  if (n === 'NotFoundError') return 'No microphone found. Check System Settings › Sound › Input.';
  return `The mic did not start: ${(e as Error).message}`;
};

type Recording = {mr: MediaRecorder; stream: MediaStream; ctx?: AudioContext; chunks: Blob[]; timer?: number; live?: number; busy?: boolean; ctl?: AbortController; at: number};

const post = (blob: Blob, o: {signal?: AbortSignal; live?: boolean; seconds?: number}) => fetch(`/api/transcribe?${new URLSearchParams({lang: getDictationLang(), ...(o.live ? {live: '1'} : {}), ...(o.seconds ? {seconds: String(Math.round(o.seconds))} : {}), ...(channelNow() ? {channel: channelNow()!} : {})})}`, {method: 'POST', headers: {'x-vp-studio': '1', 'content-type': blob.type}, body: blob, signal: o.signal})
  .then(async (res) => { const j = await res.json().catch(() => ({})); if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`); return {text: String(j.text ?? '').trim(), note: j.note as string | undefined}; });

/**
 * One recording, the way ChatGPT does it. start(); then one of:
 *   finish('keep')  stop, transcribe, and put the words in the box to edit,
 *   finish('send')  stop, transcribe, and hand the words back (the box sends them straight away),
 *   cancel()        stop and drop the recording.
 * `levels` (0-1, newest last) drive the wave from the real mic. `interim` is the words so far: while recording, the
 * audio so far is re-transcribed every ~1 s on the studio computer (a small, fast model; the final text uses the big one), so the words appear as you speak.
 */
export function useDictation(onText: (text: string) => void) {
  const cb = useRef(onText); cb.current = onText;
  const rec = useRef<Recording | null>(null);
  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [since, setSince] = useState(0);
  const [levels, setLevels] = useState<number[]>([]);
  const [interim, setInterim] = useState('');

  const release = () => {
    const r = rec.current; if (!r) return;
    clearInterval(r.timer); clearInterval(r.live); r.ctl?.abort(); r.stream.getTracks().forEach((t) => t.stop()); void r.ctx?.close().catch(() => {});
    rec.current = null; setListening(false); setLevels([]);
  };

  const start = useCallback(async () => {
    if (rec.current || transcribing) return;
    setError(null);
    if (!speechUsable()) { setError(NO_SPEECH_HINT); return; }
    const ready = await dictationReady();
    if (!ready.ready) { setError(`Dictation is not set up on the studio computer yet. ${ready.fix ?? ''} ${ready.command ?? ''} (Settings, This computer lists it.)`.trim()); readyP = null; return; }
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({audio: {echoCancellation: true, noiseSuppression: true}}); } catch (e) { setError(micError(e)); return; }
    const mime = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'].find((m) => MediaRecorder.isTypeSupported?.(m));
    const mr = new MediaRecorder(stream, mime ? {mimeType: mime} : undefined);
    const chunks: Blob[] = [];
    mr.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    const r: Recording = {mr, stream, chunks, at: Date.now()};
    // The wave follows the real mic level.
    try {
      const ctx = new AudioContext(); const an = ctx.createAnalyser(); an.fftSize = 512;
      ctx.createMediaStreamSource(stream).connect(an);
      const buf = new Uint8Array(an.fftSize);
      r.ctx = ctx;
      r.timer = window.setInterval(() => {
        an.getByteTimeDomainData(buf);
        let peak = 0; for (const v of buf) peak = Math.max(peak, Math.abs(v - 128));
        setLevels((l) => [...l.slice(-63), Math.min(1, peak / 64)]);
      }, 70);
    } catch { /* no wave, recording still works */ }
    rec.current = r;
    mr.start(250);
    // Live words: the recording so far, again every ~1 s (one request at a time; Whisper takes about a second).
    r.live = window.setInterval(async () => {
      if (r.busy || !r.chunks.length || rec.current !== r) return;
      r.busy = true; r.ctl = new AbortController();
      try { const {text: t} = await post(new Blob(r.chunks, {type: mr.mimeType || 'audio/webm'}), {signal: r.ctl.signal, live: true}); if (rec.current === r && t) setInterim(t); }
      catch { /* the final pass will tell */ } finally { r.busy = false; }
    }, 1200);
    setInterim(''); setSince(Date.now()); setListening(true);
  }, [transcribing]);

  /** Stop and turn the recording into text on the studio computer. */
  const finish = useCallback((how: 'keep' | 'send') => new Promise<string>((resolve) => {
    const r = rec.current;
    if (!r) { resolve(''); return; }
    r.mr.onstop = async () => {
      const type = r.mr.mimeType || 'audio/webm';
      release();
      const blob = new Blob(r.chunks, {type});
      if (blob.size < 1200) { setInterim(''); resolve(''); return; }   // a tap, nothing said
      setTranscribing(true);
      try {
        const {text, note} = await post(blob, {seconds: (Date.now() - r.at) / 1000});
        if (note) setError(note);
        if (!text) setError('No words heard. Try again a little closer to the mic.');
        if (how === 'keep' && text) cb.current(text);
        resolve(text);
      } catch (e) { setError(`Could not turn the recording into text: ${(e as Error).message}`); resolve(''); }
      finally { setTranscribing(false); setInterim(''); }
    };
    r.mr.stop();
  }), []);

  const cancel = useCallback(() => { const r = rec.current; if (!r) return; r.mr.onstop = null; try { r.mr.stop(); } catch { /* already stopped */ } release(); setInterim(''); }, []);
  useEffect(() => () => { const r = rec.current; if (r) { r.mr.onstop = null; try { r.mr.stop(); } catch { /* */ } r.stream.getTracks().forEach((t) => t.stop()); } }, []);
  return {listening, transcribing, interim, error, since, levels, start, finish, cancel, clearError: () => setError(null), usable: speechUsable()};
}

/** Adds spoken words to the end of a text: "fix the title" + "and the colour" -> "fix the title and the colour". */
export const appendSpoken = (text: string, spoken: string) => (text.trim() ? `${text.replace(/\s+$/, '')} ${spoken}` : spoken.charAt(0).toUpperCase() + spoken.slice(1));
