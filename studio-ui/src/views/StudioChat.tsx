/**
 * The studio-wide Claude chat (the orchestrator): the bottom-right button on Home and channel pages. It sees every
 * video of every channel (steps, Autopilot, runs, failures, each video lead's notes) and answers "what's happening".
 * Its actions name their video and run only after Approve. Platform problems come back as a report to copy, never a fix.
 */
import {useCallback, useEffect, useRef, useState} from 'react';
import {Button, Icon, IconButton, Text, Textarea, useToast} from '../ui';
import type {ChatState} from '../../../src/studio/api-types';
import {api} from '../api';
import {appendSpoken, useDictation} from '../parts/Dictation';
import {useDraft, useMedia} from '../format';
import {AnswerView} from './ClaudePane';
import {OpenInClaude} from '../parts/Lead';
import {at} from './Stages';

export function StudioChat({onChanged}: {onChanged?: () => void}) {
  const [open, setOpenState] = useState(() => { try { return sessionStorage.getItem('vp-studio-orch') === 'open'; } catch { return false; } });
  const setOpen = (v: boolean) => { setOpenState(v); try { sessionStorage.setItem('vp-studio-orch', v ? 'open' : 'closed'); } catch { /* private mode */ } };
  const [chat, setChat] = useState<ChatState | null>(null);
  const toast = useToast();
  const load = useCallback(() => api.studioChat().then(setChat, (e) => toast(e.message, {variant: 'error'})), [toast]);
  useEffect(() => { if (open) load(); }, [open, load]);
  const thinking = !!chat?.messages.some((m) => m.status === 'thinking');
  useEffect(() => { if (!open || !thinking) return; const t = setInterval(load, 1500); return () => clearInterval(t); }, [open, thinking, load]);
  const btn = useRef<HTMLButtonElement>(null);
  // The top bar's Claude button opens and closes this chat.
  useEffect(() => { const t = () => setOpenState((o) => { try { sessionStorage.setItem('vp-studio-orch', o ? 'closed' : 'open'); } catch { /* private mode */ } return !o; }); addEventListener('st-claude', t); return () => removeEventListener('st-claude', t); }, []);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); btn.current?.focus(); } };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      {open && (
        <div className="st-chat" role="dialog" aria-label="Claude, all videos">
          <StudioPane chat={chat} setChat={setChat} thinking={thinking} onChanged={onChanged} onClose={() => { setOpen(false); btn.current?.focus(); }} />
        </div>
      )}
      <button ref={btn} className={`st-chat-fab${open ? ' is-open' : ''}`} aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name={open ? 'x' : 'claude'} size="md" />
        <span>{open ? 'Close' : 'Claude'}</span>
      </button>
    </>
  );
}

function StudioPane({chat, setChat, thinking, onClose, onChanged}: {chat: ChatState | null; setChat: (c: ChatState) => void; thinking: boolean; onClose: () => void; onChanged?: () => void}) {
  const touch = useMedia('(pointer: coarse)');
  const toast = useToast();
  const [text, setText] = useDraft('ask:_studio');
  const [sending, setSending] = useState(false);
  const d = useDictation((w) => setText((t) => appendSpoken(t, w)));
  const msgs = chat?.messages ?? [];
  const session = [...msgs].reverse().find((m) => m.session)?.session;
  const end = useRef<HTMLDivElement>(null);
  const lastKey = msgs.at(-1) ? `${msgs.at(-1)!.id}${msgs.at(-1)!.status}${msgs.at(-1)!.actions?.length ?? 0}` : '';
  useEffect(() => { end.current?.scrollIntoView({block: 'end'}); }, [msgs.length, lastKey]);
  const send = async (q = text) => {
    if (!q.trim() || thinking) return;
    setSending(true);
    try { setChat(await api.studioAsk(q.trim())); setText(''); }
    catch (e) { toast((e as Error).message, {variant: 'error'}); }
    finally { setSending(false); }
  };
  return (
    <section className="st-chat-body">
      <header className="st-chat-head">
        <Icon name="claude" size="md" />
        <div className="st-grow">
          <Text as="h2" variant="title">Claude</Text>
          <Text variant="caption" tone="secondary">{thinking ? 'Looking across your videos' : 'Watching every video'}</Text>
        </div>
        {session && <OpenInClaude session={session} busy={thinking} label="Open" />}
        <IconButton icon="x" size="sm" label="Close Claude" onClick={onClose} />
      </header>
      {msgs.length ? (
        <div className="st-chat-log" role="log" aria-label="Conversation with Claude" tabIndex={0}>
          {msgs.map((m) => m.role === 'you'
            ? <div key={m.id} className="st-chat-msg is-you"><Text variant="body-s" className="st-chat-text">{m.text}</Text><Text variant="caption" tone="secondary">You · {at(m.at)}</Text></div>
            : <AnswerView key={m.id} m={m} onAct={async (i, approve) => { setChat(await api.studioAct(m.id, i, approve)); onChanged?.(); }} />)}
          <div ref={end} />
        </div>
      ) : (
        <div className="st-chat-empty">
          <Text variant="body-s" tone="secondary">Ask about all your videos at once. Claude sees every video's steps, Autopilot, runs and failures, and what each video's lead remembers. It proposes actions for a video, and nothing happens until you approve. Platform problems come back as a report you copy into Claude Code.</Text>
          <div className="st-row st-wrap">
            {['What’s happening across my videos?', 'Which videos need me?', 'Is anything stuck on a platform issue?'].map((q) => <Button key={q} size="sm" onClick={() => send(q)}>{q}</Button>)}
          </div>
        </div>
      )}
      <div className="st-chat-compose">
        <p className="st-pane-live" aria-live="polite">{d.listening ? d.interim : d.error ?? ''}</p>
        <Textarea label="Ask Claude about all videos" hideLabel rows={2} value={text} autoFocus={!touch} placeholder={(d.supported ? 'Ask, or talk with the mic.' : 'Ask about all your videos.') + (touch ? '' : ' ⌘↵ sends.')}
          onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) send(); }} />
        <div className="st-row st-wrap">
          {d.supported && (
            <button className={`st-bigmic is-compact${d.listening ? ' is-live' : ''}`} aria-pressed={d.listening} onClick={d.listening ? d.stop : d.start} aria-label={d.listening ? 'Stop listening' : 'Talk'}>
              <span className="st-bigmic-ring"><Icon name={d.listening ? 'stop' : 'mic'} size="md" /></span>
            </button>
          )}
          <span className="st-grow" />
          {thinking
            ? <Button size="sm" icon="stop" onClick={async () => { await api.studioStop().catch(() => {}); }}>Stop</Button>
            : <Button size="sm" variant="primary" icon="send" disabled={!text.trim()} loading={sending} onClick={() => send()}>Ask</Button>}
        </div>
      </div>
    </section>
  );
}
