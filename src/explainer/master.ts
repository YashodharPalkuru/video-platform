/**
 * Every final build leaves at YouTube's loudness: `vp master` on the built file, in place, so the file the studio shows,
 * cuts Shorts from and uploads is the levelled one. A build never fails over it: without ffmpeg's answer (or with no
 * sound at all) the file stays as built and the log says so.
 */
import {spawnSync} from 'node:child_process';
import {existsSync, renameSync, rmSync} from 'node:fs';

export const masterInPlace = (file: string, vp: string): string => {
  const tmp = file.replace(/(\.\w+)$/, '.levelling$1'), old = file.replace(/(\.\w+)$/, '.master$1');
  const r = spawnSync(process.execPath, [vp, 'master', file, tmp], {encoding: 'utf8'});
  // One made by hand from the build before this one: `vp qa` and `vp publish` would take it over the new video.
  rmSync(old, {force: true});
  const out = r.stdout?.match(/^out: (-?[\d.]+) LUFS/m)?.[1];
  if (r.status === 0 && out && existsSync(tmp)) { renameSync(tmp, file); return `loudness: ${out} LUFS (YouTube's level)`; }
  rmSync(tmp, {force: true});
  return `loudness not levelled: ${(r.stderr || r.stdout || r.error?.message || 'no sound').trim().split('\n').at(-1)?.slice(0, 200)}`;
};
