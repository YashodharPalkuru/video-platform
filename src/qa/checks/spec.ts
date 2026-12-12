/**
 * YouTube upload spec (support.google.com/youtube/answer/1722171, read 11 Dec 2026): MP4 with the moov atom first,
 * H.264 progressive High profile 4:2:0, the frame rate it was made at (24-60), AAC-LC or Opus at 48 kHz stereo
 * (384 kbps), 1080p SDR about 8 Mbps (12 at 48-60 fps). YouTube re-encodes everything, so bitrates are advice only.
 * Shorts: vertical, up to 3 minutes.
 */
import {defineCheck, type QaFinding} from '../types';
import {finding} from '../util';

const FPS = [24, 25, 30, 48, 50, 60];
const SHORT_MAX_S = 180;
/** Recommended SDR video bitrate (bits/s) by the frame's short side. */
const recBitrate = (short: number, fps: number) => (short >= 2160 ? 35e6 : short >= 1440 ? 16e6 : short >= 1080 ? 8e6 : short >= 720 ? 5e6 : 2.5e6) * (fps > 30 ? 1.5 : 1);

export const spec = defineCheck({
  id: 'spec',
  title: 'YouTube upload spec',
  needs: ['probe'],
  run: ({probe: p}, ctx) => {
    if (!p) return 'no probe';
    const out: QaFinding[] = [];
    const f = (kind: string, sev: QaFinding['severity'], msg: string, fix?: string) => out.push(finding('spec', kind, sev, {msg, ...(fix ? {fix} : {})}));
    if (!/mp4|mov/.test(p.formatName)) f('container', 'warn', `container is ${p.formatName}, YouTube recommends MP4`);
    if (p.moovFirst === false) f('faststart', 'warn', 'moov atom is at the end (no Fast Start)', 'vp master writes it first; or ffmpeg -c copy -movflags +faststart');
    const v = p.video;
    if (!v) f('no-video', 'error', 'no video stream');
    else {
      if (v.codec !== 'h264') f('vcodec', 'warn', `video codec ${v.codec}, recommended H.264`);
      if (v.pixFmt && !/^yuv420p|^yuvj420p/.test(v.pixFmt)) f('chroma', 'warn', `pixel format ${v.pixFmt}, recommended 4:2:0 (yuv420p)`, 'render with pixelFormat yuv420p');
      if (v.fieldOrder && !/progressive|unknown/.test(v.fieldOrder)) f('interlaced', 'error', `interlaced video (${v.fieldOrder})`, 'deinterlace before upload');
      if (!FPS.some((x) => Math.abs(x - v.fps) < 0.02) && !FPS.some((x) => Math.abs(x / 1.001 - v.fps) < 0.02)) f('fps', 'warn', `${v.fps} fps is unusual; YouTube expects 24, 25, 30, 48, 50 or 60`);
      const vertical = v.height > v.width;
      const ratio = Math.max(v.width, v.height) / Math.min(v.width, v.height);
      if (ctx.profile === 'short' && !vertical) f('orientation', 'error', `a Short must be vertical; this is ${v.width}x${v.height}`);
      if (ctx.profile === 'long' && vertical) f('orientation', 'warn', `vertical ${v.width}x${v.height} in a long-form check`, 'run vp qa --short for Shorts');
      if (Math.abs(ratio - 16 / 9) > 0.02) f('aspect', 'warn', `aspect ${v.width}x${v.height} is not 16:9 / 9:16; YouTube adds bars`);
      const short = Math.min(v.width, v.height);
      if (short < 1080) f('resolution', ctx.mode === 'draft' ? 'info' : 'warn', `${short}p; upload at least 1080p`, ctx.mode === 'draft' ? undefined : 'render without --draft');
      const rec = recBitrate(short, v.fps);
      if (v.bitRate && v.bitRate < rec * 0.5 && ctx.mode === 'final') f('vbitrate', 'info', `video ${(v.bitRate / 1e6).toFixed(1)} Mbps; YouTube suggests about ${(rec / 1e6).toFixed(0)} Mbps (it re-encodes anyway; fine for flat graphics)`);
    }
    if (ctx.profile === 'short' && p.durationS > SHORT_MAX_S) f('short-length', 'error', `${p.durationS.toFixed(1)} s; a Short is at most ${SHORT_MAX_S} s`);
    const a = p.audio;
    if (!a) f('no-audio', 'error', 'no audio stream', 'check the voice files exist under public/ and re-render');
    else {
      if (!/aac|opus/.test(a.codec)) f('acodec', 'warn', `audio codec ${a.codec}, recommended AAC-LC or Opus`);
      if (a.sampleRate !== 48000) f('samplerate', 'warn', `audio ${a.sampleRate / 1000} kHz, recommended 48 kHz`, 'vp master resamples to 48 kHz');
      if (a.channels === 1) f('mono', 'info', 'mono audio; YouTube recommends stereo');
      if (a.channels > 2 && a.channels !== 6) f('channels', 'warn', `${a.channels} audio channels; use stereo or 5.1`);
      const rec = a.channels >= 6 ? 512e3 : a.channels === 2 ? 384e3 : 128e3;
      if (a.bitRate && a.bitRate < rec * 0.45) f('abitrate', 'info', `audio ${Math.round(a.bitRate / 1000)} kbps; YouTube suggests ${rec / 1000} kbps`, 'vp master encodes 320 kbps');
    }
    return out;
  },
});
