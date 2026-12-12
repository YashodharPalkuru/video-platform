/**
 * Stages: the four checkpoints a video moves through (Plan, Write, Picture, Produce), the step bar inside a stage,
 * the language lanes of Produce, and the Autopilot bar. Steps are still the unit of work; stages are how they read.
 */
import {useState} from 'react';
import {Button, Icon, Text, useToast} from '../ui';
import type {AutopilotState, StageId, StepState, VideoState} from '../../../src/studio/api-types';
import {STAGES} from '../../../src/studio/steps';
import type {VideoCtx} from './VideoPage';
import {StatusIcon} from '../status';
import {ago, langName} from '../format';
import {api} from '../api';

export {STAGES};
type Look = 'approved' | 'review' | 'changes' | 'running' | 'todo' | 'skip';
const isLive = (video: VideoState, id: string) => video.runs.some((r) => (r.step === id || r.step === `review:${id}`) && (r.status === 'running' || r.status === 'queued'));
/** One status for a step as the owner sees it: running beats everything; out of date reads as "needs a look". */
export const stepLook = (video: VideoState, s: StepState): Look =>
  isLive(video, s.id) ? 'running' : s.status === 'skip' ? 'skip' : s.status === 'approved' ? (s.outdatedBy ? 'review' : 'approved')
    : s.status === 'review' || s.status === 'stale' ? 'review' : s.status === 'changes' ? 'changes' : 'todo';

export const stageSteps = (video: VideoState, stage: StageId) => video.steps.filter((s) => s.stage === stage);
export const stageLook = (video: VideoState, stage: StageId): Look => {
  const looks = stageSteps(video, stage).map((s) => stepLook(video, s)).filter((l) => l !== 'skip');
  if (!looks.length) return 'skip';
  if (looks.includes('running')) return 'running';
  if (looks.includes('review')) return 'review';
  if (looks.includes('changes')) return 'changes';
  if (looks.every((l) => l === 'approved')) return 'approved';
  return 'todo';
};
const LOOK_WORD: Record<Look, string> = {approved: 'Done', review: 'Needs you', changes: 'Changes asked', running: 'Running', todo: 'Not started', skip: 'Not needed'};

/** Left column of a video page: the four stages, where the video is, and what needs the owner. */
export function StageNav({ctx, current}: {ctx: VideoCtx; current: StageId}) {
  const {video} = ctx;
  return (
    <nav className="st-stages" aria-label="Stages">
      <ol>
        {STAGES.map((st, i) => {
          const steps = stageSteps(video, st.id).filter((s) => s.status !== 'skip');
          const done = steps.filter((s) => stepLook(video, s) === 'approved').length;
          const look = stageLook(video, st.id);
          const first = steps.find((s) => stepLook(video, s) === 'review') ?? steps.find((s) => stepLook(video, s) !== 'approved') ?? steps[0];
          return (
            <li key={st.id}>
              <button className={`st-stage is-${look}${st.id === current ? ' is-current' : ''}`} aria-current={st.id === current ? 'step' : undefined}
                onClick={() => first && ctx.open('steps', first.id)}>
                <span className="st-stage-n" aria-hidden="true">{i + 1}</span>
                <span className="st-stage-body">
                  <span className="st-stage-name">{st.name}</span>
                  <span className="st-stage-meta">{LOOK_WORD[look]} · {done}/{steps.length}</span>
                </span>
                <StatusIcon value={look === 'skip' ? 'skip' : look} />
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** Inside a stage: its steps left to right. "→" waits for the step before; "∥" runs alongside it. */
export function StageBar({ctx, stage, current}: {ctx: VideoCtx; stage: StageId; current: string}) {
  const {video} = ctx;
  const steps = stageSteps(video, stage);
  const info = STAGES.find((s) => s.id === stage)!;
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const runStage = async () => {
    setBusy(true);
    try {
      const r = await api.runStage(ctx.channel, ctx.slug, stage);
      ctx.setVideo(r.video);
      toast(r.started ? `Started ${r.started} step${r.started > 1 ? 's' : ''}` : 'Nothing to start: each step is done, running, or waits for an approval', {variant: r.started ? 'success' : 'neutral'});
    } catch (e) { toast((e as Error).message, {variant: 'error'}); } finally { setBusy(false); }
  };
  return (
    <section className="st-stagebar" aria-label={`${info.name} stage`}>
      <div className="st-stagebar-head">
        <div>
          <Text as="h2" variant="title">{info.name}</Text>
          <Text variant="body-s" tone="secondary">Checkpoint: {info.checkpoint}</Text>
        </div>
        <Button icon="play" loading={busy} onClick={runStage}>Run stage</Button>
      </div>
      {stage === 'produce' && video.langs.length > 1 ? <Lanes ctx={ctx} current={current} /> : (
        <ol className="st-flow">
          {steps.map((s, i) => {
            const prev = steps[i - 1];
            const together = prev && !s.needs.includes(prev.id);
            return (
              <li key={s.id} className="st-flow-item">
                {prev && <span className="st-flow-sep" aria-label={together ? 'runs alongside' : 'then'} title={together ? 'Runs alongside' : 'Then'}>{together ? '∥' : '→'}</span>}
                <StepPill ctx={ctx} s={s} current={current} />
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

function StepPill({ctx, s, current, lang, label}: {ctx: VideoCtx; s: StepState; current: string; lang?: string; label?: string}) {
  const look = lang ? laneLook(ctx.video, s, lang) : stepLook(ctx.video, s);
  return (
    <button className={`st-pill is-${look}${s.id === current && (!lang || lang === ctx.lang) ? ' is-current' : ''}`} aria-current={s.id === current ? 'step' : undefined}
      onClick={() => ctx.open('steps', s.id)} title={`${s.name}${lang ? ` (${langName(lang)})` : ''}: ${LOOK_WORD[look]}${s.outdatedBy ? `, made before ${ctx.video.steps.find((x) => x.id === s.outdatedBy)?.name} changed` : ''}`}>
      <StatusIcon value={look === 'skip' ? 'skip' : look} />
      <span>{label ?? s.name}</span>
      {s.openComments > 0 && <span className="st-count" title={`${s.openComments} open comments`}>{s.openComments}</span>}
    </button>
  );
}

const laneLook = (video: VideoState, s: StepState, lang: string): Look => {
  const base = stepLook(video, s);
  if (base === 'running' || base === 'approved' || base === 'skip') return base;
  return s.outputs.some((o) => o.lang === lang) ? 'review' : 'todo';
};

/** Produce with several languages: one row per language (voice → stills ∥ render → check), shared steps above. */
function Lanes({ctx, current}: {ctx: VideoCtx; current: string}) {
  const {video} = ctx;
  const steps = stageSteps(video, 'produce');
  const lanes = steps.filter((s) => s.lane);
  const shared = steps.filter((s) => !s.lane && s.id !== 'localize'); // Translate shows in each language's row
  return (
    <div className="st-lanes">
      <div className="st-lane is-shared">
        <Text variant="label" className="st-lane-lang">All</Text>
        <ol className="st-flow">{shared.map((s) => <li key={s.id} className="st-flow-item"><StepPill ctx={ctx} s={s} current={current} /></li>)}</ol>
      </div>
      {video.langs.map((l) => (
        <div key={l} className="st-lane">
          <Text variant="label" className="st-lane-lang">{langName(l)}{l === video.base ? ' · base' : ''}</Text>
          <ol className="st-flow">
            {l !== video.base && steps.find((s) => s.id === 'localize' && s.status !== 'skip') && (
              <li className="st-flow-item"><StepPill ctx={ctx} s={steps.find((s) => s.id === 'localize')!} current={current} label="Translate" /></li>
            )}
            {lanes.map((s, i) => {
              const together = i > 0 && !s.needs.includes(lanes[i - 1].id);
              return (
                <li key={s.id} className="st-flow-item">
                  {(i > 0 || l !== video.base) && <span className="st-flow-sep" aria-label={together ? 'runs alongside' : 'then'}>{together ? '∥' : '→'}</span>}
                  <StepPill ctx={ctx} s={s} current={current} lang={l} />
                </li>
              );
            })}
          </ol>
        </div>
      ))}
    </div>
  );
}

const PILOT_WORD: Record<AutopilotState['status'], string> = {running: 'Autopilot running', paused: 'Autopilot paused', blocked: 'Autopilot stopped: needs you', done: 'Autopilot finished', stopped: 'Autopilot off'};

/**
 * Autopilot: one bar above the stages. Off: what it would do and a Start button. On: what it is doing now, the
 * step count, Pause / Stop, and the "Decided for you" list with the reason for every approval (each can be undone).
 */
export function AutopilotBar({ctx}: {ctx: VideoCtx}) {
  const {video} = ctx;
  const p = video.autopilot;
  const toast = useToast();
  const cmd = async (c: 'start' | 'pause' | 'resume' | 'stop') => {
    try { const r = await api.autopilot(ctx.channel, ctx.slug, c); ctx.setVideo(r.video); } catch (e) { toast((e as Error).message, {variant: 'error'}); }
  };
  const scope = video.steps.filter((s) => !['check', 'publish'].includes(s.id) && s.status !== 'skip');
  const done = scope.filter((s) => s.status === 'approved').length + (p?.status === 'done' ? 1 : 0);
  if (!p || p.status === 'stopped') return (
    <div className="st-pilot is-off">
      <Icon name="rocket" />
      <div className="st-pilot-text">
        <Text variant="body-s"><strong>Autopilot</strong> runs every free step to the draft render, checks each against its gate, fixes what fails, and stops for you at the draft.</Text>
        <Text variant="caption" tone="secondary">Never paid voice, a final render or an upload. You can undo anything it approves.</Text>
      </div>
      <Button variant="primary" icon="rocket" onClick={() => cmd('start')}>{p ? 'Start again' : 'Start Autopilot'}</Button>
    </div>
  );
  return (
    <section className={`st-pilot is-${p.status}`} aria-label="Autopilot" aria-live="polite">
      <div className="st-pilot-row">
        <Icon name={p.status === 'running' ? 'refresh-cw' : p.status === 'done' ? 'circle-check' : p.status === 'blocked' ? 'triangle-alert' : 'rocket'} />
        <div className="st-pilot-text">
          <Text variant="body-s"><strong>{PILOT_WORD[p.status]}</strong> · step {Math.min(done + (p.status === 'running' ? 1 : 0), scope.length)} of {scope.length}</Text>
          <Text variant="caption" tone="secondary">{p.message}</Text>
        </div>
        <div className="st-row">
          {p.status === 'running' && <Button size="sm" onClick={() => cmd('pause')}>Pause</Button>}
          {(p.status === 'paused' || p.status === 'blocked') && <Button size="sm" variant="primary" icon="play" onClick={() => cmd('resume')}>{p.status === 'blocked' ? 'Try again' : 'Continue'}</Button>}
          {p.status === 'done' && <Button size="sm" variant="primary" icon="play" onClick={() => ctx.open('watch')}>Watch the draft</Button>}
          {(p.status === 'running' || p.status === 'paused' || p.status === 'blocked') && <Button size="sm" variant="ghost" icon="stop" onClick={() => cmd('stop')}>Stop</Button>}
        </div>
      </div>
      <div className="st-pilot-meter" role="progressbar" aria-label="Autopilot progress" aria-valuemin={0} aria-valuemax={scope.length} aria-valuenow={done}><span style={{width: `${(done / Math.max(1, scope.length)) * 100}%`}} /></div>
    </section>
  );
}

/** Autopilot's decisions, newest first, each with its reason; an approval it made can be undone (that pauses it). */
export function DecisionsList({ctx}: {ctx: VideoCtx}) {
  const {video} = ctx;
  const p = video.autopilot;
  const toast = useToast();
  if (!p) return null;
  const name = (id: string) => video.steps.find((s) => s.id === id)?.name ?? id;
  const undo = async (step: string) => {
    try {
      if (p.status === 'running') await api.autopilot(ctx.channel, ctx.slug, 'pause');
      const r = await api.decide(ctx.channel, ctx.slug, 'step', step, null);
      ctx.setVideo(r.video);
      toast('Approval taken back. Autopilot is paused so it does not approve it again: Continue when ready.', {variant: 'neutral'});
    } catch (e) { toast((e as Error).message, {variant: 'error'}); }
  };
  const visible = [...p.decisions].reverse();
  return (
    <ul className="st-decisions">
      {visible.slice(0, 40).map((d, i) => (
        <li key={`${d.at}-${i}`} className={`is-${d.verdict.replace(' ', '-')}`}>
          <StatusIcon value={d.verdict === 'approved' ? 'approved' : d.verdict === 'stopped' ? 'review' : d.verdict === 'sent back' ? 'changes' : 'stale'} />
          <div className="st-pilot-what">
            <Text variant="body-s"><button className="st-link" onClick={() => ctx.open('steps', d.step)}>{name(d.step)}</button> {d.verdict}</Text>
            <Text variant="caption" tone="secondary">{d.reason} · {ago(d.at)}</Text>
          </div>
          {d.verdict === 'approved' && visible.findIndex((x) => x.step === d.step) === i && video.steps.find((s) => s.id === d.step)?.decision?.by === 'autopilot' &&
            <Button size="sm" variant="ghost" icon="undo" onClick={() => undo(d.step)}>Undo</Button>}
        </li>
      ))}
    </ul>
  );
}

/**
 * While Autopilot runs, the Steps tab shows only its work: every stage with its steps ticking through, and what is
 * running now with its live log. The manual controls (Run, Approve, Run stage) come back when it pauses or finishes.
 */
export function AutopilotView({ctx, onPick}: {ctx: VideoCtx; onPick: (id: string) => void}) {
  const {video} = ctx;
  const live = video.runs.filter((r) => r.status === 'running' || r.status === 'queued');
  return (
    <section className="st-autoview" aria-label="Autopilot at work">
      <ol className="st-autostages">
        {STAGES.map((st, i) => {
          const look = stageLook(video, st.id);
          return (
            <li key={st.id} className={`st-autostage is-${look}`}>
              <div className="st-row"><span className="st-stage-n" aria-hidden="true">{i + 1}</span><Text variant="title">{st.name}</Text><Text variant="caption" tone="secondary">{LOOK_WORD[look]}</Text></div>
              <ol className="st-flow">
                {stageSteps(video, st.id).filter((s) => s.status !== 'skip').map((s) => {
                  const l = stepLook(video, s);
                  return <li key={s.id} className="st-flow-item"><button className={`st-pill is-${l}`} onClick={() => onPick(s.id)} title={`${s.name}: ${LOOK_WORD[l]}`}><StatusIcon value={l} /><span>{s.name}</span></button></li>;
                })}
              </ol>
            </li>
          );
        })}
      </ol>
      <div className="st-autonow">
        <Text as="h3" variant="title">Now</Text>
        {live.length ? live.map((r) => (
          <div key={r.id} className="st-run st-run-running">
            <div className="st-row"><Icon name={r.runner === 'claude' ? 'zap' : 'play'} size="sm" /><Text variant="body-s"><strong>{r.label}</strong> · {r.status === 'queued' ? 'waiting for a free slot' : r.startedAt ? `started ${ago(r.startedAt)}` : 'starting'}</Text></div>
            <pre className="st-log" tabIndex={0} aria-label={`${r.label} log`} aria-live="polite">{r.log.slice(-30).join('\n') || 'Starting…'}</pre>
          </div>
        )) : <Text variant="body-s" tone="secondary">{video.autopilot?.message ?? 'Working'}</Text>}
      </div>
    </section>
  );
}
