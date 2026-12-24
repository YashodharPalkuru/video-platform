/** Joins the clips of a repeat-after-me lesson (notes/turns.ts) into one recording: the singer's picture waits on its last frame in the learner's turn, and a soft tanpura runs under it all. */
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {tanpura} from '../notes/drone';
import type {Clip} from '../notes/turns';
import {must} from './host-take';

const DRONE_DB = -21;
export function joinClips(src: string, clips: Clip[], o: {/** Seconds of `src` before the clips' own zero. */ offset: number; sa: number; seen: boolean; out: string}): void {
  const dir = mkdtempSync(join(tmpdir(), 'vp-turns-')), s = (x: number) => x.toFixed(4), total = clips.reduce((a, c) => a + c.to - c.from + c.hold, 0);
  try {
    const drone = join(dir, 'tanpura.wav'), graph = join(dir, 'graph.txt');
    writeFileSync(drone, tanpura(o.sa, total));
    const n = clips.length, copies = (k: string) => clips.map((_, i) => `[${k}${i}]`).join('');
    writeFileSync(graph, [
      `[0:a]aresample=44100,aformat=channel_layouts=mono,asplit=${n}${copies('a')}`,
      ...clips.map((c, i) => { const len = c.to - c.from; return `[a${i}]atrim=${s(o.offset + c.from)}:${s(o.offset + c.to)},asetpts=PTS-STARTPTS,afade=t=in:d=0.03,afade=t=out:st=${s(Math.max(0, len - 0.15))}:d=0.15,apad=whole_dur=${s(len + c.hold)}[x${i}]`; }),
      `${copies('x')}concat=n=${n}:v=0:a=1[voice]`, `[1:a]aresample=44100,volume=${DRONE_DB}dB[low]`, '[voice][low]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95[sound]',
      ...(o.seen ? [`[0:v]fps=30,format=yuv420p,split=${n}${copies('v')}`,
        ...clips.map((c, i) => `[v${i}]trim=${s(o.offset + c.from)}:${s(o.offset + c.to)},setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop_duration=${s(c.hold)}[y${i}]`),
        `${copies('y')}concat=n=${n}:v=1:a=0[picture]`] : []),
    ].join(';\n'));
    must('ffmpeg', ['-v', 'error', '-y', '-i', src, '-i', drone, '-filter_complex_script', graph, ...(o.seen ? ['-map', '[picture]', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17'] : []),
      '-map', '[sound]', '-c:a', 'aac', '-b:a', '256k', '-t', s(total), '-f', 'mp4', o.out], 'could not put the learner\'s turns in');
  } finally { rmSync(dir, {recursive: true, force: true}); }
}
