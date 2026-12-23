/** The audit loop: audit, fix, rebuild, audit again, for the number of rounds the owner asked for. */
import type {AuditLoop} from '../../src/explainer/audit';
import {writeJson} from '../../src/studio/json';
import type {Ctx} from '../studio-chat';
import {at, files, readJson} from './files';
import {jobTail, tools} from './jobs';
import {chat} from './lead';

/**
 * The audit loop: an audit round ends -> Claude fixes what the auditors agree on and rebuilds (a run block); that build
 * ends -> the next round starts by itself, until the owner's number of loops (plus one last round that only scores).
 * Returns true when it handled the job.
 */
export const auditStep = (c: Ctx, j: {id: string; label: string; status: string; log: string[]; code?: number | null}): boolean => {
  const f = files(c.root, c.ch, c.slug), lf = at(c.root, f.auditLoop);
  const l = readJson(lf) as AuditLoop | undefined;
  if (!l || l.phase === 'done' || l.phase === 'stopped') return false;
  const tail = jobTail(j);
  if (/^Audit round \d+$/.test(j.label)) {
    if (j.status !== 'done') {
      writeJson(lf, {...readJson(lf), phase: 'stopped'});
      if (j.status === 'stopped') { chat.note(c, `You stopped the audit loop at round ${l.round}.`); return true; }
      chat.queue(c, `The studio's job failed: ${j.label} (exit ${j.code}).\n${tail}\nThe audit loop stopped. In one or two sentences, say what went wrong and what the owner can do. Wait for them.`);
      return true;
    }
    const cur = readJson(lf) as AuditLoop;
    const r = cur.rounds.find((x) => x.round === l.round);
    const trend = cur.rounds.map((x) => x.overall ?? '?').join(' → ');
    if (l.round > l.loops) {
      const picksF = at(c.root, f.picks), picks = readJson(picksF) ?? {};
      picks.audit = {title: `${l.loops} audit loop${l.loops > 1 ? 's' : ''}: ${trend}`, at: new Date().toISOString()};
      writeJson(picksF, picks);
      writeJson(lf, {...cur, phase: 'done'});
      chat.queue(c, `The studio finished: ${j.label}, the last one (it only scores the final video).\n${tail}\nThe audit loop is done. Overall scores by round (median of the panel): ${trend}. Reports: videos/${c.slug}/audit/round-N/. Show the owner the final video (a show block), the scores per round in a short table, what changed in each loop, and anything the auditors still name that you did not fix and why. The fixes made a new build, so end with a review pick ("approve as is" with "approve": true, and any fix you would still make); Publish comes after it.`);
      return true;
    }
    writeJson(lf, {...cur, phase: 'fixing'});
    chat.queue(c, `The studio finished: ${j.label} (loop ${l.round} of ${l.loops}).\n${tail}\nRead every report in videos/${c.slug}/audit/round-${l.round}/ (report-a.md …; summary.json has the panel's medians${r?.overall !== undefined ? `, overall ${r.overall}` : ''}). Fix what at least two auditors name, high severity first; something only one names, fix only if you agree on looking at the frames. Do not ask the owner: this loop is theirs already. Write what you change and what you leave (and why) to videos/${c.slug}/audit/round-${l.round}/fixes.md (a short list), make the changes (shots.json, images with a run block for images if needed), then end with a run block {"tool": "build"}. The next audit round starts by itself when the build ends.`);
    return true;
  }
  if (j.label === 'Build the video' && l.phase === 'fixing') {
    if (j.status !== 'done') return false;
    const next = l.round + 1;
    writeJson(lf, {...l, round: next, phase: 'auditing'});
    const job = tools.start({...c, label: `Audit round ${next}`, args: ['explainer', 'audit', c.slug, '--round', String(next)]});
    chat.note(c, `The fixed video is built. ${next > l.loops ? 'Last audit round: it scores the final video' : `Audit loop ${next} of ${l.loops}`}: the auditors are looking (job ${job.id}).`, job.id);
    return true;
  }
  return false;
};
