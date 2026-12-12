/**
 * Master a rendered video (or level a stem) with ffmpeg two-pass loudnorm (EBU R128). Targets: src/audio/mix.ts LEVELS.
 *   vp master in.mp4 [out.mp4]          -14 LUFS, -1 dBTP, LRA 11; video stream copied, moov first (Fast Start)
 *   vp master --stem voice.wav [out]    -16 LUFS stem (TTS / mic before rendering)
 *   vp master --check in.mp4            measure only; exit 1 if off target (±1 LU, TP > -1)
 */
// Pass 1 measures (ffmpeg loudnorm, EBU R128); pass 2 applies one linear gain, plus a true-peak limiter only if needed.
import { spawnSync } from 'node:child_process';
import {basename, extname, dirname, join} from 'node:path';
import {LEVELS} from '../src/audio/mix';

const args = process.argv.slice(2);
const stem = args.includes('--stem'), check = args.includes('--check');
const [input, outArg] = args.filter((a) => !a.startsWith('--'));
if (!input) { console.error('usage: vp master [--stem|--check] <in> [out]'); process.exit(2); }
const M = LEVELS.master;
const T = {I: stem ? LEVELS.voiceStemLufs : M.lufs, TP: M.truePeak, LRA: M.lra};

function measure(file: string, t = T): Record<string, string> {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-vn', '-af', `loudnorm=I=${t.I}:TP=${t.TP}:LRA=${t.LRA}:print_format=json`, '-f', 'null', '-'], { encoding: 'utf8' });
  const m = r.stderr.match(/\{[\s\S]*?\}/g);
  if (!m) throw new Error(`loudnorm measure failed for ${file}\n${r.stderr.slice(-800)}`);
  return JSON.parse(m[m.length - 1]);
}

const m1 = measure(input);
console.log(`in:  ${m1.input_i} LUFS, TP ${m1.input_tp} dBTP, LRA ${m1.input_lra} LU`);
if (check) {
  const ok = Math.abs(Number(m1.input_i) - T.I) <= 1 && Number(m1.input_tp) <= T.TP + 0.05;
  console.log(ok ? `ok: within target ${T.I} LUFS ±1, TP <= ${T.TP}` : `OFF TARGET: want ${T.I} LUFS ±1, TP <= ${T.TP}`);
  process.exit(ok ? 0 : 1);
}
const ext = extname(input);
const out = outArg || join(dirname(input), `${basename(input, ext)}.${stem ? 'stem' : 'master'}${ext}`);
const isVideo = /\.(mp4|mov|mkv|webm)$/i.test(input);
const codec = isVideo ? ['-c:v', 'copy', '-c:a', 'aac', '-b:a', '320k', '-movflags', '+faststart'] : /\.wav$/i.test(out) ? ['-c:a', 'pcm_s24le'] : ['-c:a', 'aac', '-b:a', '320k'];
// Linear gain to the target. If that would push true peak past the ceiling, a 4x-oversampled limiter catches
// only those peaks (a few dB on transients) instead of loudnorm's dynamic mode, which rides the whole mix.
// Ceiling sits 1 dB under the target TP: AAC encoding adds ~0.3-0.8 dB of inter-sample overshoot.
const gain = T.I - Number(m1.input_i);
const ceil = T.TP - 1;
const needLimit = Number(m1.input_tp) + gain > ceil;
const filter = needLimit
  ? `aresample=192000,volume=${gain.toFixed(2)}dB,alimiter=limit=${Math.pow(10, ceil / 20).toFixed(4)}:attack=5:release=60:level=disabled,aresample=48000`
  : `volume=${gain.toFixed(2)}dB`;
const run = (f: string, dst: string) => { const r = spawnSync('ffmpeg', ['-y', '-hide_banner', '-nostats', '-i', input, '-af', f, '-ar', '48000', ...codec, dst], { encoding: 'utf8' }); if (r.status !== 0) { console.error(r.stderr.slice(-1500)); process.exit(r.status ?? 1); } };
run(filter, out);
console.log(`mode: ${needLimit ? `gain ${gain.toFixed(2)} dB + true-peak limiter at ${ceil} dBTP` : `linear gain ${gain.toFixed(2)} dB`}`);
// Limiting lowers loudness slightly; one corrective pass brings it back within 0.3 LU.
let m2 = measure(out);
const miss = T.I - Number(m2.input_i);
if (needLimit && Math.abs(miss) > 0.3) {
  const g2 = gain + miss;
  run(`aresample=192000,volume=${g2.toFixed(2)}dB,alimiter=limit=${Math.pow(10, ceil / 20).toFixed(4)}:attack=5:release=60:level=disabled,aresample=48000`, out);
  console.log(`corrected gain ${g2.toFixed(2)} dB`);
}
m2 = measure(out);
console.log(`out: ${m2.input_i} LUFS, TP ${m2.input_tp} dBTP, LRA ${m2.input_lra} LU -> ${out}`);
