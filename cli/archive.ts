/**
 * vp archive                       this channel's videos: size on this computer, archived or not
 * vp archive <slug> [--to <dir>] [--dry-run]
 *                                  move the video's renders (what git ignores; out/<slug>) to the drive, checked;
 *                                  music and voice stay here and get a copy there. --to defaults to Settings › This computer.
 * vp archive restore <slug>        copy the moved files back from the drive (it keeps its copy)
 * See src/archive/archive.ts.
 */
import {existsSync, readdirSync, statSync} from 'node:fs';
import {basename, join} from 'node:path';
import {loadChannel} from './channel';
import {archiveNote, archiveVideo, planArchive, restoreVideo} from '../src/archive/archive';
import {readConfig} from '../src/studio/workspaces';

const argv = process.argv.slice(2);
const arg = (k: string) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : undefined; };
const pos = argv.filter((a, i) => !a.startsWith('--') && !(i > 0 && argv[i - 1].startsWith('--') && argv[i - 1] !== '--dry-run'));
const die = (m: string): never => { console.error(m); process.exit(2); };
const ch = loadChannel();
const root = process.cwd();
const paths = {videos: ch.paths.videos, out: ch.paths.out};
const gb = (b: number) => `${(b / 1e9).toFixed(2)} GB`;
const log = (m: string) => console.log(m);
const [a, b] = pos;

if (!a || a === 'list') {
  const vids = existsSync(paths.videos) ? readdirSync(paths.videos).filter((d) => statSync(join(paths.videos, d)).isDirectory()) : [];
  for (const s of vids) {
    const p = planArchive(root, paths, s), n = archiveNote(root, paths.videos, s);
    console.log(`${s.padEnd(40)} ${gb(p.moveBytes).padStart(10)} can move${n ? ` · archived ${n.at.slice(0, 10)} to ${n.dir}` : ''}`);
  }
} else if (a === 'restore') {
  if (!b) die('usage: vp archive restore <slug>');
  await restoreVideo({root, paths, slug: b!, log});
} else {
  const to = arg('to') ?? readConfig().archive?.dir;
  const p = planArchive(root, paths, a);
  if (argv.includes('--dry-run')) {
    console.log(`${a}: ${p.files.filter((f) => f.move).length} files to move (${gb(p.moveBytes)}), ${p.files.filter((f) => !f.move).length} to copy (${gb(p.copyBytes)})${to ? ` to ${join(to, basename(root), a)}` : ''}`);
  } else {
    if (!to) die('no archive place yet: pick one in the studio (Settings › This computer) or pass --to <dir>');
    await archiveVideo({root, paths, channel: basename(root), slug: a, to: to!, log});
  }
}
