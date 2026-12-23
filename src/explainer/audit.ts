/**
 * The blind audit loop of an explainer: each round, fresh auditors (no other context) watch sampled frames of the built
 * video and report defects and scores; Claude fixes what at least two of them name and rebuilds; the new video goes back
 * to them. The owner picks how many loops. State: videos/<slug>/audit/loop.json. Browser-safe (no node imports).
 */
export const AUDIT_KEYS = ['hierarchy', 'legibility', 'object scale', 'framing', 'text-object collisions', 'pacing', 'narration-picture match', 'style consistency', 'polish'] as const;

export type AuditRound = {round: number; overall?: number; scores: Record<string, number>; reports: string[]; at: string};
/** loops = rounds of fixes the owner asked for; the auditors see the video loops + 1 times (the last only scores it). */
export type AuditLoop = {loops: number; round: number; phase: 'auditing' | 'fixing' | 'done' | 'stopped'; rounds: AuditRound[]; at: string};

export const auditorBrief = (o: {seconds: number; every: number; frames: string; count: number; sheets: string[]; video: string; scratch: string; narration: string; round: number; earlier?: string; noShell?: boolean; /** Extra things to score: the format's audit targets. */ also?: string[]}) =>
  `You are a senior motion and editorial designer auditing a ${Math.round(o.seconds / 60)}-minute narrated explainer video for YouTube (1920×1080). Be blunt and truthful. Do not be generous, and do not be harsh just to seem rigorous: score what you see.

Frames: ${o.frames}/t001.png … t${String(o.count).padStart(3, '0')}.png, one every ${o.every} s (1280×720; frame n is at ${o.every}·(n−1) s). Overview sheets (6×6 tiles each, in order): ${o.sheets.join(', ')}. The video is ${o.video}${o.noShell ? '. Judge from these files: run no commands' : `; ffmpeg is available to sample more frames (write them under ${o.scratch}/)`}.

Narration (the whole script, in order): "${o.narration}"
${o.earlier ? `\nThis is round ${o.round}: the video was fixed after earlier audits. Judge it fresh, as it is now.\n` : ''}
Look at every sheet and open the frames you need. Report:
1. Overall verdict in 3 lines.
2. Every defect, as a table: time (s) | issue | severity (high/med/low) | fix. Include text overlapping objects, anything cut by the frame edge, elements too big or too small, empty or dead stretches, small-text legibility, inconsistent styles, things that do not read as what they should, picture not matching the words spoken at that moment, factual or visual accuracy problems.
3. The 5 changes that would most improve it, most important first.
4. Last, a fenced block of scores out of 10, exactly this shape:
\`\`\`scores
{${[...new Set([...AUDIT_KEYS, ...(o.also ?? [])])].map((k) => `"${k}": 0`).join(', ')}, "overall": 0}
\`\`\`
Keep it under 1000 words. Output only the report.
`;

/** The scores block of one report (fenced ```scores JSON), or undefined when the auditor left it out. */
export const scoresOf = (report: string): Record<string, number> | undefined => {
  const m = report.match(/```scores\s*\n([\s\S]*?)```/);
  if (!m) return undefined;
  try {
    const o = JSON.parse(m[1]);
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(o)) if (typeof v === 'number' && v >= 0 && v <= 10) out[k] = v;
    return Object.keys(out).length ? out : undefined;
  } catch { return undefined; }
};

export const median = (xs: number[]) => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b), h = s.length >> 1;
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
};

/** The panel's score for each key: the median across the auditors who gave one. */
export const panelScores = (reports: string[]) => {
  const all = reports.map(scoresOf).filter((x): x is Record<string, number> => !!x);
  const keys = [...new Set(all.flatMap((s) => Object.keys(s)))];
  return Object.fromEntries(keys.map((k) => [k, median(all.flatMap((s) => (k in s ? [s[k]] : [])))]));
};

/** Scores under the target the video's format sets (format.json audit). */
export const belowTarget = (scores: Record<string, number>, targets: Record<string, number> = {}) =>
  Object.entries(targets).filter(([k, t]) => typeof scores[k] === 'number' && scores[k] < t).map(([k, t]) => `${k} ${scores[k]} (target ${t})`);

/** Frames to sample: one a second up to two minutes, then spaced so an auditor gets about 120. */
export const sampleEvery = (seconds: number) => Math.max(1, Math.ceil(seconds / 120));

/** The rail's line for the Audit step. */
export const auditLine = (l: AuditLoop | undefined, skipped: boolean) => {
  if (skipped) return 'Skipped';
  if (!l) return 'Optional: blind auditors';
  const trend = l.rounds.map((r) => r.overall).filter((x): x is number => typeof x === 'number').map((x) => x.toFixed(1)).join(' → ');
  if (l.phase === 'done') return trend ? `${l.loops} loop${l.loops > 1 ? 's' : ''}: ${trend}` : 'Done';
  if (l.phase === 'stopped') return `Stopped at round ${l.round}${trend ? ` (${trend})` : ''}`;
  return `${l.phase === 'auditing' ? 'Auditing' : 'Fixing'}, loop ${Math.min(l.round, l.loops)} of ${l.loops}${trend ? ` · ${trend}` : ''}`;
};
