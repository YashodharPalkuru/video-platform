// vp qa checks are pure: measurements in, findings out. These tests feed synthetic measurements.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Channel} from '../src/schema/channel';
import {DEFAULT_QA} from '../src/qa/config';
import {CHECKS, runChecks, formatReport, type Measurements, type QaContext} from '../src/qa';
import {spec} from '../src/qa/checks/spec';
import {blank} from '../src/qa/checks/blank';
import {frozen} from '../src/qa/checks/frozen';
import {loudness} from '../src/qa/checks/loudness';
import {audio} from '../src/qa/checks/audio';
import {captions} from '../src/qa/checks/captions';
import {freshness} from '../src/qa/checks/freshness';
import {text} from '../src/qa/checks/text';
import {toSrt, parseSrt, planCues} from '../src/engine/captions';
import type {Plan} from '../src/engine/plan';
import type {Probe, QaFinding} from '../src/qa/types';
import {sampleFrames} from '../cli/qa-text';

const ch = Channel.parse({version: 1, name: 'T'});
const fps = 30;
/** Two scenes: intro 0-3 s (voice, words at 0.5-2.5 s), body 3-8 s (voice). Audio starts 0.3 s into each scene. */
const scene = (id: string, from: number, dur: number, words: [string, number, number][], timing = 'provider'): Plan['scenes'][number] => ({
  id, component: 'Title', from: from * fps, durationInFrames: dur * fps, audio: {src: `voice/x/en/${id}.wav`, startFrame: 9}, markers: {m: 30},
  words: words.map(([t, a, b]) => ({text: t, from: Math.round(a * fps), to: Math.round(b * fps)})), props: {}, motion: {enter: 'cut', pace: 1, drift: true}, timing: timing as never, sfx: [], music: 'on', ground: 'light',
});
const plan: Plan = {lang: 'en', fps, durationInFrames: 8 * fps, warnings: [], scenes: [
  scene('intro', 0, 3, [['Hello', 0.5, 0.9], ['world.', 1.0, 1.5], ['This', 1.9, 2.1], ['works.', 2.2, 2.6]]),
  scene('body', 3, 5, [['Second', 0.4, 0.9], ['scene', 1.0, 1.4], ['here.', 1.5, 2.0]]),
]};
const ctx = (o: Partial<QaContext> = {}): QaContext => ({profile: 'long', mode: 'final', qa: ch.qa, standard: ch.standard, plan, master: {lufs: -14, truePeak: -1}, ...o});
const run = (c: (typeof CHECKS)[number], m: Measurements, o?: Partial<QaContext>) => c.run(m, ctx(o)) as QaFinding[];
const kinds = (fs: QaFinding[]) => fs.map((f) => `${f.severity}:${f.id.split(':')[1]}${f.scene ? `@${f.scene}` : ''}`);

const goodProbe: Probe = {formatName: 'mov,mp4,m4a,3gp,3g2,mj2', durationS: 8, moovFirst: true, video: {codec: 'h264', pixFmt: 'yuv420p', width: 1920, height: 1080, fps: 30, fieldOrder: 'progressive', bitRate: 6e6}, audio: {codec: 'aac', channels: 2, sampleRate: 48000, bitRate: 320e3}};

test('qa: channel.yaml qa defaults and overrides', () => {
  assert.deepEqual(ch.qa, DEFAULT_QA);
  const c = Channel.parse({version: 1, name: 'T', qa: {skip: ['captions'], safeArea: {short: {top: 0.1, bottom: 0.3, left: 0.05, right: 0.15}}, blankMinS: 1}});
  assert.deepEqual(c.qa.skip, ['captions']);
  assert.equal(c.qa.blankMinS, 1);
  assert.deepEqual(c.qa.safeArea.long, DEFAULT_QA.safeArea.long);
  assert.equal(c.qa.safeArea.short.bottom, 0.3);
});

test('qa spec: a good 1080p MP4 passes; missing audio, interlace and a long Short fail', () => {
  assert.deepEqual(run(spec, {probe: goodProbe}), []);
  assert.deepEqual(kinds(run(spec, {probe: {...goodProbe, audio: undefined}})), ['error:no-audio']);
  assert.deepEqual(kinds(run(spec, {probe: {...goodProbe, video: {...goodProbe.video!, fieldOrder: 'tt'}}})), ['error:interlaced']);
  const vertical = {...goodProbe, durationS: 200, video: {...goodProbe.video!, width: 1080, height: 1920}};
  assert.deepEqual(kinds(run(spec, {probe: vertical}, {profile: 'short'})), ['error:short-length']);
  assert.deepEqual(kinds(run(spec, {probe: goodProbe}, {profile: 'short'})), ['error:orientation']);
  // Drafts are 720p by design: info, not a warning.
  assert.deepEqual(kinds(run(spec, {probe: {...goodProbe, video: {...goodProbe.video!, width: 1280, height: 720}}}, {mode: 'draft'})), ['info:resolution']);
  assert.deepEqual(kinds(run(spec, {probe: {...goodProbe, moovFirst: false, audio: {...goodProbe.audio!, sampleRate: 44100}}})), ['warn:faststart', 'warn:samplerate']);
});

test('qa freshness: video length and scene timings must match today\'s plan', () => {
  assert.deepEqual(run(freshness, {probe: goodProbe}, {renderedPlan: plan}), []);
  assert.deepEqual(kinds(run(freshness, {probe: {...goodProbe, durationS: 9}})), ['error:length']);
  const old: Plan = {...plan, scenes: [plan.scenes[0], {...plan.scenes[1], durationInFrames: 120}, {...plan.scenes[1], id: 'gone'}]};
  assert.deepEqual(kinds(run(freshness, {probe: goodProbe}, {renderedPlan: old})), ['error:scene@body', 'error:removed']);
});

test('qa blank: flat runs over blankMinS are flagged; black for 1 s or more is an error', () => {
  const px = Array.from({length: 40}, (_, i) => ({t: i * 0.2, spread: 80, luma: 120}));
  for (let i = 0; i < 6; i++) px[i] = {t: i * 0.2, spread: 2, luma: 16}; // 1.2 s black at the start
  for (let i = 20; i < 23; i++) px[i] = {t: i * 0.2, spread: 3, luma: 235}; // 0.6 s white in body
  for (let i = 30; i < 32; i++) px[i] = {t: i * 0.2, spread: 1, luma: 235}; // 0.4 s: under the limit
  const fs = run(blank, {pixels: px});
  assert.deepEqual(kinds(fs), ['error:black@intro', 'warn:flat@body']);
  assert.equal(fs[0].end, 1.2);
});

test('qa frozen: every run over the standard, error in a final render, warn in a draft', () => {
  const m = {motion: {frozen: [[3.2, 2.0]] as [number, number][], gaps: [[0.4, 3.1]] as [number, number][]}};
  assert.deepEqual(kinds(run(frozen, m)), ['error:still@body', 'warn:gap@intro']);
  assert.deepEqual(kinds(run(frozen, m, {mode: 'draft'})), ['warn:still@body', 'warn:gap@intro']);
});

const series = (f: (t: number) => number) => Array.from({length: 80}, (_, i) => ({t: i / 10, m: f(i / 10)}));
test('qa loudness: off-target master and a scene much quieter than the rest', () => {
  const ok = {integrated: -14.2, truePeak: -1.5, lra: 6, series: series(() => -14)};
  assert.deepEqual(run(loudness, {loudness: ok}), []);
  assert.deepEqual(kinds(run(loudness, {loudness: {...ok, integrated: -20, truePeak: 0.3}})), ['error:integrated', 'error:true-peak']);
  assert.deepEqual(kinds(run(loudness, {loudness: {...ok, integrated: -20}}, {mode: 'draft'})), ['warn:integrated']);
  // Three voiced scenes needed to call one an outlier.
  const p3: Plan = {...plan, durationInFrames: 11 * fps, scenes: [...plan.scenes, {...plan.scenes[1], id: 'outro', from: 8 * fps, durationInFrames: 3 * fps}]};
  const quiet = {...ok, series: Array.from({length: 110}, (_, i) => ({t: i / 10, m: i >= 30 && i < 80 ? -24 : -14}))};
  assert.deepEqual(kinds(run(loudness, {loudness: quiet}, {plan: p3})), ['warn:scene-jump@body']);
});

test('qa audio: silent track, long silence, narration that never plays', () => {
  assert.deepEqual(kinds(run(audio, {loudness: {integrated: -Infinity, truePeak: -Infinity, lra: 0, series: series(() => -120)}})), ['error:silent']);
  const s = series((t) => (t >= 3 && t < 8 ? -70 : -16));
  assert.deepEqual(kinds(run(audio, {loudness: {integrated: -18, truePeak: -2, lra: 5, series: s}})), ['warn:silence@body', 'error:voice-missing@body']);
  const noVoice: Plan = {...plan, scenes: plan.scenes.map((x) => ({...x, audio: null, timing: 'estimated' as const}))};
  assert.deepEqual(kinds(run(audio, {loudness: {integrated: -18, truePeak: -2, lra: 5, series: series(() => -16)}}, {plan: noVoice, mode: 'draft'})), ['info:no-voice@intro', 'info:no-voice@body']);
});

test('qa captions: SRT round trip, stale SRT, reading speed', () => {
  const srt = toSrt(plan);
  assert.deepEqual(parseSrt(srt).map((c) => c.text), planCues(plan).map((c) => c.text));
  const speech = {intro: {file: 'a', segments: [[0.2, 0.6], [0.7, 1.2], [1.6, 2.3]] as [number, number][]}, body: {file: 'b', segments: [[0.1, 1.7]] as [number, number][]}};
  assert.deepEqual(run(captions, {srt, speech}), []);
  assert.deepEqual(kinds(run(captions, {srt: srt.replace('Second', 'First'), speech})), ['error:stale@body']);
  assert.deepEqual(kinds(run(captions, {srt: null, speech})), ['error:missing']);
  const fast: Plan = {...plan, scenes: [scene('intro', 0, 3, [['Incomprehensibilities-everywhere-all-at-once', 0.5, 0.7]])], durationInFrames: 90};
  assert.deepEqual(kinds(run(captions, {srt: toSrt(fast), speech: {}}, {plan: fast})), ['warn:fast@intro']);
});

test('qa captions: word timings that drift from the voice are flagged by size', () => {
  const srt = toSrt(plan);
  // intro voice really starts 0.4 s later than the words say -> warn (> 0.25), body 0.8 s -> error (> 0.5).
  const speech = {intro: {file: 'a', segments: [[0.6, 1.0], [1.1, 1.6], [2.0, 2.7]] as [number, number][]}, body: {file: 'b', segments: [[0.9, 2.5]] as [number, number][]}};
  const fs = run(captions, {srt, speech});
  assert.deepEqual(kinds(fs), ['warn:drift@intro', 'error:drift@body']);
  assert.match(fs[0].msg, /0\.40 s early/);
  // Estimated timing is not judged, only noted.
  const est: Plan = {...plan, scenes: plan.scenes.map((x) => ({...x, timing: 'estimated' as const}))};
  assert.deepEqual(kinds(run(captions, {srt: toSrt(est), speech}, {plan: est})), ['info:estimated']);
});

test('qa text: off frame, clipped, outside safe area (long and Shorts), overlap; one finding per text per scene', () => {
  const sample = (items: {text: string; box: [number, number, number, number]; clip?: [number, number, number, number]; overflow?: boolean}[], frame = 60) => ({scene: 'intro', frame, time: frame / fps, width: 1920, height: 1080, items, still: `frames/intro-${frame}.jpg`});
  const fs = run(text, {text: [
    sample([
      {text: 'fine', box: [800, 500, 300, 80]},
      {text: 'too wide', box: [-40, 300, 2000, 100]},
      {text: 'cut', box: [100, 200, 500, 60], clip: [100, 200, 400, 60]},
      {text: 'edge', box: [20, 900, 300, 60]},
      {text: 'A label', box: [1000, 600, 300, 60]},
      {text: 'B label', box: [1050, 610, 300, 60]},
      {text: 'spill', box: [600, 400, 200, 60], overflow: true},
    ]),
    sample([{text: 'too wide', box: [-40, 300, 2000, 100]}], 80),
  ]});
  assert.deepEqual(kinds(fs).sort(), ['error:clipped@intro', 'error:off-frame@intro', 'warn:overflow@intro', 'warn:overlap@intro', 'warn:safe-area@intro'].sort());
  const off = fs.find((f) => f.id.includes('off-frame'))!;
  assert.equal(off.frame, 'frames/intro-60.jpg');
  assert.deepEqual(off.box, [-0.021, 0.278, 1.042, 0.093]);
  // A caption low in a vertical frame is fine long-form but sits under the Shorts title block.
  const low = {scene: 'intro', frame: 60, time: 2, width: 1080, height: 1920, items: [{text: 'caption', box: [200, 1500, 600, 90] as [number, number, number, number]}]};
  assert.deepEqual(run(text, {text: [low]}), []);
  assert.deepEqual(kinds(run(text, {text: [low]}, {profile: 'short'})), ['warn:safe-area@intro']);
});

test('qa report: counts, scene rollup, skips, crash safety, summary', () => {
  const crash = {id: 'boom', title: 'Boom', needs: [], run: () => { throw new Error('bad'); }};
  const r = runChecks([...CHECKS, crash], {probe: {...goodProbe, audio: undefined}}, ctx(), {file: 'x.mp4', slug: 'x', lang: 'en', skip: {captions: 'off'}});
  assert.equal(r.ok, false);
  assert.deepEqual(r.counts, {error: 1, warn: 0, info: 0});
  assert.equal(r.checks.find((c) => c.id === 'captions')!.status, 'skipped');
  assert.match(r.checks.find((c) => c.id === 'boom')!.note!, /crashed: bad/);
  assert.equal(r.checks.find((c) => c.id === 'text')!.status, 'skipped'); // not measured
  assert.deepEqual(r.scenes.map((s) => [s.id, s.time, s.end]), [['intro', 0, 3], ['body', 3, 8]]);
  const bare = runChecks(CHECKS, {probe: goodProbe}, ctx({plan: undefined}), {file: 'x.mp4'});
  assert.equal(bare.ok, true);
  assert.equal(bare.checks.find((c) => c.id === 'freshness')!.note, 'needs a storyboard');
  assert.match(formatReport(r), /FAIL {2}1 error[\s\S]*no audio stream/);
});

test('qa text sampling: settled end first, markers spread, inside the scene', () => {
  const s = {...plan.scenes[1], markers: {a: 10, b: 40, c: 70, d: 100, e: 130}};
  const f = sampleFrames(s, 4);
  assert.equal(f.length, 4);
  assert.ok(f.every((x) => x >= s.from && x < s.from + s.durationInFrames));
  assert.ok(f.includes(s.from + s.durationInFrames - 7));
});

test('qa studio panel: shows run actions, then per-language results and stills', async () => {
  const {mkdtempSync, mkdirSync, writeFileSync, rmSync} = await import('node:fs');
  const {tmpdir} = await import('node:os');
  const {join} = await import('node:path');
  const {qa} = await import('../src/qa/panel');
  const root = mkdtempSync(join(tmpdir(), 'vp-qa-ext-'));
  const c = Channel.parse({version: 1, name: 'T', languages: ['en', 'te']});
  const ctxp = {root, channel: c, channelId: 't', slug: 'demo', platform: root};
  let v = await qa.view('qa', ctxp);
  assert.deepEqual(v.sections.map((s) => s.kind), ['alert', 'actions']);
  const r = runChecks(CHECKS, {probe: {...goodProbe, audio: undefined}, text: [{scene: 'intro', frame: 60, time: 2, width: 1920, height: 1080, items: [{text: 'x', box: [-50, 10, 400, 50]}], still: 'frames/intro-60.jpg'}]}, ctx(), {file: 'x.mp4', slug: 'demo', lang: 'en'});
  mkdirSync(join(root, 'out/demo/en'), {recursive: true});
  writeFileSync(join(root, 'out/demo/en/qa.json'), JSON.stringify(r));
  v = await qa.view('qa', ctxp);
  assert.deepEqual(v.sections.map((s) => s.kind), ['actions', 'stats', 'alert', 'table', 'files', 'files']);
  const table = v.sections.find((s) => s.kind === 'table') as {rows: Record<string, unknown>[]};
  assert.deepEqual(table.rows.map((x) => x.severity), ['Error', 'Error']);
  rmSync(root, {recursive: true, force: true});
});
