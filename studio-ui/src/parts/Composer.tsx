/** The message box: type or talk, Enter sends (Shift+Enter for a new line). Used on the start page and in a video's chat. */
import {modelLabel} from './models';
import {useEffect, useRef, useState} from 'react';
import {Icon} from '../icons';
import {appendSpoken, useDictation} from './Dictation';

export function Composer({placeholder, onSend, busy, onStop, model, about, onClearAbout, autoFocus, value, onValue}: {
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
    if (!t) return;
    setSending(true);
    try { await onSend(t); set(''); } catch { set(t); } finally { setSending(false); }
  };
  const talk = () => { d.clearError(); void d.start(); };
  const canSend = !sending && !d.transcribing && (!!text.trim() || d.listening);
  return (
    <div className={`composer${d.listening ? ' rec' : ''}`}>
      {about ? <div className="about"><span className="mono sm">At {about}</span><button className="btn sm ghost" onClick={onClearAbout} aria-label="Not about a moment"><Icon name="x" size={14} /></button></div> : null}
      <label htmlFor="msg" className="sr">Message</label>
      <textarea id="msg" ref={ta} rows={1} placeholder={d.listening ? 'Listening…' : d.transcribing ? 'Turning your words into text…' : placeholder} value={shown}
        readOnly={d.listening}
        // Tapping the text while talking stops the mic and keeps the words to edit.
        onClick={() => { if (d.listening) void d.finish('keep'); }}
        onChange={(e) => set(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } else if (e.key === 'Escape' && d.listening) d.cancel(); }} />
      {d.error ? <span className="live-words" role="status">{d.error}</span> : null}
      <div className="composer-row">
        {d.listening ? (
          <div className="rec-bar" aria-live="polite">
            <span className="rec-dot" /><Clock since={d.since} />
            <Wave levels={d.levels} />
          </div>
        ) : d.transcribing ? (
          <div className="rec-bar" aria-live="polite"><span className="rec-dot busy" /><span className="mono sm rec-time">Transcribing on your computer…</span></div>
        ) : model ? <span className="pill" title="Change in Settings › Models">{model}</span> : <span />}
        <div className="composer-r">
          {d.listening ? (
            <>
              <button className="round ghost" aria-label="Cancel talking" title="Cancel (Esc)" onClick={d.cancel}><Icon name="x" size={20} /></button>
            </>
          ) : (
            <>
              {busy && onStop ? <button className="round" aria-label="Stop the lead" title="Stop the lead" onClick={onStop}><Icon name="stop" /></button> : null}
              {text.trim() ? <button className="round ghost" aria-label={d.usable ? 'Talk' : 'Talk (how to dictate here)'} title="Talk" onClick={talk} style={d.usable ? undefined : {opacity: 0.6}}><Icon name="mic" size={20} /></button> : null}
            </>
          )}
          {/* One main button, as in ChatGPT: the mic when the box is empty, Send once there are words (typed or spoken). */}
          {!d.listening && !text.trim()
            ? <button className="round inv" aria-label={d.usable ? 'Talk' : 'Talk (how to dictate here)'} title="Talk" onClick={talk}><Icon name="mic" size={20} /></button>
            : <button className="round inv" aria-label="Send" title="Send (Enter)" onClick={() => void send()} disabled={!canSend}><Icon name="up" /></button>}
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
