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
import {DecisionsList, NowCard, at} from './Stages';
import {CommentsView} from './CommentsView';
import {ExtensionPanel} from './ExtensionPanel';
import {LeadCard, OpenInClaude, ReportDialog} from '../parts/Lead';
import type {IssueReport} from '../../../src/studio/api-types';
import type {ChatMessage} from '../../../src/studio/api-types';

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
  // The top bar's Claude button opens and closes this chat.
  useEffect(() => { const t = () => setOpenState((o) => { try { sessionStorage.setItem('vp-studio-chat', o ? 'closed' : 'open'); } catch { /* private mode */ } return !o; }); addEventListener('st-claude', t); return () => removeEventListener('st-claude', t); }, []);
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

/**
 * The right column (a sheet on narrow screens), about this video only: Now, Autopilot's log (History once you drive),
 * runs with their logs, the tools placed here (Queue, Costs) and the video lead. Feedback: every comment on the video.
 */
export function ActivityPane({ctx, onClose}: {ctx: VideoCtx; onClose?: () => void}) {
  const [tab, setTab] = useState<'activity' | 'feedback'>('activity');
  const p = ctx.video.autopilot;
  const owns = !!p && p.status !== 'stopped';
  const open = ctx.video.comments.filter((c) => c.status !== 'resolved').length;
  const tools = ctx.video.panels.filter((x) => x.at === 'activity');
  return (
    <section className="st-pane" aria-label="Activity">
      <header className="st-pane-head">
        <div role="tablist" aria-label="Activity or feedback" className="st-pane-tabs">
          <button role="tab" aria-selected={tab === 'activity'} className="st-pane-tab" onClick={() => setTab('activity')}>Activity</button>
          <button role="tab" aria-selected={tab === 'feedback'} className="st-pane-tab" onClick={() => setTab('feedback')}>Feedback{open > 0 && <span className="st-counter">{open}</span>}</button>
        </div>
        <span className="st-grow" />
        {onClose && <IconButton icon="pane-close" size="sm" label="Hide activity" onClick={onClose} />}
      </header>
      {tab === 'feedback' ? <CommentsView ctx={ctx} /> : <>
        <NowCard ctx={ctx} />
        {p && p.decisions.length > 0 && (
          <div className="st-pane-runs">
            <Text as="h2" variant="label">{owns ? 'Autopilot log' : 'History'}</Text>
            <DecisionsList ctx={ctx} />
          </div>
        )}
        <div className="st-pane-runs">
          <Text as="h2" variant="label">Runs</Text>
          {ctx.video.runs.length ? <RunsBar ctx={ctx} /> : <Text variant="body-s" tone="secondary">No runs yet. Runs started by you, Autopilot or a tool show up here with their log.</Text>}
        </div>
        {tools.map((t) => (
          <details key={`${t.ext}-${t.id}`} className="st-pane-tool">
            <summary><Text variant="label">{t.title}</Text></summary>
            <ExtensionPanel channel={ctx.channel} slug={ctx.slug} panel={t} refreshKey={ctx.video.runs.length} onRun={ctx.refresh} />
          </details>
        ))}
        {owns && <LeadCard ctx={ctx} />}
      </>}
    </section>
  );
}

/** One entry of the Ask conversation: your message, Claude's answer (with proposed actions), or an Autopilot call. */
type Entry = {kind: 'chat'; m: ChatMessage} | {kind: 'pilot'; at: string; step: string; verdict: string; reason: string};

/** Claude's answer: text, then each proposed action as a card. Nothing runs until Approve. */
function Answer({ctx, m}: {ctx: VideoCtx; m: ChatMessage}) {
  return <AnswerView m={m} onAct={async (i, approve) => { const chat = await api.chatAct(ctx.channel, ctx.slug, m.id, i, approve); ctx.setVideo({...ctx.video, chat}); await ctx.refresh(); }} />;
}
/** An answer in any chat (a video's or the studio-wide one); onAct approves or dismisses proposal i. */
export function AnswerView({m, onAct}: {m: ChatMessage; onAct: (i: number, approve: boolean) => Promise<void>}) {
  const toast = useToast();
  const [busy, setBusy] = useState<number | null>(null);
  const [report, setReport] = useState<IssueReport | null>(null);
  const act = async (i: number, approve: boolean) => {
    setBusy(i);
    try { await onAct(i, approve); }
    catch (e) { toast((e as Error).message, {variant: 'error'}); }
    finally { setBusy(null); }
  };
  if (m.status === 'thinking') return (
    <div className="st-chat-msg is-claude is-thinking"><Text variant="body-s"><span className="st-think" aria-hidden="true" /> Thinking</Text>{m.progress && <Text variant="caption" tone="secondary" className="st-mono">{m.progress}</Text>}</div>
  );
  return (
    <div className={`st-chat-msg is-claude${m.status === 'failed' ? ' is-failed' : ''}`}>
      <Text variant="body-s" className="st-chat-text">{m.text}</Text>
      {m.actions?.map((a, i) => (
        <div key={i} className={`st-proposal is-${a.state}`}>
          <Icon name={a.state === 'done' ? 'circle-check' : a.state === 'failed' ? 'circle-x' : a.state === 'dismissed' ? 'minus' : 'zap'} size="sm" />
          <div className="st-grow">
            <Text variant="body-s">{a.label}</Text>
            {a.state !== 'proposed' && <Text variant="caption" tone="secondary" className="st-proposal-msg">{a.state === 'dismissed' ? 'Dismissed' : a.message ?? a.state}</Text>}
            {a.report && <div className="st-row"><Button size="sm" variant="primary" icon="copy" onClick={() => setReport({title: a.label, text: a.report!})}>Copy for Claude</Button></div>}
          </div>
          {a.state === 'proposed' && (
            <div className="st-row">
              <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => act(i, false)}>Dismiss</Button>
              <Button size="sm" variant="primary" loading={busy === i} disabled={busy !== null} onClick={() => act(i, true)}>Approve</Button>
            </div>
          )}
        </div>
      ))}
      <Text variant="caption" tone="secondary">Claude · {at(m.at)}{m.status === 'failed' ? ' · did not finish' : ''}</Text>
      <ReportDialog report={report} onClose={() => setReport(null)} />
    </div>
  );
}

/** Ask: a watchdog for the whole video. It sees every step, Autopilot's calls, runs and logs, and proposes actions. */
function Ask({ctx, about}: {ctx: VideoCtx; about: PaneTarget}) {
  const touch = useMedia('(pointer: coarse)');
  const toast = useToast();
  const [text, setText] = useDraft(`ask:${ctx.channel}/${ctx.slug}`);
  const [sending, setSending] = useState(false);
  const d = useDictation((w) => setText((t) => appendSpoken(t, w)));
  const msgs = ctx.video.chat?.messages ?? [];
  const thinking = msgs.some((m) => m.status === 'thinking');
  // Autopilot's calls that need a human eye show in the conversation, so you can answer them right here.
  const pilot: Entry[] = (ctx.video.autopilot?.decisions ?? []).filter((x) => x.verdict === 'sent back' || x.verdict === 'stopped' || x.verdict === 'warning')
    .map((x) => ({kind: 'pilot', at: x.at, step: x.step, verdict: x.verdict, reason: x.reason}));
  const since = msgs[0]?.at ?? new Date(Date.now() - 3600_000).toISOString();
  const entries: Entry[] = [...msgs.map((m): Entry => ({kind: 'chat', m})), ...pilot.filter((x) => x.kind === 'pilot' && x.at >= since)]
    .sort((a, b) => ((a.kind === 'chat' ? a.m.at : a.at) < (b.kind === 'chat' ? b.m.at : b.at) ? -1 : 1)).slice(-40);
  const end = useRef<HTMLDivElement>(null);
  const lastKey = msgs.at(-1) ? `${msgs.at(-1)!.id}${msgs.at(-1)!.status}${msgs.at(-1)!.actions?.length ?? 0}` : '';
  useEffect(() => { end.current?.scrollIntoView({block: 'end'}); }, [entries.length, lastKey]);
  const name = (id: string) => ctx.video.steps.find((s) => s.id === id)?.name ?? id;
  const send = async () => {
    if (!text.trim() || thinking) return;
    setSending(true);
    try { const chat = await api.chat(ctx.channel, ctx.slug, text.trim(), about.label); ctx.setVideo({...ctx.video, chat}); setText(''); }
    catch (e) { toast((e as Error).message, {variant: 'error'}); }
    finally { setSending(false); }
  };
  const stop = async () => { try { await api.chatStop(ctx.channel, ctx.slug); await ctx.refresh(); } catch (e) { toast((e as Error).message, {variant: 'error'}); } };
  return (
    <>
      {entries.length ? (
        <div className="st-chat-log" role="log" aria-label="Conversation with Claude" tabIndex={0}>
          {entries.map((e) => e.kind === 'pilot'
            ? <div key={`p-${e.at}-${e.step}`} className={`st-chat-pilot is-${e.verdict.replace(' ', '-')}`}><Icon name="rocket" size="sm" /><Text variant="caption"><strong>Autopilot</strong> · {name(e.step)} {e.verdict} · {at(e.at)}<br />{e.reason}</Text></div>
            : e.m.role === 'you'
              ? <div key={e.m.id} className="st-chat-msg is-you"><Text variant="body-s" className="st-chat-text">{e.m.text}</Text><Text variant="caption" tone="secondary">You · {at(e.m.at)}</Text></div>
              : <Answer key={e.m.id} ctx={ctx} m={e.m} />)}
          <div ref={end} />
        </div>
      ) : (
        <div className="st-chat-empty">
          <Text variant="body-s" tone="secondary">Ask about anything in this video. Claude sees every step, what Autopilot decided and why, the runs and their logs, and your comments. When something should change it proposes an action, and nothing happens until you approve it.</Text>
          <div className="st-row st-wrap">
            {['Why did it run Topic again?', 'What is Autopilot doing now?', 'Why is Research not passing?'].map((q) => <Button key={q} size="sm" onClick={() => setText(q)}>{q}</Button>)}
          </div>
        </div>
      )}
      <div className="st-chat-compose">
        <p className="st-pane-live" aria-live="polite">{d.listening ? d.interim : d.error ?? ''}</p>
        <Textarea label="Ask Claude" hideLabel rows={2} value={text} autoFocus={!touch} placeholder={(d.supported ? 'Ask, or talk with the mic.' : 'Ask Claude about this video.') + (touch ? '' : ' ⌘↵ sends.')}
          onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) send(); }} />
        <div className="st-row st-wrap">
          {d.supported && (
            <button className={`st-bigmic is-compact${d.listening ? ' is-live' : ''}`} aria-pressed={d.listening} onClick={d.listening ? d.stop : d.start} aria-label={d.listening ? 'Stop listening' : 'Talk'}>
              <span className="st-bigmic-ring"><Icon name={d.listening ? 'stop' : 'mic'} size="md" /></span>
            </button>
          )}
          <span className="st-grow" />
          {thinking
            ? <Button size="sm" icon="stop" onClick={stop}>Stop</Button>
            : <Button size="sm" variant="primary" icon="send" disabled={!text.trim()} loading={sending} onClick={send}>Ask</Button>}
        </div>
      </div>
    </>
  );
}

/** The chat panel: Ask (the whole video) and Notes (comments for what is open, read by its next run). */
export function ClaudePane({ctx, about, onClose}: {ctx: VideoCtx; about: PaneTarget; onClose?: () => void}) {
  const [mode, setMode] = useState<'ask' | 'notes'>(() => { try { return (sessionStorage.getItem('vp-studio-chat-mode') as 'ask' | 'notes') || 'ask'; } catch { return 'ask'; } });
  const pick = (m: 'ask' | 'notes') => { setMode(m); try { sessionStorage.setItem('vp-studio-chat-mode', m); } catch { /* private mode */ } };
  const toast = useToast();
  const live = ctx.video.runs.filter((r) => r.runner === 'claude' && (r.status === 'running' || r.status === 'queued'));
  const chatSession = [...(ctx.video.chat?.messages ?? [])].reverse().find((m) => m.session)?.session;
  const stopRuns = async () => {
    try { for (const r of live) await api.stopRun(r.id); await ctx.refresh(); toast(`Stopped ${live.length} Claude run${live.length > 1 ? 's' : ''}`, {variant: 'neutral'}); }
    catch (e) { toast((e as Error).message, {variant: 'error'}); }
  };
  return (
    <section className="st-chat-body">
      <header className="st-chat-head">
        <Icon name="claude" size="md" />
        <div className="st-grow">
          <Text as="h2" variant="title">Claude</Text>
          <Text variant="caption" tone="secondary">{live.length ? `${live.map((r) => r.label).join(' · ')}: working` : 'Watching this video'}</Text>
        </div>
        {live.length > 0 && <Button size="sm" variant="ghost" icon="stop" onClick={stopRuns}>Stop runs</Button>}
        {chatSession && <OpenInClaude session={chatSession} channel={ctx.channel} cwd={ctx.video.root} busy={ctx.video.chat?.messages.some((m) => m.status === 'thinking')} label="Open" />}
        {onClose && <IconButton icon="x" size="sm" label="Close Claude" onClick={onClose} />}
      </header>
      <div className="st-chat-modes" role="tablist" aria-label="Chat mode">
        <button role="tab" aria-selected={mode === 'ask'} className="st-chat-mode" onClick={() => pick('ask')}>Ask</button>
        <button role="tab" aria-selected={mode === 'notes'} className="st-chat-mode" onClick={() => pick('notes')}>Notes for {about.label.replace(/^Step: /, '')}</button>
      </div>
      {mode === 'ask' ? <Ask ctx={ctx} about={about} /> : <Notes ctx={ctx} about={about} />}
    </section>
  );
}

/** Notes: what you say about the open step or scene is saved as a comment for its next run, or sent with a run now. */
function Notes({ctx, about}: {ctx: VideoCtx; about: PaneTarget}) {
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
    <>
      <Thread ctx={ctx} about={about} />
      <div className="st-chat-compose">
        <p className="st-pane-live" aria-live="polite">{d.listening ? d.interim : d.error ?? ''}</p>
        <Textarea label="Note for the next run" hideLabel rows={2} value={text} autoFocus={!touch} placeholder={(d.supported ? 'Talk with the mic, or type.' : 'Type here (or macOS dictation: Fn twice).') + (touch ? '' : ' ⌘↵ sends.')}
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
    </>
  );
}
