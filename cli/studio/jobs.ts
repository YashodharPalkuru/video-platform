/** The studio's jobs: what each button runs, and what the lead hears when a job ends. */
import type {Channel} from '../../src/schema/channel';
import type {RunTool} from '../../src/studio/api-types';
import {loadChannelAt} from '../../src/studio/channels';
import type {Ctx} from '../studio-chat';
import {type Resumed, Tools} from '../studio-tools';
import {auditStep} from './audit-loop';
import {at, files, readJson} from './files';
import {chat} from './lead';
import {CHANNEL_JOBS, channels, PLATFORM, SYNC, whenBusy} from './workspace';

/** The long steps the studio runs as jobs: the owner's buttons and Claude's run blocks. */
export const runsOf = (slug: string, only?: string, note?: string): Record<RunTool, {label: string; args: string[]}> => ({
  build: {label: 'Build the video', args: ['explainer', 'build', slug]},
  draft: {label: 'Build a draft', args: ['explainer', 'build', slug, '--draft']},
  images: {label: only ? `Paint images ${only}` : 'Paint the images', args: ['explainer', 'images', slug, ...(only ? ['--only', only] : [])]},
  shorts: {label: 'Cut the Shorts', args: ['explainer', 'shorts', slug, ...(only ? ['--only', only] : [])]},
  sheet: {label: 'Contact sheet', args: ['explainer', 'sheet', slug]},
  scenes: {label: only ? `Render scenes ${only}` : 'Render scenes', args: ['explainer', 'scenes', slug, ...(only ? ['--only', only] : [])]},
  opening: {label: 'Preview the opening', args: ['explainer', 'opening', slug]},
  'end-card': {label: 'Add the end card', args: ['explainer', 'end-card', slug]},
  harness: {label: `${only ? only[0].toUpperCase() + only.slice(1) : 'A step'} via the harness`, args: ['harness-step', only ?? '', slug, ...(note ? ['--note', note] : [])]},
});

/** A step of the video that the lead's agent ran. */
const isHarnessLabel = (label: string) => label.endsWith(' via the harness');

/** Works out which template and style fit a video (video-setup.ts). Its panel shows the answer, so the chat hears nothing. */
export const FIT_LABEL = 'Suggest a set-up';
/** Jobs started from a module panel: when they end Claude gets a note, not a turn (a dry run should not spend plan quota). */
export const QUIET = new Set<string>();
export const previewsFor = (c: Ctx, only?: string[]) => { const j = tools.start({...c, label: 'Shot previews', args: ['explainer', 'previews', c.slug, ...(only?.length ? ['--only', only.join(',')] : [])]}); QUIET.add(j.id); return j; };

/**
 * What Claude and the chat note see of a job: its last lines, and for a failure also the first error line and the two
 * after it (a stack or Remotion's message sits above the tail, so "exit 1" alone was all that showed).
 */
export const jobTail = (j: {status: string; log: string[]}) => {
  // eslint-disable-next-line no-control-regex
  const log = j.log.map((l) => l.replace(/\x1b\[[0-9;]*m/g, ''));
  const last = log.slice(-4);
  if (j.status !== 'failed') return last.join('\n');
  const i = log.findIndex((l) => /\b(Error|error|ERROR)\b[:!]|Traceback|✗/.test(l));
  const first = i >= 0 && i < log.length - 4 ? log.slice(i, Math.min(i + 3, log.length - 4)) : [];
  return [...first, ...(first.length ? ['…'] : []), ...last].join('\n');
};

/** When a tool the owner started finishes, Claude hears about it and carries on (voice made → images, upload done → Shorts). */
export const tools = new Tools({platform: PLATFORM, onDone: (j, root, ch) => {
  const id = channels().find((c) => c.root === root)?.id;
  if (id && SYNC) void SYNC.save(id, j.slug === CHANNEL_JOBS ? undefined : j.slug, 'tool');
  if (!id || j.slug === CHANNEL_JOBS || j.label === FIT_LABEL) return;
  const c: Ctx = {channel: id, root, ch, slug: j.slug};
  if (auditStep(c, j)) return;
  // A repainted image: the stills of the shots that use it are made again for the board.
  if (j.status === 'done' && j.label.startsWith('Repaint ')) {
    const img = j.label.slice(8);
    const ids = (readJson(at(root, files(root, ch, j.slug).shots))?.shots ?? []).filter((s: {image?: string; reveal?: {image: string}}) => s.image === img || s.reveal?.image === img).map((s: {id: string}) => s.id);
    try { if (ids.length) previewsFor(c, ids); } catch { /* the board shows the old still */ }
  }
  // Painted: stills for the board, then the owner reviews before anything is built.
  if (j.status === 'done' && /^(Paint (the images|images )|Render (3D )?scenes)/.test(j.label)) { try { previewsFor(c); } catch { /* none */ } }
  const tail = jobTail(j);
  // The lead's plan ran out in the middle of a step: it could not even report it, so the owner is offered another AI.
  if (j.status === 'failed' && isHarnessLabel(j.label) && chat.jobLimit(c, j.label, tail, j.id)) return;
  const msg = j.status === 'done' ? `The studio finished: ${j.label}.\n${tail}` : j.status === 'stopped' ? `You stopped: ${j.label}.` : `The studio's job failed: ${j.label} (exit ${j.code}).\n${tail}`;
  // Only steps of the video's own flow wake Claude; a panel's check or dry run, or a job you stopped, just leaves a note.
  const quiet = QUIET.delete(j.id) || j.status === 'stopped';
  const job = j.status === 'done' ? undefined : j.id;
  if (quiet) { chat.note(c, msg, job); return; }
  try {
    // A failed step holds the flow: the next step (look, images) needs what this one should have made.
    const next = j.status === 'done' && /^(Full|Draft) voice$/.test(j.label)
      ? 'Let the owner hear it before anything else: a show block with voice/voice.mp3 (kind audio), then a pick: keep this voice and go on to the look, or try another voice. Wait for their pick.'
      : j.status === 'done' && j.label === 'Make music'
      ? 'Let the owner hear it: a show block with the new track (music.json file, as ../../<file>, kind audio), then a pick: keep it, or another track. Wait for their pick.'
      : j.status === 'done' && /^Set up the .* (format|style)$/.test(j.label)
      ? 'Read the video\'s style.md and format.md now and follow them from here on (they win over the general steps where they differ). Then carry on with the next step on the rail.'
      : j.status === 'done' && j.label === 'Preview the opening'
      ? 'Look at it yourself first (a few frames: do they match the words, can a phone read them, does something move) and fix what is clearly wrong. Then let the owner see it: a show block with the draft (../../out/<slug>/<lang>/<slug>-<lang>-opening.mp4, kind video), then a pick (step "opening"): go on with the rest (recommended when it is good), or what to change (the look, the pace, the first words). Wait for their pick.'
      : j.status === 'done' && /^Paint (the images|images )/.test(j.label)
      ? 'Look at the new images yourself first; repaint any that is clearly wrong (move it into images/.old/, then a run block images with only that shot). Then say in one or two lines that the images are ready on the Images board (the Images step in the rail: every shot in order with its layers) and wait: the owner approves them there, or asks for changes. Do not build before they approve.'
      : j.status === 'done' && /^Render (3D )?scenes/.test(j.label)
      ? 'Let the owner see each rendered scene before the build: a show block with a frame from the middle of each (videos/<slug>/scenes/<id>/, kind image; the Images board also shows them in place), then a pick (step "scenes"): keep them, or what to change. Wait for their pick.'
      : j.status === 'done' && /^Cut the Shorts/.test(j.label)
      ? 'Look at each Short yourself first (a few frames: is anything cut off at the sides, does the picture fit the words?) and fix what is wrong. Then let the owner see them all: a show block with every Short (../../out/<slug>/shorts/, kind video), then a pick (step "shorts"): keep them, or what to change. Wait for their pick.'
      : j.status === 'done' ? 'Carry on.'
      : 'Stop here: do not start the next step and do not work around it. In one or two sentences, say what went wrong and what the owner can do (fix the cause, then press Retry on this message). Wait for them.';
    // While Claude answers, the report waits in the queue and goes when the answer ends.
    const s = chat.queue(c, `${msg}\n${next}`);
    const mine = job && [...s.messages].reverse().find((m) => m.role === 'you' && m.text.startsWith(msg));
    if (mine) chat.patch(c, mine.id, (m) => { m.job = job; });
  } catch { chat.note(c, msg, job); }
}});

// A job on a video takes its lease first (the push after it needs it).
if (SYNC) {
  const sync = SYNC;
  const start = tools.start.bind(tools); tools.start = (o, resumes) => { if (o.slug !== CHANNEL_JOBS) void sync.open(o.channel, o.slug); return start(o, resumes); };
  whenBusy((id, slug) => {
    const c = channels().find((x) => x.id === id);
    if (!c) return false;
    const ch = loadChannelAt(c.root);
    return chat.busy({channel: id, root: c.root, ch, slug}) || tools.list(c.root, ch, slug).some((j) => j.status === 'running' || j.status === 'queued');
  });
}

/** Jobs the last studio left running died with it (a deploy restarts the studio): the safe steps start again on their
    own (Tools.resume), and each video's chat hears what happened. A resumed job wakes Claude when it ends, as any job. */
export const resumeLeftJobs = () => {
  for (const c of channels()) {
    let ch: Channel;
    try { ch = loadChannelAt(c.root); } catch { continue; }
    let out: Resumed[] = [];
    try { out = tools.resume({channel: c.id, root: c.root, ch}); } catch (e) { console.log(`vp studio: ${c.id}: could not look at the jobs left running: ${(e as Error).message}`); continue; }
    for (const r of out) {
      console.log(`vp studio: ${c.id}/${r.old.slug}: "${r.old.label}" was running when the studio stopped: ${r.job ? `started again (${r.job.id})` : `left stopped${r.error ? ` (${r.error})` : ''}`}`);
      if (r.old.slug === CHANNEL_JOBS || r.late) continue;
      const ctx: Ctx = {channel: c.id, root: c.root, ch, slug: r.old.slug};
      try {
        if (r.job) {
          if (r.job.label === 'Shot previews') QUIET.add(r.job.id);
          chat.note(ctx, `The studio restarted (an update) while "${r.old.label}" was running, so it started again by itself${r.old.command.includes(' scenes ') ? ': the scenes it had already finished are kept, the one it was in the middle of is made again' : ''}. Job ${r.job.id}; you will hear when it ends.`);
        } else {
          const msg = `The studio restarted while "${r.old.label}" was running, so it stopped${r.error ? ` and was not started again (${r.error})` : ''}.`;
          const st = chat.queue(ctx, `${msg}\nStop here: do not start the next step and do not work around it. In one sentence, tell the owner the restart stopped it and that Retry on this message runs it again. Wait for them.`);
          const mine = [...st.messages].reverse().find((m) => m.role === 'you' && m.text.startsWith(msg));
          if (mine) chat.patch(ctx, mine.id, (m) => { m.job = r.old.id; });
        }
      } catch (e) { console.log(`vp studio: could not tell the chat about ${r.old.id}: ${(e as Error).message}`); }
    }
  }
};
