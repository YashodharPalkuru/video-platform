/**
 * The Claude pane, right of every video page: what Claude (or vp) is doing now, and one place to talk to it.
 * What you say goes to what you are looking at: the open step, the open scene, or the render on Watch. Save it as a
 * comment (the next run reads it) or, on a Claude step, run the step with it as the instruction.
 * Talking: press the big mic, speak, press again. The words land in the box so you can fix them before sending.
 */
import {useState} from 'react';
import {Button, Icon, IconButton, Text, Textarea, useToast} from '../ui';
import type {CommentTarget} from '../parts/Comments';
import type {VideoCtx} from './VideoPage';
import {api} from '../api';
import {appendSpoken, useDictation} from '../parts/Dictation';
import {RunsBar} from './RunsBar';
import {pickStep} from './StepsView';
import {langName, useDraft, useMedia} from '../format';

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

/** inSheet: the sheet already shows the "Claude" title and a close button, so the pane shows only its status line. */
export function ClaudePane({ctx, about, onClose, inSheet}: {ctx: VideoCtx; about: PaneTarget; onClose?: () => void; inSheet?: boolean}) {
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
      if (how === 'comment') {
        const {comment} = await api.comment(ctx.channel, ctx.slug, {...about.target, text: text.trim()});
        ctx.upsertComment(comment); toast(`Comment saved on ${about.label.toLowerCase()}`, {variant: 'success'});
      } else {
        await api.run(ctx.channel, ctx.slug, {step: about.runStep!, extra: {instruction: text.trim()}});
        await ctx.refresh(); toast('Claude started', {variant: 'success'});
      }
      setText('');
    } catch (e) { toast((e as Error).message, {variant: 'error'}); }
    finally { setBusy(null); }
  };
  return (
    <section className="st-pane" aria-labelledby={inSheet ? undefined : 'pane-title'} aria-label={inSheet ? 'Claude' : undefined}>
      <header className={`st-pane-head${inSheet ? ' is-sheet' : ''}`}>
        {!inSheet && <><Icon name="claude" size="md" /><Text as="h2" variant="title" id="pane-title">Claude</Text></>}
        <Text variant="caption" tone="secondary" className="st-grow">{live.length ? `${live[0].label}: ${live[0].status === 'queued' ? 'queued' : 'working'}` : 'Idle'}</Text>
        {onClose && <IconButton icon="pane-close" size="sm" label="Hide the Claude pane" onClick={onClose} />}
      </header>

      <div className="st-pane-talk">
        <Text variant="caption" tone="secondary">Talking about <strong className="st-pane-about">{about.label}</strong></Text>
        {d.supported && (
          <button className={`st-bigmic${d.listening ? ' is-live' : ''}`} aria-pressed={d.listening} onClick={d.listening ? d.stop : d.start}>
            <span className="st-bigmic-ring"><Icon name={d.listening ? 'stop' : 'mic'} size="lg" /></span>
            <span>{d.listening ? 'Listening. Press to stop' : 'Press and talk'}</span>
          </button>
        )}
        <p className="st-pane-live" aria-live="polite">{d.listening ? d.interim : d.error ?? ''}</p>
        <Textarea label="Your words" hideLabel rows={4} value={text} placeholder={(d.supported ? 'Or type here.' : 'Type here (or macOS dictation: Fn twice).') + (touch ? '' : ' ⌘↵ saves as a comment.')}
          onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) send('comment'); }} />
        <div className="st-row st-wrap">
          {about.runStep && <Button variant={text.trim() ? 'primary' : 'secondary'} size="sm" icon="zap" disabled={!text.trim() || live.some((r) => r.step === about.runStep)} loading={busy === 'run'} onClick={() => send('run')}>Run with this</Button>}
          <Button size="sm" icon="message-circle" disabled={!text.trim()} loading={busy === 'comment'} onClick={() => send('comment')}>Save as comment</Button>
        </div>
        <Text variant="caption" tone="secondary">{about.runStep ? 'Run with this: Claude redoes the step now, reading your words and the open comments.' : 'Comments are read by the next run of the step.'}</Text>
      </div>

      <div className="st-pane-runs">
        <Text as="h3" variant="label">Activity</Text>
        {ctx.video.runs.length ? <RunsBar ctx={ctx} /> : <Text variant="body-s" tone="secondary">No runs yet. Runs started here, from a step or by a tool show up with their log.</Text>}
      </div>
    </section>
  );
}
