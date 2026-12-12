/**
 * The QA report: out/<slug>/<lang>/qa.json (qa-draft.json for a draft render). The studio reads it to show findings
 * on scene cards and the timeline; `ok` = no error findings. Schema version 1.
 */
import type {Check, Measurements, Mode, Profile, QaContext, QaFinding, Severity} from './types';

export type CheckStatus = 'pass' | 'warn' | 'fail' | 'skipped';
export type QaReport = {
  version: 1;
  ok: boolean;
  createdAt: string;
  slug?: string;
  lang?: string;
  /** The video checked, as given on the command line. */
  file: string;
  mode: Mode;
  profile: Profile;
  durationS?: number;
  counts: Record<Severity, number>;
  checks: {id: string; title: string; status: CheckStatus; note?: string}[];
  /** Milliseconds spent on each measurement (probe, pixels, motion, loudness, speech, text...). */
  timings?: Record<string, number>;
  /** Scenes with their place in the video, seconds, and finding counts. */
  scenes: {id: string; time: number; end: number; counts: Record<Severity, number>}[];
  findings: QaFinding[];
};

const ORDER: Record<Severity, number> = {error: 0, warn: 1, info: 2};
const zero = (): Record<Severity, number> => ({error: 0, warn: 0, info: 0});

/** Run the checks on what was measured. Pure: the CLI measures, this judges. */
export const runChecks = (checks: Check[], m: Measurements, ctx: QaContext, meta: {file: string; slug?: string; lang?: string; skip?: Record<string, string>; timings?: Record<string, number>}): QaReport => {
  const results: QaReport['checks'] = [];
  const findings: QaFinding[] = [];
  for (const c of checks) {
    const skipped = meta.skip?.[c.id] ?? (c.storyboard && !ctx.plan ? 'needs a storyboard' : undefined);
    if (skipped) { results.push({id: c.id, title: c.title, status: 'skipped', note: skipped}); continue; }
    let r: QaFinding[] | string;
    try { r = c.run(m, ctx); } catch (e) { r = `check crashed: ${(e as Error).message}`; }
    if (typeof r === 'string') { results.push({id: c.id, title: c.title, status: 'skipped', note: r}); continue; }
    findings.push(...r);
    results.push({id: c.id, title: c.title, status: r.some((f) => f.severity === 'error') ? 'fail' : r.some((f) => f.severity === 'warn') ? 'warn' : 'pass'});
  }
  findings.sort((a, b) => ORDER[a.severity] - ORDER[b.severity] || (a.time ?? -1) - (b.time ?? -1));
  const counts = zero();
  for (const f of findings) counts[f.severity]++;
  const plan = ctx.plan;
  const scenes = plan ? plan.scenes.map((s) => {
    const c = zero();
    for (const f of findings) if (f.scene === s.id) c[f.severity]++;
    return {id: s.id, time: s.from / plan.fps, end: (s.from + s.durationInFrames) / plan.fps, counts: c};
  }) : [];
  return {
    version: 1, ok: counts.error === 0, createdAt: new Date().toISOString(),
    ...(meta.slug ? {slug: meta.slug} : {}), ...(meta.lang ? {lang: meta.lang} : {}),
    file: meta.file, mode: ctx.mode, profile: ctx.profile,
    ...(m.probe ? {durationS: Math.round(m.probe.durationS * 100) / 100} : plan ? {durationS: plan.durationInFrames / plan.fps} : {}),
    counts, checks: results, ...(meta.timings ? {timings: meta.timings} : {}), scenes, findings,
  };
};

const ICON: Record<Severity, string> = {error: 'ERROR', warn: 'warn ', info: 'info '};
const tc = (t?: number) => (t == null ? '      ' : `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`.padStart(6));

/** Readable summary for the terminal: one line per check, then findings grouped by scene in video order. */
export const formatReport = (r: QaReport, opts: {info?: boolean} = {}) => {
  const lines: string[] = [];
  lines.push(`QA ${r.slug ?? r.file}${r.lang ? ` [${r.lang}]` : ''} (${r.mode}, ${r.profile === 'short' ? 'Short' : 'long-form'}${r.durationS != null ? `, ${r.durationS.toFixed(1)} s` : ''}): ${r.ok ? 'PASS' : 'FAIL'}  ${r.counts.error} error, ${r.counts.warn} warn, ${r.counts.info} info`);
  for (const c of r.checks) lines.push(`  ${c.status === 'pass' ? 'ok  ' : c.status === 'fail' ? 'FAIL' : c.status === 'warn' ? 'warn' : 'skip'}  ${c.title}${c.note ? ` (${c.note})` : ''}`);
  const shown = r.findings.filter((f) => opts.info || f.severity !== 'info');
  if (!shown.length) return lines.join('\n');
  const groups = new Map<string, QaFinding[]>();
  for (const f of [...shown].sort((a, b) => (a.time ?? -1) - (b.time ?? -1))) {
    const k = f.scene ?? '(whole video)';
    groups.set(k, [...(groups.get(k) ?? []), f]);
  }
  for (const [scene, fs] of groups) {
    lines.push('', `  ${scene}`);
    for (const f of fs) lines.push(`    ${ICON[f.severity]} ${tc(f.time)}  ${f.msg}${f.fix ? `\n                  → ${f.fix}` : ''}`);
  }
  const hidden = r.findings.length - shown.length;
  if (hidden) lines.push('', `  ${hidden} info finding(s) hidden (--info shows them)`);
  return lines.join('\n');
};
