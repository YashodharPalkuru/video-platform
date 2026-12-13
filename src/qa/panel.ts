/** QA panel: the latest `vp qa` report per language, findings in video order, stills of text problems. */
import {existsSync, readFileSync, statSync} from 'node:fs';
import {join} from 'node:path';
import type {QaReport} from './report';
import {defineExtension, type Section} from '../studio/extension';

const SEV = {error: 'Error', warn: 'Warning', info: 'Info'} as const;
const clock = (t?: number) => (t == null ? '' : `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`);

/** Reports present for a video: [lang, mode, report, path]. */
const reports = (root: string, out: string, slug: string, langs: string[]) =>
  langs.flatMap((lang) => (['final', 'draft'] as const).map((mode) => {
    const rel = join(out, slug, lang, mode === 'draft' ? 'qa-draft.json' : 'qa.json');
    const f = join(root, rel);
    return existsSync(f) ? {lang, mode, rel, r: JSON.parse(readFileSync(f, 'utf8')) as QaReport, at: statSync(f).mtime} : null;
  })).filter((x) => x !== null);

export const qa = defineExtension({
  id: 'qa',
  description: 'Automatic checks on a render: upload spec, blank and frozen frames, sound, captions, text overflow',
  panels: [{id: 'qa', title: 'QA', icon: 'check', scope: 'video', order: 50, at: 'check'}],
  view: (_panel, {root, channel, slug}) => {
    const found = reports(root, channel.paths.out, slug!, channel.languages);
    // Lead with the render that exists: a draft-only video should not get "Check final render" as its main button.
    const hasFinal = channel.languages.some((l) => existsSync(join(root, channel.paths.out, slug!, l, `${slug}-${l}.mp4`)));
    const actions: Section = {kind: 'actions', items: [
      {id: 'qa', label: 'Check final render', vp: ['qa', '{slug}'], primary: hasFinal, disabled: hasFinal ? undefined : 'No final render yet'},
      {id: 'qa-draft', label: 'Check draft render', vp: ['qa', '{slug}', '--draft'], primary: !hasFinal},
    ]};
    if (!found.length) return {sections: [{kind: 'alert', text: 'No QA report yet. Render the video, then run a check.', variant: 'info'}, actions]};
    const sections: Section[] = [actions];
    for (const {lang, mode, rel, r, at} of found) {
      const label = `${lang.toUpperCase()} · ${mode}`;
      sections.push({kind: 'stats', title: label, items: [
        {label: 'Result', value: r.ok ? 'Pass' : 'Fail', hint: r.ok ? 'no errors' : 'fix errors before upload'},
        {label: 'Errors', value: r.counts.error}, {label: 'Warnings', value: r.counts.warn},
        {label: 'Checked', value: at.toISOString().slice(0, 16).replace('T', ' '), hint: 'UTC'},
      ]});
      const skipped = r.checks.filter((c) => c.status === 'skipped');
      if (skipped.length) sections.push({kind: 'alert', variant: 'neutral', text: `Not checked: ${skipped.map((c) => `${c.title} (${c.note})`).join('; ')}`});
      sections.push({
        kind: 'table', title: `${label} findings`, caption: `QA findings for ${lang}, ${mode} render, in video order`, empty: 'Nothing found',
        columns: [{key: 'time', label: 'Time'}, {key: 'scene', label: 'Scene'}, {key: 'severity', label: 'Severity'}, {key: 'msg', label: 'Finding'}, {key: 'fix', label: 'Fix'}],
        rows: [...r.findings].sort((a, b) => (a.time ?? -1) - (b.time ?? -1)).map((f) => ({time: clock(f.time), scene: f.scene ?? 'whole video', severity: SEV[f.severity], msg: f.msg, fix: f.fix ?? ''})),
      });
      const stills = [...new Set(r.findings.map((f) => f.frame).filter((x): x is string => !!x))];
      if (stills.length) sections.push({kind: 'files', title: `${label} frames`, items: stills.map((s) => ({label: s.split('/').pop()!, path: join(channel.paths.out, slug!, lang, s), kind: 'image' as const}))});
      sections.push({kind: 'files', items: [{label: 'Full report', path: rel, kind: 'json'}]});
    }
    return {sections};
  },
});
