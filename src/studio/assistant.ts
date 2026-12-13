/**
 * The studio's Claude chat: an assistant for one video that sees what the app sees (every step, Autopilot's decisions
 * and reasons, runs with their logs, open comments, failing checks) and can act on it through a short list of
 * actions the server carries out. Pure functions (tested); cli/studio-chat.ts runs Claude and applies the actions.
 *
 * Claude itself is read-only here (it reads files and the context; it never edits). Changes happen only through the
 * actions below, the same way the owner's buttons do them. Paid voice, the final render, upload and Publish are not
 * actions: they stay the owner's.
 */
import type {AutopilotState, LeadState, RunState, VideoState} from './api-types';

export type {ChatAction, ChatActionResult, ChatMessage, ChatState} from './api-types';
import type {ChatAction} from './api-types';
import {withoutPrompt} from './log';

/** Steps the chat may not start: they spend money, leave the machine or are the owner's sign-off. */
export const CHAT_NEVER_RUN = ['publish', 'check'];

/** Times in the owner's local time zone (the studio runs on their computer), the same as the page shows. */
let TZ: string | undefined;
const time = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString('en-GB', {hour12: false, timeZone: TZ}) : '');
const zone = () => TZ ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
/** "Asia/Calcutta, UTC+05:30": the zone and its offset now, so Claude never has to work out the owner's time. */
const zoneLabel = (now: string) => {
  const off = new Intl.DateTimeFormat('en-GB', {timeZone: zone(), timeZoneName: 'longOffset'}).formatToParts(new Date(now)).find((x) => x.type === 'timeZoneName')?.value.replace('GMT', 'UTC') || 'UTC';
  return `${zone()}, ${off === 'UTC' ? 'UTC+00:00' : off}`;
};
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);

/** The app state as a brief Claude reads first. Short enough for every message; points at files for detail. */
export const assistantContext = (v: VideoState, pilot: AutopilotState | null | undefined, runs: RunState[], videosDir: string, now = new Date().toISOString(), timeZone?: string) => {
  TZ = timeZone;
  const L: string[] = [];
  L.push(`# Studio state: video "${v.title}" (${v.slug}), now ${time(now)} (all times are the owner's local time, ${zone()}; say times this way)`);
  L.push(`Folder ${videosDir}/${v.slug}/ · languages ${v.langs.join(', ')} (base ${v.base}) · ${v.progress.done}/${v.progress.total} steps approved`);
  L.push('', '## Steps (in order; needs = made from)');
  for (const s of v.steps) {
    if (s.status === 'skip') { L.push(`- ${s.id} (${s.name}): skipped`); continue; }
    const bits = [`${s.status}`];
    if (s.decision) bits.push(`${s.decision.status} by ${s.decision.by} at ${time(s.decision.at)}${s.decision.note ? ` ("${clip(s.decision.note, 160)}")` : ''}`);
    if (s.outdatedBy) bits.push(`OUT OF DATE: ${s.outdatedBy} changed after it`);
    if (s.missing.length) bits.push(`missing ${s.missing.slice(0, 4).join(', ')}`);
    if (s.outputs.length) bits.push(`${s.outputs.length} files, newest ${time(new Date(Math.max(...s.outputs.map((o) => o.mtime))).toISOString())}`);
    for (const c of s.checks ?? []) if (!c.ok) bits.push(`${c.estimated ? 'likely below' : 'BELOW'} standard${c.lang ? ` (${c.lang})` : ''}: ${c.fails.slice(0, 2).join('; ')}`);
    if (s.standard && !s.standard.ok) bits.push(`render standard fails: ${s.standard.results.filter((r) => !r.ok).map((r) => `${r.lang} ${r.fails.join('; ')}`).join(' · ')}`);
    if (s.openComments) bits.push(`${s.openComments} open comments`);
    L.push(`- ${s.id} (${s.name}, ${s.runner}, needs ${s.needs.join('+') || '-'}): ${bits.join(' · ')}`);
  }
  if (pilot) {
    L.push('', `## Autopilot: ${pilot.status}${pilot.message ? ` (${pilot.message})` : ''}, started ${time(pilot.startedAt)}`);
    const tries = Object.entries(pilot.tries).filter(([, n]) => n > 0).map(([k, n]) => `${k} ${n}`).join(', ');
    if (tries) L.push(`Runs started per step: ${tries}. Fixes sent back: ${Object.entries(pilot.fixes).map(([k, n]) => `${k} ${n}`).join(', ') || 'none'}.`);
    L.push('Decisions, oldest first:');
    for (const d of pilot.decisions.slice(-30)) L.push(`- ${time(d.at)} ${d.step} ${d.verdict}: ${clip(d.reason, 300)}`);
  } else L.push('', '## Autopilot: never started on this video');
  L.push('', '## Runs (newest first)');
  for (const r of runs.slice(0, 10)) {
    const took = r.startedAt && r.endedAt ? ` in ${Math.round((Date.parse(r.endedAt) - Date.parse(r.startedAt)) / 1000)} s` : '';
    L.push(`- ${r.label} [${r.step}]: ${r.status}${took}, queued ${time(r.queuedAt)}${r.code ? `, exit ${r.code}` : ''}`);
    const tail = withoutPrompt(r.log).slice(-(r.status === 'failed' ? 6 : 3));
    for (const l of tail) L.push(`    ${clip(l.replace(/\s+/g, ' '), 220)}`);
  }
  const open = v.comments.filter((c) => c.status === 'open');
  if (open.length) {
    L.push('', '## Open comments from the owner');
    for (const c of open.slice(-15)) L.push(`- ${c.step ?? (c.scene ? `scene ${c.scene}` : 'video')}: ${clip(c.text, 200)}`);
  }
  return L.join('\n');
};

export const ACTIONS_HELP = [
  'Actions you can propose (the owner sees each as a button and approves it before it happens; the server then does it like the owner\'s own buttons):',
  '- {"do":"run","step":"<id>","instruction":"optional extra instruction"}: start a step (Claude or vp). Never "publish" or "check".',
  '- {"do":"redo","step":"<id>","instruction":"what to change"}: take back that step\'s approval and the approvals of every step made from it, then run the step with the instruction. Autopilot (if running) re-runs the rest.',
  '- {"do":"approve","step":"<id>","reason":"…"}: approve a step on the owner\'s behalf (not a sign-off; credit gates stay the owner\'s).',
  '- {"do":"sendBack","step":"<id>","reason":"…"}: take back an approval without running anything.',
  '- {"do":"autopilot","cmd":"start|pause|resume|stop"}',
  '- {"do":"comment","text":"…","step":"<id>"}: leave a note the next run of that step reads.',
  '- {"do":"report","summary":"what looks broken in the platform","step":"<id>"}: when the cause is the platform (a vp command, the studio, Autopilot, a gate that misjudges), not the video: bundle the step, error, logs and commits into a report the owner pastes into Claude Code. You never fix platform code.',
].join('\n');

export const assistantPrompt = (i: {contextFile: string; question: string; about?: string; slug: string; first: boolean}) => [
  i.first
    ? `You are Claude inside "vp studio", the owner's app for making the video "${i.slug}". You see what the app sees and can act on it. You are in the channel repo; read files to answer (skills, playbook/, the video folder, run logs under the out/queue folder). The platform's code (how Autopilot decides) is in the added directory if you need it.`
    : 'The owner sent another message in the studio chat.',
  `Read ${i.contextFile} first: the app's state right now (steps, Autopilot decisions with reasons, runs with log tails, comments).`,
  i.about ? `The owner has this open (answer about the whole video unless the question is about it): ${i.about}.` : '',
  `The owner says: ${i.question}`,
  ACTIONS_HELP,
  [
    'How to answer:',
    '- Plain, short sentences. Explain why things happened from the decisions and logs, with times. Say when you are unsure.',
    '- Propose actions when they would fix or move things on; the owner approves each one. Say what each will do and why. Never claim you did something: it happens only after approval.',
    '- You cannot edit files yourself here: changes go through the actions (a run with an instruction does the edit).',
    '- If the cause is in the platform rather than the video, say "platform issue" plainly and propose a report action instead of working around it.',
    '- If you propose actions, end your answer with one fenced block: ```actions\\n[ ...JSON actions... ]\\n``` and nothing after it.',
  ].join('\n'),
].filter(Boolean).join('\n\n');

/** Split Claude's answer into the text the owner reads and the actions block. Bad or unknown actions are dropped. */
export const parseAnswer = (text: string): {text: string; actions: ChatAction[]} => {
  const m = text.match(/```actions\s*\n([\s\S]*?)```\s*$/);
  if (!m) return {text: text.trim(), actions: []};
  let raw: unknown;
  try { raw = JSON.parse(m[1]); } catch { return {text: text.slice(0, m.index).trim(), actions: []}; }
  const list = (Array.isArray(raw) ? raw : [raw]).filter((a): a is ChatAction => validAction(a) && validVideo(a)).slice(0, 6);
  return {text: text.slice(0, m.index).trim(), actions: list};
};
const str = (x: unknown, n = 4000) => typeof x === 'string' && x.trim().length > 0 && x.length <= n;
const validAction = (a: any): boolean => {
  if (!a || typeof a !== 'object') return false;
  switch (a.do) {
    case 'run': return str(a.step, 40) && !CHAT_NEVER_RUN.includes(a.step) && (a.instruction === undefined || str(a.instruction)) && (a.langs === undefined || Array.isArray(a.langs));
    case 'redo': return str(a.step, 40) && !CHAT_NEVER_RUN.includes(a.step) && str(a.instruction);
    case 'approve': case 'sendBack': return str(a.step, 40) && str(a.reason, 1000);
    case 'autopilot': return ['start', 'pause', 'resume', 'stop'].includes(a.cmd);
    case 'comment': return str(a.text) && (a.step === undefined || str(a.step, 40)) && (a.scene === undefined || str(a.scene, 40));
    case 'report': return str(a.summary, 2000) && (a.step === undefined || str(a.step, 40)) && (a.run === undefined || str(a.run, 80));
    default: return false;
  }
};
const validVideo = (a: any) => a?.video === undefined || (typeof a.video === 'string' && /^[\w.-]+\/[a-z0-9][a-z0-9-]*$/.test(a.video));

/** What the owner reads for an action, before and after it ran. */
export const describeAction = (a: ChatAction, name: (id: string) => string) => {
  switch (a.do) {
    case 'run': return `Run ${name(a.step)}${a.instruction ? ` with: ${clip(a.instruction, 120)}` : ''}`;
    case 'redo': return `Redo ${name(a.step)} and what follows: ${clip(a.instruction, 120)}`;
    case 'approve': return `Approve ${name(a.step)}`;
    case 'sendBack': return `Take back ${name(a.step)}`;
    case 'autopilot': return `${a.cmd[0].toUpperCase()}${a.cmd.slice(1)} Autopilot`;
    case 'comment': return `Note on ${a.step ? name(a.step) : a.scene ? `scene ${a.scene}` : 'the video'}`;
    case 'report': return `Make a platform-issue report${a.step ? ` (${name(a.step)})` : ''}`;
  }
};

/** One video as the studio-wide chat sees it. */
export type StudioVideo = {channel: string; channelName: string; v: VideoState; lead?: LeadState | null};

/**
 * The studio-wide brief (the orchestrator): every video of every channel in a few lines each, so "what's happening"
 * has one answer. Points at each video's files and lead notes for detail.
 */
const runs0 = (v: VideoState) => v.runs.filter((r) => r.status === 'running' || r.status === 'queued');
export const studioContext = (videos: StudioVideo[], now = new Date().toISOString(), timeZone?: string) => {
  TZ = timeZone;
  const live = (r: RunState) => r.status === 'running' || r.status === 'queued';
  const L: string[] = [];
  const going = videos.filter(({v}) => v.runs.some(live) || v.autopilot?.status === 'running');
  const blocked = videos.filter(({v}) => v.autopilot?.status === 'blocked' || v.autopilot?.status === 'paused');
  L.push(`# Studio: ${videos.length} videos, ${going.length} with work going, ${blocked.length} waiting for the owner. Now ${time(now)} (owner's time, ${zoneLabel(now)}).`);
  L.push('Every time below is already in the owner\'s time: repeat them as written, never convert them or use file timestamps. What runs now is only each video\'s "Running now" line; Autopilot\'s calls are history (a "started" call does not mean it is still running).');
  for (const {channel, channelName, v, lead} of videos) {
    L.push('', `## ${v.title} (video "${channel}/${v.slug}", channel ${channelName})`);
    const cur = v.steps.find((s) => s.status !== 'approved' && s.status !== 'skip');
    L.push(`- ${v.progress.done}/${v.progress.total} steps approved${cur ? `; next: ${cur.name} (${cur.status})` : '; all steps approved'}. Folder ${v.dir}/`);
    const need = v.steps.filter((s) => s.status === 'review' || s.status === 'changes' || s.status === 'stale');
    if (need.length) L.push(`- Waiting for review: ${need.map((s) => `${s.name} (${s.status})`).join(', ')}`);
    const p = v.autopilot;
    if (p) {
      L.push(`- Autopilot ${p.status}${p.status === 'running' && !runs0(v).length ? ' (between runs)' : ''}${p.message ? `: ${clip(p.message, 200)}` : ''} (since ${time(p.startedAt)})`);
      if (p.decisions.length) L.push('  Last Autopilot calls (history, not what runs now):');
      for (const d of p.decisions.slice(-4)) L.push(`    ${time(d.at)} ${d.step || '-'} ${d.verdict}: ${clip(d.reason.replace(/\s+/g, ' '), 180)}`);
    } else L.push('- Autopilot: never started');
    const runs = v.runs.filter(live);
    L.push(`- Running now: ${runs.length ? runs.map((r) => `${r.label}${r.status === 'running' && r.startedAt ? ` since ${time(r.startedAt)}` : ' (queued)'}`).join(' · ') : 'nothing'}`);
    for (const r of v.runs.filter((x) => x.status === 'failed').slice(0, 2)) L.push(`- Failed ${time(r.endedAt ?? r.queuedAt)}: ${r.label} [run ${r.id}]: ${clip((r.log.filter((l) => !/^[✓✗■]/.test(l)).at(-1) ?? '').replace(/\s+/g, ' '), 200)}`);
    const open = v.comments.filter((c) => c.status === 'open').length;
    if (open) L.push(`- ${open} open comments from the owner`);
    if (lead) L.push(`- Video lead (session ${lead.session.slice(0, 8)}, ${lead.turns ?? 0} turns${lead.contextTokens ? `, ${Math.round(lead.contextTokens / 1000)}k context` : ''}): ${lead.notes ? clip(lead.notes.replace(/\s+/g, ' '), 400) : 'no notes yet'}`);
  }
  return L.join('\n');
};

export const studioPrompt = (i: {contextFile: string; question: string; first: boolean}) => [
  i.first
    ? 'You are Claude inside "vp studio", the owner\'s app for making videos: the studio orchestrator. You watch every video of every channel. Each video has a video lead (a Claude session that keeps its decisions; notes in <out>/studio/lead/<slug>.json of its channel) and step workers (fresh Claude runs). Autopilot moves each video to its draft. You are in the workspace folder: the channel repos and the platform are here; read files for detail (video folders, out/queue/<id>/logs, out/queue/autopilot/<slug>.json).'
    : 'The owner sent another message in the studio chat.',
  `Read ${i.contextFile} first: every video right now (steps, Autopilot, runs, failures, lead notes).`,
  `The owner says: ${i.question}`,
  ACTIONS_HELP,
  [
    'How to answer:',
    '- Lead with what matters: what needs the owner, what is stuck and why, what is moving. One line per video unless asked for detail. Plain, short sentences, with times.',
    '- Every action must name its video: add "video": "<channel>/<slug>" to it.',
    '- If a failure comes from the platform rather than a video, say "platform issue" plainly and propose a report action; you never fix platform code.',
    '- Never claim you did something: it happens only after the owner approves.',
    '- If you propose actions, end your answer with one fenced block: ```actions\\n[ ...JSON actions... ]\\n``` and nothing after it.',
  ].join('\n'),
].filter(Boolean).join('\n\n');
