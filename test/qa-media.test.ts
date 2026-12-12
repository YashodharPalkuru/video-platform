// vp qa measurements on real files made with ffmpeg (skipped when ffmpeg is missing): probe, flat frames,
// loudness, speech in a voice file, and the whole judge on top.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {loudness, moovFirst, pixels, probe, speechSegments} from '../cli/qa-measure';
import {Channel} from '../src/schema/channel';
import {CHECKS, runChecks} from '../src/qa';

const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
const dir = mkdtempSync(join(tmpdir(), 'vp-qa-'));
const ff = (...a: string[]) => { const r = spawnSync('ffmpeg', ['-y', '-v', 'error', ...a], {encoding: 'utf8'}); if (r.status !== 0) throw new Error(r.stderr); };
const ch = Channel.parse({version: 1, name: 'T'});

test.after(() => rmSync(dir, {recursive: true, force: true}));

test('qa media: 1 s black then a test pattern, a quiet tone; spec, blank, loudness measured', {skip: !hasFfmpeg && 'ffmpeg not installed'}, () => {
  const f = join(dir, 'v.mp4');
  ff('-f', 'lavfi', '-i', 'color=c=black:s=640x360:r=30:d=1', '-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=30:d=2', '-f', 'lavfi', '-i', 'sine=f=440:d=3:sample_rate=48000',
    '-filter_complex', '[0:v][1:v]concat=n=2:v=1[v];[2:a]volume=-12dB,aformat=channel_layouts=stereo[a]', '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-movflags', '+faststart', f);
  const p = probe(f);
  assert.equal(p.video?.width, 640);
  assert.equal(p.audio?.sampleRate, 48000);
  assert.equal(p.moovFirst, true);
  const px = pixels(f);
  assert.ok(px.length >= 14 && px.length <= 16, `${px.length} samples`);
  assert.ok(px.slice(0, 5).every((s) => s.spread <= 6 && s.luma < 24), 'first second is flat black');
  assert.ok(px.slice(6).every((s) => s.spread > 6), 'test pattern is not flat');
  const l = loudness(f);
  assert.ok(l.integrated < -14 && l.integrated > -40, `integrated ${l.integrated}`);
  assert.ok(l.series.length >= 25, `${l.series.length} momentary values`);
  const r = runChecks(CHECKS, {probe: p, pixels: px, loudness: l}, {profile: 'long', mode: 'final', qa: ch.qa, standard: ch.standard, master: {lufs: -14, truePeak: -1}}, {file: f});
  const ids = r.findings.map((x) => x.id);
  assert.ok(ids.includes('blank:black:video:0-00-0'), ids.join(' '));
  assert.ok(ids.includes('spec:resolution:video'), ids.join(' '));
  assert.ok(ids.includes('loudness:integrated:video'), ids.join(' '));
  assert.equal(r.ok, false);
});

test('qa media: moov at the end is detected', {skip: !hasFfmpeg && 'ffmpeg not installed'}, () => {
  const f = join(dir, 'late-moov.mp4');
  ff('-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=30:d=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', f);
  assert.equal(moovFirst(f), false);
});

test('qa media: speech segments of a voice file (two bursts with a 0.5 s pause)', {skip: !hasFfmpeg && 'ffmpeg not installed'}, () => {
  const f = join(dir, 'voice.wav');
  ff('-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=mono:d=0.3', '-f', 'lavfi', '-i', 'sine=f=300:d=0.8:sample_rate=48000', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=mono:d=0.5', '-f', 'lavfi', '-i', 'sine=f=300:d=0.6:sample_rate=48000',
    '-filter_complex', '[0:a][1:a][2:a][3:a]concat=n=4:v=0:a=1', f);
  const s = speechSegments(f);
  assert.equal(s.length, 2, JSON.stringify(s));
  assert.ok(Math.abs(s[0][0] - 0.3) < 0.05 && Math.abs(s[1][0] - 1.6) < 0.05, JSON.stringify(s));
});
