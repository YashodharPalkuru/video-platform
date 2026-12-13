/** Shorts panel for vp studio (paths in shorts.json are relative to the channel root, as the app expects): the vertical cuts of a video (videos/<slug>/shorts/shorts.json), why each was picked, players. */
import {existsSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {defineExtension, type FileRef, type Section} from '../studio/extension';
import type {ShortsManifest} from './manifest';

const manifestPath = (root: string, videos: string, slug: string) => join(root, videos, slug, 'shorts', 'shorts.json');
const fmt = (s: Record<string, number>) => Object.entries(s).map(([l, v]) => `${l} ${v.toFixed(0)} s`).join(' · ');

export const shorts = defineExtension({
  id: 'shorts',
  description: 'Vertical Shorts cut from a long video: candidates, scores, stills and renders',
  panels: [{id: 'shorts', title: 'Shorts', icon: 'smartphone', scope: 'video', order: 65, at: 'publish'}],
  view: (_panel, {root, channel, slug}) => {
    const run = (label: string, extra: string[], primary = false, confirm?: string) => ({id: [label, ...extra].join('-').toLowerCase().replace(/\W+/g, '-'), label, vp: ['shorts', '{slug}', ...extra], primary, ...(confirm ? {confirm} : {})});
    const actions: Section = {kind: 'actions', items: [
      run('Preview picks', ['--dry']),
      run('Cut + stills', ['--stills'], true),
      run('Draft renders', ['--render', '--draft'], false, 'Renders every short in every language at 720p. Takes a few minutes.'),
      run('Final renders', ['--render'], false, 'Renders every short in every language at 1080x1920.'),
    ]};
    const f = manifestPath(root, channel.paths.videos, slug!);
    if (!existsSync(f)) return {sections: [
      {kind: 'alert', variant: 'info', title: 'No shorts yet', text: `Cut picks up to ${channel.shorts.count} runs of scenes that stand alone (a hook first line, a full-sentence ending, ${channel.shorts.minSeconds}-${channel.shorts.maxSeconds} s in every language) and rebuilds them at ${channel.shorts.width}x${channel.shorts.height} with burned-in captions. Voice is reused from the long video.`},
      actions,
    ]};
    const m = JSON.parse(readFileSync(f, 'utf8')) as ShortsManifest;
    const langs = [...new Set(m.shorts.flatMap((s) => Object.keys(s.outputs)))];
    const sections: Section[] = [
      {kind: 'stats', items: [
        {label: 'Shorts', value: m.shorts.length, hint: `of ${m.settings.count} asked`},
        {label: 'Longest', value: `${Math.max(0, ...m.shorts.flatMap((s) => Object.values(s.seconds))).toFixed(0)} s`, hint: `limit ${m.settings.maxSeconds} s`},
        {label: 'Rendered', value: m.shorts.filter((s) => Object.values(s.outputs).some((o) => o.video)).length, hint: langs.join(', ')},
        {label: 'Cut', value: m.createdAt.slice(0, 16).replace('T', ' '), hint: 'UTC'},
      ]},
      {kind: 'table', title: 'Picked', caption: 'Shorts cut from this video, best first', columns: [{key: 'n', label: '#', numeric: true}, {key: 'scenes', label: 'Scenes'}, {key: 'length', label: 'Length'}, {key: 'score', label: 'Score', numeric: true}, {key: 'why', label: 'Why'}],
        rows: m.shorts.map((s) => ({n: s.n, scenes: `${s.scenes[0]} → ${s.scenes.at(-1)} (${s.scenes.length})`, length: fmt(s.seconds), score: s.score, why: (s.picked ? ['picked in the storyboard'] : []).concat(s.reasons.filter((r) => r.points > 0).sort((a, b) => b.points - a.points).slice(0, 3).map((r) => r.why)).join('; ')}))},
    ];
    if (!m.shorts.length) sections.push({kind: 'alert', variant: 'info', title: 'No run of scenes fits',
      text: `No run of scenes is ${channel.shorts.minSeconds}-${m.settings.maxSeconds} s long in every language. Name the scenes in the storyboard (shorts.picks) or change channel.yaml shorts, then cut again.`});
    const warn = m.shorts.flatMap((s) => s.warnings.map((w) => `Short ${s.n}: ${w}`));
    if (warn.length) sections.push({kind: 'alert', variant: 'error', title: 'Needs a fix', text: warn.join('\n')});
    for (const s of m.shorts) {
      const items: FileRef[] = Object.entries(s.outputs).flatMap(([l, o]) => [
        ...(o.video ? [{label: `${l} video`, path: o.video, kind: 'video' as const}] : []),
        ...(o.firstFrame ? [{label: `${l} first frame`, path: o.firstFrame, kind: 'image' as const}] : []),
        ...(o.contactSheet ? [{label: `${l} contact sheet`, path: o.contactSheet, kind: 'image' as const}] : []),
        ...(o.srt ? [{label: `${l} captions`, path: o.srt, kind: 'text' as const}] : []),
      ]);
      items.push({label: 'storyboard', path: s.storyboard, kind: 'json'});
      sections.push({kind: 'files', title: `Short ${s.n}: ${s.title[Object.keys(s.title)[0]] ?? s.slug}`, items});
    }
    if (m.alternatives.length) sections.push({kind: 'table', title: 'Next best', caption: 'Runs not cut. To use one, add it to storyboard shorts.picks and cut again.', columns: [{key: 'scenes', label: 'Scenes'}, {key: 'length', label: 'Length'}, {key: 'score', label: 'Score', numeric: true}],
      rows: m.alternatives.map((a) => ({scenes: `${a.scenes[0]} → ${a.scenes.at(-1)} (${a.scenes.length})`, length: fmt(a.seconds), score: a.score}))});
    sections.push(actions);
    return {sections};
  },
});
