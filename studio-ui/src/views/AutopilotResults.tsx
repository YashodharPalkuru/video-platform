/**
 * Autopilot mode of the Steps tab. Autopilot and running steps by hand are two workflows: while Autopilot owns a video
 * (running, paused, stopped on a step, or done at the draft) this view shows its RESULTS: per stage, what each step
 * made, why it was approved and how many tries it took, with Undo. When it stops, one card asks for the owner's call
 * on that step. "Take over manually" stops Autopilot and opens the manual workspace; "Hand back to Autopilot" (in the
 * Autopilot bar) continues from the first step that is not done.
 */
import {useState} from 'react';
import {Button, Icon, Text, useToast} from '../ui';
import type {VideoState} from '../../../src/studio/api-types';
import {withoutPrompt} from '../../../src/studio/log';
import type {VideoCtx} from './VideoPage';
import {StatusIcon} from '../status';
import {ago} from '../format';
import {api} from '../api';
import {Decide} from '../parts/Decide';
import {LOOK_WORD, STAGES, VERDICT, stageLook, stageSteps, stepLook, type Decision} from './Stages';
import {StepDetail} from './StepsView';

/** Autopilot owns the video unless it was never started or the owner took over (stopped). */
export const pilotOwns = (video: VideoState) => !!video.autopilot && video.autopilot.status !== 'stopped';

/** The step Autopilot stopped on, when it is waiting for the owner's call. */
export const stoppedStepOf = (video: VideoState) => {
  const p = video.autopilot;
  if (p?.status !== 'blocked') return undefined;
  const id = [...p.decisions].reverse().find((d) => d.verdict === 'stopped' && video.steps.some((s) => s.id === d.step))?.step;
  return video.steps.find((s) => s.id === id);
};

/** Take over manually: Autopilot stops (runs it started are stopped, its log is kept) and the manual workspace opens. */
export const useTakeOver = (ctx: VideoCtx) => {
  const toast = useToast();
  return async (step?: string) => {
    try {
      const r = await api.autopilot(ctx.channel, ctx.slug, 'stop');
      ctx.setVideo(r.video);
      if (step) ctx.open('steps', step);
      toast('You are driving now. "Hand back to Autopilot" continues from the first step that is not done.', {variant: 'neutral'});
    } catch (e) { toast((e as Error).message, {variant: 'error'}); }
  };
};

export function AutopilotResults({ctx, item}: {ctx: VideoCtx; item?: string}) {
  const {video} = ctx;
  const p = video.autopilot!;
  const stopped = stoppedStepOf(video);
  const takeOver = useTakeOver(ctx);
  const open = item ? video.steps.find((s) => s.id === item) : undefined;
  const live = video.runs.filter((r) => r.status === 'running' || r.status === 'queued');
  return (
    <section className="st-results" aria-label="Autopilot results">
      {stopped && <StopCard ctx={ctx} stepId={stopped.id} reason={p.message} onTakeOver={() => takeOver(stopped.id)} />}
      {p.status === 'done' && (
        <div className="st-result-card is-done">
          <Icon name="circle-check" />
          <div className="st-grow st-stack">
            <Text variant="body-s"><strong>Draft ready.</strong> Watch it, then check the results below.</Text>
            <Text variant="caption" tone="secondary">Final voice, final render, Check and Publish are yours: take over to finish them.</Text>
          </div>
          <div className="st-row st-wrap">
            <Button variant="primary" icon="play" onClick={() => ctx.open('watch')}>Watch the draft</Button>
            <Button icon="pencil" onClick={() => takeOver()}>Finish manually</Button>
          </div>
        </div>
      )}
      {live.length > 0 && (
        <div className="st-result-now" aria-live="polite">
          {live.map((r) => (
            <details key={r.id} className="st-result-live">
              <summary><Icon name="refresh-cw" size="sm" /><Text variant="body-s"><strong>{r.label}</strong> · {r.status === 'queued' ? 'waiting for a free slot' : r.startedAt ? `started ${ago(r.startedAt)}` : 'starting'}</Text></summary>
              <pre className="st-log" tabIndex={0} aria-label={`${r.label} log`}>{withoutPrompt(r.log).slice(-30).join('\n') || 'Starting…'}</pre>
            </details>
          ))}
        </div>
      )}
      <ol className="st-result-stages">
        {STAGES.map((st, i) => {
          const steps = stageSteps(video, st.id).filter((s) => s.status !== 'skip');
          if (!steps.length) return null;
          const look = stageLook(video, st.id);
          return (
            <li key={st.id} className={`st-result-stage is-${look}`}>
              <div className="st-row"><span className="st-stage-n" aria-hidden="true">{i + 1}</span><Text as="h3" variant="title">{st.name}</Text><Text variant="caption" tone="secondary">{LOOK_WORD[look]}</Text></div>
              <ul className="st-result-steps">
                {steps.map((s) => <ResultRow key={s.id} ctx={ctx} stepId={s.id} selected={open?.id === s.id} />)}
              </ul>
              {/* What the picked step made, read-only, right under its stage. */}
              {open && open.id !== stopped?.id && open.stage === st.id && <div className="st-result-detail"><StepDetail ctx={ctx} step={open} readOnly /></div>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** One step's result: status, the latest outcome with its reason, tries, who approved it, Undo for Autopilot's approvals. */
function ResultRow({ctx, stepId, selected}: {ctx: VideoCtx; stepId: string; selected: boolean}) {
  const {video} = ctx;
  const p = video.autopilot!;
  const toast = useToast();
  const s = video.steps.find((x) => x.id === stepId)!;
  const look = stepLook(video, s);
  const mine = p.decisions.filter((d) => d.step === s.id);
  const ran = mine.filter((d) => d.verdict === 'started').length;
  const checked = mine.filter((d) => d.verdict === 'checking').length;
  const outcome: Decision | undefined = [...mine].reverse().find((d) => d.verdict !== 'started' && d.verdict !== 'checking');
  const by = s.decision?.by;
  const undo = async () => {
    try {
      if (p.status === 'running') await api.autopilot(ctx.channel, ctx.slug, 'pause');
      const r = await api.decide(ctx.channel, ctx.slug, 'step', s.id, null);
      ctx.setVideo(r.video);
      toast('Approval taken back. Autopilot is paused so it does not approve it again: Continue when ready.', {variant: 'neutral'});
    } catch (e) { toast((e as Error).message, {variant: 'error'}); }
  };
  const tries = look === 'approved' ? (ran > 1 ? `${ran} tries` : ran === 1 ? 'first try' : '') : ran ? `${ran} ${ran === 1 ? 'try' : 'tries'} so far` : '';
  return (
    <li className={`st-result-row is-${look}${selected ? ' is-selected' : ''}`}>
      <StatusIcon value={look} />
      <div className="st-result-body">
        <div className="st-row st-wrap">
          <button className="st-link st-result-name" aria-expanded={selected} onClick={() => ctx.open('steps', selected ? undefined : s.id)}>{s.name}</button>
          <Text variant="caption" tone="secondary">
            {look === 'approved' ? `approved by ${by === 'autopilot' ? 'Autopilot' : 'you'}` : outcome ? (VERDICT[outcome.verdict]?.word ?? outcome.verdict) : LOOK_WORD[look].toLowerCase()}
            {tries ? ` · ${tries}` : ''}
          </Text>
        </div>
        {outcome?.reason && <Text variant="caption" tone="secondary" className="st-result-reason">{outcome.reason}</Text>}
      </div>
      {look === 'approved' && by === 'autopilot' && <Button size="sm" variant="secondary" onClick={undo} title="Take back Autopilot's approval and make this step again">Reopen</Button>}
    </li>
  );
}

/** Autopilot stopped on a step: the reason, the step's output, and the owner's call. A decision continues Autopilot. */
function StopCard({ctx, stepId, reason, onTakeOver}: {ctx: VideoCtx; stepId: string; reason: string; onTakeOver: () => void}) {
  const {video} = ctx;
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const s = video.steps.find((x) => x.id === stepId)!;
  const inScope = video.steps.filter((x) => !['check', 'publish'].includes(x.id) && x.status !== 'skip');
  const scope = inScope.length, done = inScope.filter((x) => x.status === 'approved').length;
  const carryOn = async (status: 'approved' | 'changes' | null) => {
    if (!status) return;
    setBusy(true);
    try {
      const r = await api.autopilot(ctx.channel, ctx.slug, 'resume');
      ctx.setVideo(r.video);
      toast(status === 'approved' ? `${s.name} approved. Autopilot carries on.` : `Autopilot is making ${s.name} again with your note.`, {variant: 'success'});
    } catch (e) { toast((e as Error).message, {variant: 'error'}); } finally { setBusy(false); }
  };
  return (
    <div className="st-stopcard" role="region" aria-label={`Autopilot needs your call on ${s.name}`}>
      <div className="st-stopcard-head">
        <Icon name="triangle-alert" />
        <div className="st-grow">
          <Text variant="caption" className="st-stopcard-kicker"><strong>Autopilot stopped</strong> · {done} of {scope} steps to the draft</Text>
          <Text as="h2" variant="title">Your call: {s.name}</Text>
          <Text variant="caption" tone="secondary">{reason}</Text>
        </div>
      </div>
      <Decide ctx={ctx} kind="step" id={s.id} state={s.status} approveLabel="Approve anyway" changesFirst onDecided={carryOn}
        extra={<Button variant="ghost" disabled={busy} onClick={onTakeOver}>Take over manually</Button>} />
      <Text variant="caption" tone="secondary">Either way Autopilot carries on by itself. Start over is in the ⋯ menu.</Text>
      <StepDetail ctx={ctx} step={s} readOnly />
    </div>
  );
}
