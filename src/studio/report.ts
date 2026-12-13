/**
 * Platform-issue report: when something fails because of the platform (a vp command, the studio, Autopilot's rules, a
 * gate that misjudges) rather than the video's content, the studio does not try to fix itself. It bundles what a
 * developer needs (the step, the error, the log tail, Autopilot's last calls, every repo's commit, versions) into one
 * markdown text with a "Copy for Claude" button; the owner pastes it into Claude Code in the platform repo.
 * Pure (tested in test/studio-report.test.ts); cli/studio.ts gathers the facts.
 */
import type {AutopilotState, LeadState, RunState, VideoState} from './api-types';
import {withoutPrompt} from './log';

export type RepoFacts = {name: string; path: string; branch?: string; commit?: string; dirty?: number; version?: string};
export type ReportInput = {
  video: Pick<VideoState, 'slug' | 'title' | 'steps'> & {channel: string};
  /** Step the problem is in, if known. */
  step?: string;
  /** The failed run, if any (else the newest failed run of the step, else of the video). */
  run?: RunState;
  runs: RunState[];
  pilot?: AutopilotState | null;
  lead?: LeadState | null;
  /** What the chat (or the owner) thinks is wrong, in a sentence or two. */
  summary?: string;
  repos: RepoFacts[];
  env: {node: string; os: string; claude?: string; studio?: string};
  /** Where the full logs are on this computer. */
  files: string[];
  now?: string;
};

const LOG_LINES = 40;
const fence = (s: string) => `\`\`\`\n${s.replace(/```/g, "'''")}\n\`\`\``;

/** Which run the report is about: the one asked for, else the newest failed one (of the step if given). */
export const reportRun = (i: Pick<ReportInput, 'run' | 'runs' | 'step'>) =>
  i.run ?? i.runs.find((r) => r.status === 'failed' && (!i.step || r.step === i.step || r.step.endsWith(`:${i.step}`))) ?? (i.step ? undefined : i.runs.find((r) => r.status === 'failed'));

export const issueReport = (i: ReportInput): {title: string; text: string} => {
  const run = reportRun(i);
  const stepId = i.step ?? run?.step.replace(/^(review|lead):/, '') ?? (i.pilot?.status === 'blocked' ? i.pilot.decisions.filter((d) => d.verdict === 'stopped').at(-1)?.step : undefined);
  const step = i.video.steps.find((s) => s.id === stepId);
  const error = run ? run.log.filter((l) => !/^[✓■]/.test(l)).at(-1) ?? `exit ${run.code ?? '?'}` : i.pilot?.status === 'blocked' ? i.pilot.message : '';
  const title = `vp studio: ${step ? `${step.name} step` : 'studio'} ${run ? 'failed' : 'problem'} on "${i.video.slug}"${error ? `: ${error.slice(0, 90)}` : ''}`;
  const L: string[] = [];
  L.push(`# Platform issue: ${title}`, '');
  L.push('This came from the video studio (video-platform). It looks like a platform problem, not the video\'s content. Find the root cause in the platform code and fix it there; do not change the video files to work around it. Tell me how to verify the fix.', '');
  if (i.summary) L.push('## What looks wrong', i.summary.trim(), '');
  L.push('## Where');
  L.push(`- Video: ${i.video.title} (\`${i.video.channel}/${i.video.slug}\`)`);
  if (step) L.push(`- Step: ${step.name} (\`${step.id}\`, ${step.runner}), status ${step.status}${step.outdatedBy ? `, out of date (${step.outdatedBy})` : ''}`);
  if (run) {
    const took = run.startedAt && run.endedAt ? `, ran ${Math.round((Date.parse(run.endedAt) - Date.parse(run.startedAt)) / 1000)} s` : '';
    L.push(`- Run: ${run.label} (\`${run.id}\`), ${run.status}${run.code !== undefined && run.code !== null ? `, exit ${run.code}` : ''}${took}`);
    L.push(`- Command: \`${run.command}\``);
  }
  if (i.pilot) L.push(`- Autopilot: ${i.pilot.status}${i.pilot.message ? `: ${i.pilot.message}` : ''}`);
  if (i.lead) L.push(`- Video lead: session \`${i.lead.session}\`${i.lead.contextTokens ? `, context ${Math.round(i.lead.contextTokens / 1000)}k tokens` : ''}${i.lead.rollovers ? `, ${i.lead.rollovers} handovers` : ''}`);
  L.push('');
  if (run?.log.length) {
    L.push(`## Log (last ${Math.min(LOG_LINES, run.log.length)} lines)`);
    L.push(fence(withoutPrompt(run.log).slice(-LOG_LINES).join('\n')), '');
  }
  const calls = i.pilot?.decisions.slice(-10) ?? [];
  if (calls.length) {
    L.push('## Autopilot, last calls (UTC)');
    for (const d of calls) L.push(`- ${d.at.slice(11, 19)} ${d.step || '-'} ${d.verdict}: ${d.reason.replace(/\s+/g, ' ').slice(0, 300)}`);
    L.push('');
  }
  const other = i.runs.filter((r) => r !== run).slice(0, 6);
  if (other.length) {
    L.push('## Other recent runs');
    for (const r of other) L.push(`- ${r.label} [${r.step}]: ${r.status}${r.code ? ` (exit ${r.code})` : ''}, ${r.queuedAt.slice(11, 19)}`);
    L.push('');
  }
  L.push('## Versions');
  for (const r of i.repos) L.push(`- ${r.name}${r.version ? ` ${r.version}` : ''}: ${r.branch ?? '?'} @ ${r.commit ?? '?'}${r.dirty ? ` (+${r.dirty} uncommitted files)` : ''} · \`${r.path}\``);
  L.push(`- Node ${i.env.node} · ${i.env.os}${i.env.claude ? ` · Claude Code ${i.env.claude}` : ''}${i.env.studio ? ` · studio ${i.env.studio}` : ''}`);
  if (i.files.length) { L.push('', '## Full logs on this computer'); for (const f of i.files) L.push(`- \`${f}\``); }
  L.push('', `_Made ${(i.now ?? new Date().toISOString()).slice(0, 16).replace('T', ' ')} UTC by vp studio._`);
  return {title, text: L.join('\n')};
};
