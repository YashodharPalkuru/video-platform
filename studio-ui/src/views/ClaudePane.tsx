/**
 * Claude, as a chat that pops up from the bottom-right button of every video page (ClaudeChat), and the Activity
 * pane on the right (ActivityPane: Autopilot's decisions, live runs with their logs).
 * What you say goes to what you are looking at: the open step, the open scene, or the render on Watch. Save it as a
 * comment (the next run reads it) or, on a Claude step, run the step with it as the instruction.
 * Talking: press the big mic, speak, press again. The words land in the box so you can fix them before sending.
 */
import {useEffect, useRef, useState} from 'react';
import {Button, Icon, IconButton, Text, Textarea, useToast} from '../ui';
import type {CommentTarget} from '../parts/Comments';
import type {VideoCtx} from './VideoPage';
import {api} from '../api';
import {appendSpoken, useDictation} from '../parts/Dictation';
import {RunsBar} from './RunsBar';
import {pickStep} from './StepsView';
import {ago, langName, useDraft, useMedia} from '../format';
import {DecisionsList} from './Stages';

export type PaneTarget = {label: string; target: CommentTarget; runStep?: string};

/** What the pane talks about, from the open tab. */
export function paneTarget(ctx: VideoCtx, tab: string, item?: string): PaneTarget {
  const {video, lang} = ctx;
  if (tab === 'scenes' && item && video.scenes.some((s) => s.id === item)) return {label: `Scene ${item} (${langName(lang)})`, target: {scene: item, lang, step: 'visuals'}};
  if (tab === 'watch') return {label: 'The render', target: {step: 'render', lang}};
  if (tab === 'comments' || tab === 'claims' || tab === 'tools' || tab === 'scenes') return {label: 'The whole video', target: {}};
  const step = pickStep(video, tab === 'steps' ? item : undefined);
  return {label: `Step: ${step.name}`, target: {step: step.id}, runStep: step.runner === 'claude' && step.status !== 'skip' ? step.id : undefined};
}

/** The conversation about one target: your comments on it, each with Claude's reply when a run addressed it. */
function Thread({ctx, about}: {ctx: VideoCtx; about: PaneTarget}) {
  const t = about.target;
  const msgs = ctx.video.comments.filter((c) => (t.scene ? c.scene === t.scene : !c.scene) && (t.step ? c.step === t.step : !c.step) && (!t.lang || !c.lang || c.lang === t.lang)).slice(-12);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({block: 'end'}); }, [msgs.length]);
  if (!msgs.length) return <Text variant="body-s" tone="secondary" className="st-chat-empty">Say what to change. Claude reads it on the next run of {about.label.toLowerCase()}, or right away with Send and run.</Text>;
  return (
    <div className="st-chat-log" role="log" aria-label="Conversation" tabIndex={0}>
      {msgs.map((c) => (
        <div key={c.id} className="st-chat-pair">
          <div className="st-chat-msg is-you"><Text variant="body-s">{c.text}</Text><Text variant="caption" tone="secondary">You · {ago(c.at)}</Text></div>
          {c.reply
            ? <div className="st-chat-msg is-claude"><Text variant="body-s">{c.reply}</Text><Text variant="caption" tone="secondary">Claude · {ago(c.addressedAt ?? c.at)}{c.status === 'resolved' ? ' · resolved' : ''}</Text></div>
            : <Text variant="caption" tone="secondary" className="st-chat-wait">{c.status === 'resolved' ? 'Resolved' : 'Waiting for the next run'}</Text>}
        </div>
      ))}
      <div ref={end} />
    </div>
  );
}

/**
 * Claude chat: a button at the bottom right that opens a chat panel over the page (Esc or the button closes it).
 * What you say goes to what you are looking at; the big mic is the fastest way in.
 */
export function ClaudeChat({ctx, about}: {ctx: VideoCtx; about: PaneTarget}) {
  const [open, setOpenState] = useState(() => { try { return sessionStorage.getItem('vp-studio-chat') === 'open'; } catch { return false; } });
  const setOpen = (v: boolean) => { setOpenState(v); try { sessionStorage.setItem('vp-studio-chat', v ? 'open' : 'closed'); } catch { /* private mode */ } };
  const live = ctx.video.runs.filter((r) => r.runner === 'claude' && (r.status === 'running' || r.status === 'queued')).length;
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); btn.current?.focus(); } };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      {open && (
        <div className="st-chat" role="dialog" aria-label="Claude">
          <ClaudePane ctx={ctx} about={about} onClose={() => { setOpen(false); btn.current?.focus(); }} />
        </div>
      )}
      <button ref={btn} className={`st-chat-fab${open ? ' is-open' : ''}`} aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name={open ? 'x' : 'claude'} size="md" />
        <span>{open ? 'Close' : 'Claude'}</span>
        {live > 0 && !open && <span className="st-count" aria-label={`${live} Claude run${live > 1 ? 's' : ''} going`}>{live}</span>}
      </button>
    </>
  );
}

/** The right column (a sheet on narrow screens): what Autopilot decided and what is running, with logs. */
export function ActivityPane({ctx, onClose}: {ctx: VideoCtx; onClose?: () => void}) {
  const p = ctx.video.autopilot;
  return (
    <section className="st-pane" aria-labelledby={onClose ? 'activity-title' : undefined} aria-label={onClose ? undefined : 'Activity'}>
      {onClose && (
        <header className="st-pane-head">
          <Icon name="refresh-cw" size="md" /><Text as="h2" variant="title" id="activity-title" className="st-grow">Activity</Text>
          <IconButton icon="pane-close" size="sm" label="Hide activity" onClick={onClose} />
        </header>
      )}
      {p && p.decisions.length > 0 && (
        <div className="st-pane-runs">
          <Text as="h3" variant="label">Decided for you</Text>
          <DecisionsList ctx={ctx} />
        </div>
      )}
      <div className="st-pane-runs">
        <Text as="h3" variant="label">Runs</Text>
        {ctx.video.runs.length ? <RunsBar ctx={ctx} /> : <Text variant="body-s" tone="secondary">No runs yet. Runs started by you, Autopilot or a tool show up here with their log.</Text>}
      </div>
    </section>
  );
}

/** The chat panel's body: what it is about, the conversation, the mic and the box. */
export function ClaudePane({ctx, about, onClose}: {ctx: VideoCtx; about: PaneTarget; onClose?: () => void}) {
  const touch = useMedia('(pointer: coarse)');
  const toast = useToast();
  const [text, setText] = useDraft(`pane:${ctx.channel}/${ctx.slug}/${JSON.stringify(about.target)}`);
  const [busy, setBusy] = useState<'comment' | 'run' | null>(null);
  const d = useDictation((w) => setText((t) => appendSpoken(t, w)));
  const live = ctx.video.runs.filter((r) => r.status === 'running' || r.status === 'queued');
  const send = async (how: 'comment' | 'run') => {
    if (!text.trim()) return;
    setBusy(how);
    try {
      const {comment} = await api.comment(ctx.channel, ctx.slug, {...about.target, text: text.trim()});
      ctx.upsertComment(comment);
      if (how === 'run') { await api.run(ctx.channel, ctx.slug, {step: about.runStep!}); await ctx.refresh(); toast('Claude started on it', {variant: 'success'}); }
      else toast(`Saved for the next run of ${about.label.toLowerCase()}`, {variant: 'success'});
      setText('');
    } catch (e) { toast((e as Error).message, {variant: 'error'}); }
    finally { setBusy(null); }
  };
  return (
    <section className="st-chat-body">
      <header className="st-chat-head">
        <Icon name="claude" size="md" />
        <div className="st-grow">
          <Text as="h2" variant="title">Claude</Text>
          <Text variant="caption" tone="secondary">About <strong className="st-pane-about">{about.label}</strong> · {live.length ? `${live[0].label}: ${live[0].status === 'queued' ? 'queued' : 'working'}` : 'idle'}</Text>
        </div>
        {onClose && <IconButton icon="x" size="sm" label="Close Claude" onClick={onClose} />}
      </header>
      <Thread ctx={ctx} about={about} />
      <div className="st-chat-compose">
        <p className="st-pane-live" aria-live="polite">{d.listening ? d.interim : d.error ?? ''}</p>
        <Textarea label="Message to Claude" hideLabel rows={3} value={text} autoFocus={!touch} placeholder={(d.supported ? 'Talk with the mic, or type.' : 'Type here (or macOS dictation: Fn twice).') + (touch ? '' : ' ⌘↵ sends.')}
          onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) send(about.runStep ? 'run' : 'comment'); }} />
        <div className="st-row st-wrap">
          {d.supported && (
            <button className={`st-bigmic is-compact${d.listening ? ' is-live' : ''}`} aria-pressed={d.listening} onClick={d.listening ? d.stop : d.start} aria-label={d.listening ? 'Stop listening' : 'Talk'}>
              <span className="st-bigmic-ring"><Icon name={d.listening ? 'stop' : 'mic'} size="md" /></span>
            </button>
          )}
          <span className="st-grow" />
          <Button size="sm" variant={about.runStep ? 'secondary' : 'primary'} icon="message-circle" disabled={!text.trim()} loading={busy === 'comment'} onClick={() => send('comment')}>Save for later</Button>
          {about.runStep && <Button variant="primary" size="sm" icon="zap" disabled={!text.trim() || live.some((r) => r.step === about.runStep)} loading={busy === 'run'} onClick={() => send('run')}>Send and run</Button>}
        </div>
      </div>
    </section>
  );
}
