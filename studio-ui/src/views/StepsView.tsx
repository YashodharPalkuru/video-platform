/** The workflow, one step at a time: what it made, what to check, approve or ask for changes, run it again. */
import {useEffect, useState} from 'react';
import {Alert, Badge, Button, Checkbox, Icon, Tabs, Text, Textarea, useToast} from '../ui';
import type {GateCheck, OutputFile, StepState, VideoState} from '../../../src/studio/api-types';
import {StaleDraftNote, staleBlock} from './WatchView';
import type {VideoCtx} from './VideoPage';
import {Status, StatusIcon, statusLabel} from '../status';
import {FileView} from '../parts/FileView';
import {Decide} from '../parts/Decide';
import {ImageViewer} from '../parts/ImageViewer';
import {StandardNote, standardBlock} from '../parts/StandardNote';
import {CommentBox, CommentList} from '../parts/Comments';
import {ago, bytes, langName, useDraft} from '../format';
import {api} from '../api';
import {appendSpoken, MicButton} from '../parts/Dictation';
import {LangBar, STAGES} from './Stages';
import {ScenesView} from './ScenesView';
import {ClaimsView} from './ClaimsView';
import {ShotsView} from './ShotsView';
import {ExtensionPanel} from './ExtensionPanel';
import {go} from '../route';
import {AutopilotResults, pilotOwns} from './AutopilotResults';

/** The step a page opens on: the one in the URL, else the first that waits for you, else the next to run. */
export const pickStep = (video: VideoState, item?: string) =>
  video.steps.find((s) => s.id === item) ?? video.steps.find((s) => s.status === 'review' || s.status === 'stale' || s.status === 'changes') ?? video.steps.find((s) => s.status === 'todo') ?? video.steps[0];

/**
 * The middle of a video page. Autopilot and running steps by hand are two workflows: while Autopilot owns the video
 * (running, paused, stopped on a step, or done at the draft) this shows its results; otherwise the open step, with
 * the tools that belong to it as tabs (Visuals: Scenes and Icons; Fact check: Claims; Check: QA). A tool placed on a
 * stage (Publish: YouTube, Shorts) opens like a step. item: a step id or a panel key (x-<ext>-<id>); sub: the tab.
 */
export function StepsView({ctx, item, sub, scene}: {ctx: VideoCtx; item?: string; sub?: string; scene?: string}) {
  const {video} = ctx;
  if (pilotOwns(video)) return (
    <div className="st-split is-row">
      <AutopilotResults ctx={ctx} item={item} />
    </div>
  );
  const panel = item?.startsWith('x-') ? video.panels.find((p) => `x-${p.ext}-${p.id}` === item) : undefined;
  if (panel) {
    const stage = STAGES.find((s) => s.id === panel.at);
    return (
      <section className="st-stepwork" aria-labelledby="step-title">
        <div className="st-step-crumb"><Text variant="body-s" tone="secondary">{stage?.name ?? 'Tools'} ›</Text><Text as="h2" id="step-title" variant="headline-m">{panel.title}</Text></div>
        <ExtensionPanel channel={ctx.channel} slug={ctx.slug} panel={panel} refreshKey={video.runs.length} onRun={ctx.refresh} />
      </section>
    );
  }
  const current = pickStep(video, item);
  const stage = STAGES.find((s) => s.id === current.stage)!;
  const unreviewed = video.hasStoryboard ? video.scenes.filter((s) => s.status === 'none' || s.status === 'stale').length : 0;
  const tabs = [
    {id: 'output', label: 'Output'},
    ...(current.id === 'visuals' && video.hasStoryboard ? [{id: 'scenes', label: `Scenes · ${video.scenes.length}${unreviewed ? ` (${unreviewed} to review)` : ''}`}] : []),
    ...(current.id === 'media' && video.shots?.length ? [{id: 'shots', label: `Shots · ${video.shots.length}`}] : []),
    ...(current.id === 'claims' && video.claims?.length ? [{id: 'claims', label: `Claims · ${video.claims.length}`}] : []),
    ...video.panels.filter((p) => p.at === current.id).map((p) => ({id: `x-${p.ext}-${p.id}`, label: p.title})),
  ];
  const tab = tabs.some((t) => t.id === sub) ? sub! : scene && tabs.some((t) => t.id === 'scenes') ? 'scenes' : 'output';
  const content = tab === 'scenes' ? <ScenesView ctx={ctx} item={scene} />
    : tab === 'claims' ? <ClaimsView ctx={ctx} />
    : tab === 'shots' ? <ShotsView ctx={ctx} />
    : tab.startsWith('x-') ? <ExtensionPanel channel={ctx.channel} slug={ctx.slug} panel={video.panels.find((p) => `x-${p.ext}-${p.id}` === tab)!} refreshKey={video.runs.length} onRun={ctx.refresh} />
    : <StepDetail ctx={ctx} step={current} noHead={tabs.length > 1} />;
  return (
    <div className="st-split is-row">
      {tabs.length > 1 ? (
        <section className="st-stepwork" aria-labelledby="step-title">
          <div className="st-step-crumb">
            <Text variant="body-s" tone="secondary">{stage.name} ›</Text>
            <Text as="h2" id="step-title" variant="headline-m">{current.name}</Text>
            <Status value={video.runs.some((r) => r.step === current.id && (r.status === 'running' || r.status === 'queued')) ? 'running' : current.status} />
          </div>
          {current.stage === 'produce' && video.langs.length > 1 && <LangBar ctx={ctx} step={current} />}
          <Tabs label={`${current.name} outputs`} value={tab} onChange={(id) => go({channel: ctx.channel, slug: ctx.slug, tab: 'steps', item: current.id, sub: id === 'output' ? undefined : id})}
            tabs={tabs.map((t) => ({...t, content: t.id === tab ? content : null}))} />
        </section>
      ) : <StepDetail ctx={ctx} step={current} crumb={stage.name} />}
    </div>
  );
}

/** noHead: the step's name and status are already above (the tabs' header). crumb: the stage name before the step name. */
export function StepDetail({ctx, step, readOnly, noHead, crumb}: {ctx: VideoCtx; step: StepState; readOnly?: boolean; noHead?: boolean; crumb?: string}) {
  const {video} = ctx;
  // After an approval, move on to the next step that is waiting for review (the rhythm: read, approve, next).
  const [was, setWas] = useState({id: step.id, status: step.status});
  useEffect(() => {
    if (was.id === step.id && step.status === 'approved' && was.status !== 'approved') {
      const i = video.steps.findIndex((s) => s.id === step.id);
      const next = video.steps.slice(i + 1).find((s) => s.status === 'review' || s.status === 'stale');
      if (next) ctx.open('steps', next.id);
    }
    setWas({id: step.id, status: step.status});
  }, [step.id, step.status]); // eslint-disable-line react-hooks/exhaustive-deps
  const toast = useToast();
  const comments = video.comments.filter((c) => c.step === step.id && !c.scene);
  const run = video.runs.find((r) => r.step === step.id && (r.status === 'running' || r.status === 'queued'));
  const groups = groupOutputs(step.outputs, ctx.lang);
  const [instruction, setInstruction] = useDraft(`run:${ctx.channel}/${ctx.slug}/${step.id}`);
  const [runOpen, setRunOpen] = useState(false);
  const [fresh, setFresh] = useState(false);
  const [allLangs, setAllLangs] = useState(false);
  const [final, setFinal] = useState(false);
  const start = async () => {
    try {
      await api.run(ctx.channel, ctx.slug, {step: step.id, langs: step.runner === 'vp' && video.langs.length > 1 && !allLangs ? [ctx.lang] : undefined,
        extra: {instruction: instruction.trim() || undefined, fresh, final}});
      setInstruction(''); setRunOpen(false);
      await ctx.refresh();
    } catch (e) { toast((e as Error).message, {variant: 'error'}); }
  };
  // Visuals: the scenes are the work. While some are not reviewed, the main button opens the next one; Approve all is secondary.
  const toReview = step.id === 'visuals' && video.hasStoryboard ? video.scenes.filter((s) => s.status === 'none' || s.status === 'stale') : [];
  const hasClaudeSession = video.runs.some((r) => r.step === step.id && r.runner === 'claude' && r.session && r.status === 'done');
  return (
    <section className="st-detail" aria-labelledby="step-title">
      <header className="st-detail-head">
        <div>
          <div className="st-row">
            {crumb && <Text variant="body-s" tone="secondary">{crumb} ›</Text>}
            {noHead ? null : <Text as="h2" id="step-title" variant="headline-m">{step.name}</Text>}
            {!noHead && <Status value={run ? (run.status === 'queued' ? 'queued' : 'running') : step.status} />}
          </div>
          {!noHead && step.stage === 'produce' && video.langs.length > 1 && <LangBar ctx={ctx} step={step} />}
          <Text variant="body-s" tone="secondary">
            {step.runner === 'claude' ? <>Claude with skill <code>{step.skill}</code></> : <>Runs <code>vp {step.vp?.join(' ').replace('{slug}', ctx.slug)}</code></>}
            {step.updated ? ` · changed ${ago(step.updated)}` : ''}
          </Text>
        </div>
      </header>

      <div className="st-gate"><Icon name="eye" size="sm" /><Text variant="body-s"><strong>Before you approve, check:</strong> {step.gate}</Text></div>


      {step.status === 'stale' && step.decision && (
        <Alert variant="neutral" title="Changed since your approval">You approved this {ago(step.decision.at)}. The files changed after that: look again.</Alert>
      )}
      {step.status === 'changes' && step.decision?.note && (
        <Alert variant="neutral" title={`You asked for changes ${ago(step.decision.at)}`}>{step.decision.note}</Alert>
      )}
      {(step.id === 'visuals' || step.id === 'voice') && video.gates && <GateNote ctx={ctx} />}

      <StandardNote standard={step.standard} />
      {step.id === 'render' && <StaleDraftNote ctx={ctx} inRender />}
      {step.id === 'render' && (video.drafts?.[ctx.lang]?.length ?? 0) > 0 && (
        <div className="st-row"><Text variant="body-s" tone="secondary">{video.drafts![ctx.lang].length} earlier render{video.drafts![ctx.lang].length > 1 ? 's' : ''} kept</Text>
          <Button size="sm" variant="ghost" icon="play" onClick={() => ctx.open('watch')}>Compare versions</Button></div>
      )}
      {step.outdatedBy && step.id !== 'render' && (
        <Alert variant="neutral" title={`${video.steps.find((s) => s.id === step.outdatedBy)?.name} changed after this was made`}>
          Run it again so it matches.{video.autopilot?.status === 'running' ? ' Autopilot will do that about a minute after the last edit.' : ''}
        </Alert>
      )}
      {(step.checks ?? []).filter((c) => c.summary).map((c, i) => (
        <Alert key={`sum-${c.at}-${i}`} variant="neutral" title="Library used by this video"><pre className="st-summary">{c.summary}</pre></Alert>
      ))}
      {(step.checks ?? []).filter((c) => !c.ok).map((c, i) => <GateCheckNote key={`${c.at}-${c.lang ?? ''}-${i}`} ctx={ctx} check={c} readOnly={readOnly} />)}
      {groups.map((g) => (
        <section key={g.key} className="st-output">
          <div className="st-row">
            <Text as="h3" variant="title">{g.label}</Text>
            {g.lang && <Badge variant="outline">{langName(g.lang)}</Badge>}
            <Text variant="caption" tone="secondary">{g.files.length > 1 ? `${g.files.length} files` : `${g.files[0].path} · ${bytes(g.files[0].size)}`}</Text>
          </div>
          {g.files[0].kind === 'image'
            ? <ImageGrid ctx={ctx} files={g.files} />
            : g.files.map((f) => <div key={f.path} className={`st-output-body st-output-${f.kind}`} tabIndex={f.kind === 'video' || f.kind === 'audio' ? undefined : 0} role={f.kind === 'video' || f.kind === 'audio' ? 'group' : 'region'} aria-label={f.path}><FileView channel={ctx.channel} path={f.path} kind={f.kind === 'claims' || f.kind === 'storyboard' ? 'json' : f.kind} version={f.mtime} /></div>)}
          {g.files[0].kind === 'claims' && <Button size="sm" variant="ghost" icon="arrow-right" onClick={() => ctx.open('claims')}>Open the claims table</Button>}
          {g.files[0].kind === 'storyboard' && <Button size="sm" variant="ghost" icon="arrow-right" onClick={() => ctx.open('scenes')}>Review scene by scene</Button>}
        </section>
      ))}

      {step.missing.length > 0 && step.status !== 'skip' && (
        <details className="st-missing">
          <summary><Text variant="body-s" tone="secondary">{step.outputs.length ? `${step.missing.length} expected file${step.missing.length > 1 ? 's' : ''} not there yet` : 'Not made yet. Expected:'}</Text></summary>
          <ul>{step.missing.map((m) => <li key={m}><code>{m}</code></li>)}</ul>
        </details>
      )}

      {!readOnly && <section className="st-output">
        <Text as="h3" variant="title">Comments for the next run</Text>
        <CommentList channel={ctx.channel} slug={ctx.slug} comments={comments} onChange={ctx.upsertComment} />
        <CommentBox channel={ctx.channel} slug={ctx.slug} target={{step: step.id}} onDone={ctx.upsertComment} />
      </section>}

      {step.status !== 'skip' && !readOnly && (
        <div className="st-decide-bar">
          {runOpen && (
            <div className="st-runpanel" aria-label="Run this step">
              {step.runner === 'claude' && <>
                <Textarea label="Instruction for this run" hint="Optional. Open comments for this step are always included." rows={2} value={instruction} onChange={(e) => setInstruction(e.target.value)} />
                <MicButton what="the instruction" onText={(w) => setInstruction((t) => appendSpoken(t, w))} />
                {hasClaudeSession && <Checkbox label="Start a fresh Claude session" description="By default the run continues the last session for this step, so Claude remembers the previous round." checked={fresh} onCheckedChange={setFresh} />}
              </>}
              {step.runner === 'vp' && video.langs.length > 1 && step.id !== 'claims' && step.id !== 'check' &&
                <Checkbox label={`All languages (${video.langs.join(', ')})`} description={`Off: only ${langName(ctx.lang)}, the language picked above.`} checked={allLangs} onCheckedChange={setAllLangs} />}
              {step.id === 'render' && <Checkbox label="Final render (1080p)" description="Off: a 720p draft, much faster. Final renders must pass the visual standard." checked={final} onCheckedChange={setFinal} />}
              <div className="st-row">
                <Button variant="primary" size="sm" icon={step.runner === 'claude' ? 'zap' : 'play'} onClick={start}>Start run</Button>
                <Button variant="ghost" size="sm" onClick={() => setRunOpen(false)}>Cancel</Button>
              </div>
            </div>
          )}
          {run ? (
            <div className="st-row st-wrap st-decide"><Button icon="refresh-cw" loading disabled>{run.status === 'queued' ? 'Queued' : 'Running'}</Button><Text variant="body-s" tone="secondary">Follow it in the Claude pane.</Text></div>
          ) : step.outputs.length > 0 ? (
            <Decide ctx={ctx} kind="step" id={step.id} state={step.status} blocked={standardBlock(step.standard) ?? checksBlock(step) ?? (step.id === 'render' ? staleBlock(ctx) : undefined) ?? undefined}
              {...(toReview.length && step.status !== 'approved' ? {approveLabel: `Approve all ${video.scenes.length} anyway`,
                lead: <Button variant="primary" icon="eye" onClick={() => go({channel: ctx.channel, slug: ctx.slug, tab: 'steps', item: 'visuals', sub: 'scenes', })}>Review next scene ({toReview.length} left)</Button>} : {})}
              extra={!runOpen && <Button icon={step.runner === 'claude' ? 'zap' : 'play'} variant="ghost" onClick={() => setRunOpen(true)}>{step.runner === 'claude' && comments.some((c) => c.status === 'open') ? 'Revise with comments' : 'Run again'}</Button>} />
          ) : (
            <div className="st-row st-wrap st-decide">
              <Button variant="primary" icon={step.runner === 'claude' ? 'zap' : 'play'} onClick={start}>Run {step.name.toLowerCase()}</Button>
              {!runOpen && <Button variant="ghost" onClick={() => setRunOpen(true)}>Run options</Button>}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/**
 * A visual-standard gate that fails at this step: the failures in plain words, and Fix with Claude, which reruns the
 * step that owns the problem with the failures as its instruction. Estimates warn; measured results block approval.
 */
function GateCheckNote({ctx, check, readOnly}: {ctx: VideoCtx; check: GateCheck; readOnly?: boolean}) {
  const toast = useToast();
  const owner = check.fix ? ctx.video.steps.find((s) => s.id === check.fix!.step) : undefined;
  const fix = async () => {
    try {
      await api.run(ctx.channel, ctx.slug, {step: check.fix!.step, extra: {instruction: check.fix!.instruction}});
      toast(`${owner?.name ?? check.fix!.step} is running again with these failures as its instruction`, {variant: 'success'});
      await ctx.refresh();
    } catch (e) { toast((e as Error).message, {variant: 'error'}); }
  };
  const busy = ctx.video.runs.some((r) => r.step === check.fix?.step && (r.status === 'running' || r.status === 'queued'));
  return (
    <Alert variant={check.estimated ? 'warning' : 'error'} title={`${check.estimated ? 'Likely below' : 'Below'} the visual standard${check.lang ? ` (${langName(check.lang)})` : ''}${check.estimated ? ': estimated before the voice and render' : ''}`}>
      <ul className="st-gatefails">{check.fails.slice(0, 8).map((f) => <li key={f}>{f}</li>)}{check.fails.length > 8 && <li>and {check.fails.length - 8} more</li>}</ul>
      {check.advice && <Text variant="body-s">{check.advice}</Text>}
      {check.fix && !readOnly && <div className="st-row"><Button size="sm" variant="primary" icon="zap" loading={busy} disabled={busy} onClick={fix}>Fix with Claude{owner && owner.id !== check.at ? ` (${owner.name})` : ''}</Button></div>}
    </Alert>
  );
}

function GateNote({ctx}: {ctx: VideoCtx}) {
  const g = ctx.video.gates!;
  return (
    <div className="st-gatebox">
      <Text variant="label">Paid voice gate</Text>
      <ul>
        <li><Icon name={g.script ? 'circle-check' : 'clock'} size="sm" /> Script {g.script ? `approved ${ago(g.script.at)}` : 'not approved (approving Visuals records it)'}</li>
        <li><Icon name={g.draft ? 'circle-check' : 'clock'} size="sm" /> Draft voice {g.draft ? `approved ${ago(g.draft.at)}` : 'not approved (approving Voice records it)'}</li>
        <li><Icon name={g.paid.length ? 'lock' : 'check'} size="sm" /> {g.paid.length ? 'Paid voice blocked until both are approved' : 'Paid voice allowed (still needs --confirm and the caps)'}</li>
      </ul>
    </div>
  );
}

/** Measured early-gate failures block approval (the server refuses too); estimates only warn. */
const checksBlock = (step: StepState) => {
  const hard = (step.checks ?? []).filter((c) => !c.ok && !c.estimated);
  return hard.length ? `Below the visual standard: ${hard.flatMap((c) => c.fails).slice(0, 2).join('; ')}` : null;
};

/** Outputs grouped by label (and language, showing the picked language first). */
const groupOutputs = (outs: OutputFile[], lang: string) => {
  const m = new Map<string, {key: string; label: string; lang?: string; files: OutputFile[]}>();
  for (const o of outs) {
    if (o.lang && o.lang !== lang && outs.some((x) => x.label === o.label && x.lang === lang)) continue;
    const key = `${o.label}|${o.lang ?? ''}`;
    if (!m.has(key)) m.set(key, {key, label: o.label, lang: o.lang, files: []});
    m.get(key)!.files.push(o);
  }
  return [...m.values()];
};

/** A group of images (stills, thumbnails): a grid; a click opens the viewer and ← → walk the whole group. */
function ImageGrid({ctx, files}: {ctx: VideoCtx; files: OutputFile[]}) {
  const [view, setView] = useState<number | null>(null);
  const items = files.map((f) => ({src: api.file(ctx.channel, f.path, f.mtime), title: f.path}));
  return (
    <div className="st-imagegrid">
      {files.map((f, i) => (
        <figure key={f.path}>
          <button className="st-file-image" onClick={() => setView(i)} aria-label={`Open ${f.path.split('/').pop()} in the viewer`}><img src={items[i].src} alt={f.path} loading="lazy" /></button>
          <figcaption>{f.path.split('/').pop()}</figcaption>
        </figure>
      ))}
      {view !== null && <ImageViewer items={items} index={view} onIndex={setView} onClose={() => setView(null)} />}
    </div>
  );
}
