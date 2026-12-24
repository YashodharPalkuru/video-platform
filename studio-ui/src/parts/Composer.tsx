/** The message box: type, talk or attach, Enter sends (Shift+Enter for a new line). Used on the start page and in a video's chat. */
import {modelLabel} from './models';
import {useEffect, useRef, useState} from 'react';
import {Icon} from '../icons';
import {appendSpoken, useDictation} from './Dictation';
import {ACCEPT, Attached, MAX_FILES, type Uploads} from './uploads';

/** As many characters as the studio takes (cli/studio-chat.ts). */
const MAX_TEXT = 20_000;
/** A longer paste becomes a text file on the message. */
const LONG_PASTE = 6000;

export function Composer({placeholder, onSend, busy, onStop, model, about, onClearAbout, autoFocus, value, onValue, uploads: u, needsWords}: {
  /** Files can go with the message; whoever sends it empties the list. */
  uploads?: Uploads; /** Files alone are not enough here. */ needsWords?: boolean;
  placeholder: string; onSend: (text: string) => Promise<unknown> | void; busy?: boolean; onStop?: () => void;
  model?: string; about?: string; onClearAbout?: () => void; autoFocus?: boolean; value?: string; onValue?: (v: string) => void;
}) {
  const [own, setOwn] = useState('');
  const text = value ?? own;
  const set = onValue ?? setOwn;
  const [sending, setSending] = useState(false);
  const ta = useRef<HTMLTextAreaElement>(null);
  const d = useDictation((spoken) => set(appendSpoken(text, spoken)));
  const shown = (d.listening || d.transcribing) && d.interim ? appendSpoken(text, d.interim) : text;
  useEffect(() => { const t = ta.current; if (!t) return; t.style.height = 'auto'; t.style.height = `${Math.min(240, t.scrollHeight)}px`; }, [shown]);
  useEffect(() => { if (autoFocus) ta.current?.focus(); }, [autoFocus]);
  const send = async () => {
    if (sending) return;
    let t = text;
    // Talking: Send stops the mic and sends what was said, in one tap (like ChatGPT, without a separate stop).
    if (d.listening) { const spoken = await d.finish('send'); t = spoken ? appendSpoken(text, spoken) : text; }
    t = t.trim();
    if (!t && !(files && !needsWords) || t.length > MAX_TEXT || u?.waiting) return;
    setSending(true);
    try { await onSend(t); set(''); } catch { set(t); } finally { setSending(false); }
  };
  const talk = () => { d.clearError(); void d.start(); };
  const files = !!u?.ids.length, some = !!text.trim() || !!u?.items.length, over = text.length - MAX_TEXT;
  const canSend = !sending && !d.transcribing && !u?.waiting && over <= 0 && (!!text.trim() || d.listening || (files && !needsWords));
  const pick = useRef<HTMLInputElement>(null);
  const [dropping, setOver] = useState(false);
  const add = useRef(u?.add); add.current = u?.add;
  // A file dropped anywhere on the page lands here; without this the browser would leave the studio and open it.
  const takes = !!u;
  useEffect(() => {
    if (!takes) return;
    const has = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
    const move = (e: DragEvent) => { if (has(e)) { e.preventDefault(); setOver(true); } };
    const out = (e: DragEvent) => { if (!e.relatedTarget) setOver(false); };
    const drop = (e: DragEvent) => { if (!has(e)) return; e.preventDefault(); setOver(false); add.current?.(e.dataTransfer!.files); };
    addEventListener('dragover', move); addEventListener('dragleave', out); addEventListener('drop', drop);
    return () => { removeEventListener('dragover', move); removeEventListener('dragleave', out); removeEventListener('drop', drop); };
  }, [takes]);
  return (
    <div className={`composer${d.listening ? ' rec' : ''}${dropping ? ' drop' : ''}`}>
      {dropping ? <div className="drop-here" aria-hidden="true">Drop to attach</div> : null}
      {u?.items.length ? <Attached u={u} /> : null}
      {about ? <div className="about"><span className="mono sm">At {about}</span><button className="btn sm ghost" onClick={onClearAbout} aria-label="Not about a moment"><Icon name="x" size={14} /></button></div> : null}
      <label htmlFor="msg" className="sr">Message</label>
      <textarea id="msg" ref={ta} rows={1} placeholder={d.listening ? 'Listening…' : d.transcribing ? 'Turning your words into text…' : placeholder} value={shown}
        readOnly={d.listening}
        // Tapping the text while talking stops the mic and keeps the words to edit.
        onClick={() => { if (d.listening) void d.finish('keep'); }}
        onChange={(e) => set(e.target.value)}
        onPaste={(e) => {
          if (!u) return;
          const fs = e.clipboardData.files, t = e.clipboardData.getData('text/plain');
          if (fs.length && !t) { e.preventDefault(); u.add(fs); }
          else if (t.length > LONG_PASTE) { e.preventDefault(); u.add([new File([t], 'pasted-text.txt', {type: 'text/plain'})]); }
        }}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } else if (e.key === 'Escape' && d.listening) d.cancel(); }} />
      {over > 0 ? <span className="live-words" role="status">Too long by {over.toLocaleString('en-US')} characters{u ? ': attach the long part as a text file' : ''}.</span> : null}
      {d.error ? <span className="live-words" role="status">{d.error}</span> : null}
      <div className="composer-row">
        {d.listening ? (
          <div className="rec-bar" aria-live="polite">
            <span className="rec-dot" /><Clock since={d.since} />
            <Wave levels={d.levels} />
          </div>
        ) : d.transcribing ? (
          <div className="rec-bar" aria-live="polite"><span className="rec-dot busy" /><span className="mono sm rec-time">Turning it into text…</span></div>
        ) : <div className="composer-l">
          {u ? <><button type="button" className="round ghost" aria-label="Attach files" title={u.items.length >= MAX_FILES ? `At most ${MAX_FILES} files on one message` : 'Attach a video, sound, picture or document'} disabled={u.items.length >= MAX_FILES} onClick={() => pick.current?.click()}><Icon name="clip" size={20} /></button>
            <input ref={pick} type="file" multiple hidden accept={ACCEPT} onChange={(e) => { u.add([...(e.target.files ?? [])]); e.target.value = ''; ta.current?.focus(); }} /></> : null}
          {model ? <span className="pill" title="Change in Settings › Models">{model}</span> : null}</div>}
        <div className="composer-r">
          {d.listening ? (
            <>
              <button className="round ghost" aria-label="Cancel talking" title="Cancel (Esc)" onClick={d.cancel}><Icon name="x" size={20} /></button>
            </>
          ) : (
            <>
              {busy && onStop ? <button className="round" aria-label="Stop the lead" title="Stop the lead" onClick={onStop}><Icon name="stop" /></button> : null}
              {some ? <button className="round ghost" aria-label={d.usable ? 'Talk' : 'Talk (how to dictate here)'} title="Talk" onClick={talk} style={d.usable ? undefined : {opacity: 0.6}}><Icon name="mic" size={20} /></button> : null}
            </>
          )}
          {/* One main button, as in ChatGPT: the mic when the box is empty, Send once there are words (typed or spoken). */}
          {!d.listening && !some
            ? <button className="round inv" aria-label={d.usable ? 'Talk' : 'Talk (how to dictate here)'} title="Talk" onClick={talk}><Icon name="mic" size={20} /></button>
            : <button className="round inv" aria-label="Send" title={u?.waiting ? 'Sends once the upload is done' : 'Send (Enter)'} onClick={() => void send()} disabled={!canSend}><Icon name="up" /></button>}
        </div>
      </div>
    </div>
  );
}

/** m:ss since the mic opened. */
function Clock({since}: {since: number}) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 500); return () => clearInterval(t); }, []);
  const s = Math.max(0, Math.floor((Date.now() - since) / 1000));
  return <span className="mono sm rec-time">{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</span>;
}

/** The bars while the mic is on: the real mic level, newest on the right. */
const Wave = ({levels}: {levels: number[]}) => {
  const bars = [...Array(Math.max(0, 64 - levels.length)).fill(0), ...levels];
  return <span className="wave" aria-hidden="true">{bars.map((v, i) => <i key={i} style={{height: `${10 + Math.round(v * 90)}%`}} />)}</span>;
};

/** "claude:opus" / "opus" / "account" → what the owner reads. */
export const modelName = (m?: string) => {
  const x = (m ?? '').replace(/^claude:/, '');
  if (!x || x === 'account') return 'Claude (your default)';
  if (/^(codex|agy|gemini)(:|$)/.test(x)) return modelLabel(x);
  const n = {opus: 'Claude Opus', sonnet: 'Claude Sonnet', haiku: 'Claude Haiku', fable: 'Claude Fable'}[x];
  return n ?? x;
};
