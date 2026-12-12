/**
 * Measurements for vp qa, one function each (ffprobe, ffmpeg filters, motion_bench). They only read the file; the
 * checks in src/qa judge. All ffmpeg work is decode-only and runs on small frames or audio, so a 10-minute video
 * takes about a minute.
 */
import {spawnSync} from 'node:child_process';
import {closeSync, existsSync, openSync, readSync} from 'node:fs';
import {join} from 'node:path';
import type {Plan} from '../src/engine/plan';
import type {Loudness, PixelSample, Probe, Speech} from '../src/qa/types';

const run = (cmd: string, args: string[]) => {
  const r = spawnSync(cmd, args, {encoding: 'utf8', maxBuffer: 1 << 28});
  if (r.error) throw new Error(`${cmd} not found: install ffmpeg (brew install ffmpeg / apt install ffmpeg)`);
  if (r.status !== 0) throw new Error(`${cmd} failed: ${(r.stderr || '').trim().split('\n').slice(-2).join(' ')}`);
  return r;
};
const num = (x: unknown) => (x == null || x === 'N/A' ? undefined : Number(x));

/** Top-level MP4 boxes in order, to see whether moov comes before mdat (Fast Start). */
export const moovFirst = (file: string): boolean | undefined => {
  const fd = openSync(file, 'r');
  try {
    const head = Buffer.alloc(16);
    let pos = 0;
    for (let i = 0; i < 64; i++) {
      if (readSync(fd, head, 0, 16, pos) < 8) return undefined;
      const type = head.toString('latin1', 4, 8);
      if (type === 'moov') return true;
      if (type === 'mdat') return false;
      let size = head.readUInt32BE(0);
      if (size === 1) size = Number(head.readBigUInt64BE(8));
      if (size < 8) return undefined;
      pos += size;
    }
    return undefined;
  } finally { closeSync(fd); }
};

export const probe = (file: string): Probe => {
  const j = JSON.parse(run('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file]).stdout);
  const v = j.streams.find((s: any) => s.codec_type === 'video' && !s.disposition?.attached_pic);
  const a = j.streams.find((s: any) => s.codec_type === 'audio');
  const rate = (r: string) => { const [n, d] = String(r).split('/').map(Number); return d ? n / d : n; };
  return {
    formatName: j.format.format_name, durationS: Number(j.format.duration), bitRate: num(j.format.bit_rate),
    moovFirst: /mp4|mov/.test(j.format.format_name) ? moovFirst(file) : undefined,
    ...(v ? {video: {codec: v.codec_name, profile: v.profile, pixFmt: v.pix_fmt, width: v.width, height: v.height, fps: Math.round(rate(v.avg_frame_rate || v.r_frame_rate) * 1000) / 1000, fieldOrder: v.field_order, bitRate: num(v.bit_rate)}} : {}),
    ...(a ? {audio: {codec: a.codec_name, profile: a.profile, channels: a.channels, sampleRate: Number(a.sample_rate), bitRate: num(a.bit_rate)}} : {}),
  };
};

/** Picture statistics 5 times a second on a 160x90 frame: how flat it is and how bright. */
export const pixels = (file: string): PixelSample[] => {
  const r = run('ffmpeg', ['-hide_banner', '-nostats', '-v', 'error', '-i', file, '-an', '-vf', 'fps=5,scale=160:90:flags=area,signalstats,metadata=print:file=-', '-f', 'null', '-']);
  const out: PixelSample[] = [];
  let cur: Record<string, number> = {};
  const push = () => { if (cur.t != null) out.push({t: Math.round(cur.t * 1000) / 1000, spread: Math.max(cur.YMAX - cur.YMIN, cur.UMAX - cur.UMIN, cur.VMAX - cur.VMIN), luma: cur.YAVG}); };
  for (const line of r.stdout.split('\n')) {
    const f = /pts_time:([\d.]+)/.exec(line);
    if (f) { push(); cur = {t: Number(f[1])}; continue; }
    const m = /lavfi\.signalstats\.(YMIN|YMAX|UMIN|UMAX|VMIN|VMAX|YAVG)=([\d.]+)/.exec(line);
    if (m) cur[m[1]] = Number(m[2]);
  }
  push();
  return out;
};

/** EBU R128: integrated, true peak, LRA and the momentary series (every 0.1 s). */
export const loudness = (file: string): Loudness => {
  const r = run('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-vn', '-af', 'ebur128=peak=true:metadata=1,ametadata=print:key=lavfi.r128.M:file=-', '-f', 'null', '-']);
  const series: Loudness['series'] = [];
  let t = 0;
  for (const line of r.stdout.split('\n')) {
    const p = /pts_time:([\d.]+)/.exec(line);
    if (p) { t = Number(p[1]); continue; }
    const m = /lavfi\.r128\.M=(-?[\d.]+|-inf)/.exec(line);
    // M covers the 400 ms before this point; centre it on the window.
    if (m) series.push({t: Math.max(0, Math.round((t - 0.2) * 100) / 100), m: m[1] === '-inf' ? -120 : Number(m[1])});
  }
  const tail = r.stderr.slice(r.stderr.lastIndexOf('Summary:'));
  const val = (re: RegExp) => { const m = re.exec(tail); return m ? (m[1] === '-inf' ? -Infinity : Number(m[1])) : NaN; };
  return {integrated: val(/I:\s*(-?[\d.]+|-inf) LUFS/), lra: val(/LRA:\s*(-?[\d.]+) LU/), truePeak: val(/Peak:\s*(-?[\d.]+|-inf) dBFS/), series};
};

/** Where speech is in a voice file: the gaps between ffmpeg silencedetect silences. */
export const speechSegments = (file: string, noiseDb = -45, minSilenceS = 0.15): [number, number][] => {
  const r = run('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-af', `silencedetect=noise=${noiseDb}dB:d=${minSilenceS}`, '-f', 'null', '-']);
  const dur = Number(/Duration: (\d+):(\d+):([\d.]+)/.exec(r.stderr)?.slice(1).reduce((s, x, i) => s + Number(x) * [3600, 60, 1][i], 0) ?? 0);
  const starts = [...r.stderr.matchAll(/silence_start: (-?[\d.]+)/g)].map((m) => Math.max(0, Number(m[1])));
  const ends = [...r.stderr.matchAll(/silence_end: ([\d.]+)/g)].map((m) => Number(m[1]));
  const segs: [number, number][] = [];
  let cursor = 0;
  starts.forEach((s, i) => { if (s > cursor + 0.02) segs.push([cursor, s]); cursor = ends[i] ?? dur; });
  if (dur > cursor + 0.02) segs.push([cursor, dur]);
  return segs.map(([a, b]) => [Math.round(a * 1000) / 1000, Math.round(b * 1000) / 1000]);
};

/** Speech segments of every scene's voice file (files under the channel's public dir). */
export const speech = (plan: Plan, publicDir: string): Speech => {
  const out: Speech = {};
  for (const s of plan.scenes) {
    if (!s.audio) continue;
    const f = join(publicDir, s.audio.src);
    if (existsSync(f)) out[s.id] = {file: s.audio.src, segments: speechSegments(f)};
  }
  return out;
};
