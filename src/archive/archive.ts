/**
 * Archive a finished video to a drive: the big files that can be made again (renders, frames, audit images, the
 * final cut under out/) move off this computer; music and voice stay (they cannot be made again) and get a copy on the
 * drive, so the archive is whole on its own. Every copied file is checked (size and SHA-256) before the original goes.
 *
 *   <drive dir>/<channel id>/<slug>/videos/<slug>/...   the video folder's files, as they were
 *   <drive dir>/<channel id>/<slug>/out/<slug>/...      the renders under the channel's out/
 *   <drive dir>/<channel id>/<slug>/manifest.json       what is there, and which files moved (vs copied)
 *   videos/<slug>/archived.json                          the note left behind: where it went, when, how much
 *
 * "Can be made again" is what git ignores in a git channel (the channel's .gitignore already lists renders), and in a
 * channel without git: scenes/, audit frames, out/. Bring back copies the moved files home again and keeps the drive copy.
 */
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {copyFileSync, createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, rmdirSync, statSync, unlinkSync, utimesSync, writeFileSync} from 'node:fs';
import {dirname, join, relative, sep} from 'node:path';

export type ArchiveFile = {path: string; bytes: number; move: boolean};
export type ArchivePlan = {slug: string; files: ArchiveFile[]; moveBytes: number; copyBytes: number};
export type ArchiveNote = {dir: string; at: string; files: number; bytes: number};
export type Manifest = {slug: string; channel: string; at: string; files: (ArchiveFile & {sha256: string})[]};

/** Kept on this computer whatever git says: they cannot be made again. */
const KEEP = /(^|\/)(voice|music)(\/|$)/;
const NOTE = 'archived.json';

const walk = (root: string, dir: string, out: string[] = []): string[] => {
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir, {withFileTypes: true})) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(root, p, out);
    else if (e.isFile()) out.push(relative(root, p).split(sep).join('/'));
  }
  return out;
};

const isGit = (root: string) => spawnSync('git', ['-C', root, 'rev-parse', '--is-inside-work-tree'], {encoding: 'utf8'}).stdout.trim() === 'true';
/** The files under `dirs` that git ignores (one call, NUL separated). */
const ignored = (root: string, dirs: string[]) => {
  const r = spawnSync('git', ['-C', root, 'ls-files', '-z', '--others', '--ignored', '--exclude-standard', '--', ...dirs], {encoding: 'utf8', maxBuffer: 1 << 28});
  return new Set(r.stdout.split('\0').filter(Boolean));
};

/** What archiving this video would move and copy. `videos` and `out` are the channel's paths (relative to root). */
export function planArchive(root: string, paths: {videos: string; out: string}, slug: string): ArchivePlan {
  const vdir = `${paths.videos}/${slug}`, odir = `${paths.out}/${slug}`;
  const all = [...walk(root, join(root, vdir)), ...walk(root, join(root, odir))].filter((p) => !p.endsWith(`/${NOTE}`) && !p.includes('/__pycache__/'));
  const ign = isGit(root) ? ignored(root, [vdir, odir]) : null;
  const regen = (p: string) => p.startsWith(`${odir}/`) || (ign ? ign.has(p) : /\/(scenes|frames|renders?)\//.test(p));
  const files: ArchiveFile[] = [];
  for (const p of all) {
    const inVideo = p.slice(vdir.length + 1);
    const keep = p.startsWith(`${vdir}/`) && KEEP.test(inVideo);
    if (!keep && !regen(p)) continue;
    files.push({path: p, bytes: statSync(join(root, p)).size, move: !keep});
  }
  // the studio's chat for this video (out/studio/chat/<slug>.json): git ignores it, so the drive gets a copy
  const chatP = `${paths.out}/studio/chat/${slug}.json`;
  if (existsSync(join(root, chatP))) files.push({path: chatP, bytes: statSync(join(root, chatP)).size, move: false});
  return {slug, files, moveBytes: files.filter((f) => f.move).reduce((a, f) => a + f.bytes, 0), copyBytes: files.filter((f) => !f.move).reduce((a, f) => a + f.bytes, 0)};
}

const sha = (f: string) => new Promise<string>((ok, no) => { const h = createHash('sha256'); createReadStream(f).on('data', (d) => h.update(d)).on('end', () => ok(h.digest('hex'))).on('error', no); });

/** Removes empty folders from `dir` up to (not including) `stop`. */
const prune = (dir: string, stop: string) => {
  for (let d = dir; d.startsWith(stop) && d !== stop; d = dirname(d)) { try { if (readdirSync(d).length) break; rmdirSync(d); } catch { break; } }
};

export const archiveNote = (root: string, videos: string, slug: string): ArchiveNote | null => {
  const f = join(root, videos, slug, NOTE);
  try { return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null; } catch { return null; }
};
export const archiveDest = (to: string, channel: string, slug: string) => join(to, channel, slug);

/** Copies, checks, then removes the moved originals. Safe to run again: files already on the drive and matching are not copied twice. */
export async function archiveVideo(o: {root: string; paths: {videos: string; out: string}; channel: string; slug: string; to: string; log?: (m: string) => void}) {
  const log = o.log ?? (() => {});
  if (!existsSync(o.to)) throw new Error(`${o.to} is not there: plug the drive in, or pick another place in Settings › This computer`);
  const plan = planArchive(o.root, o.paths, o.slug);
  const dest = archiveDest(o.to, o.channel, o.slug);
  mkdirSync(dest, {recursive: true});
  const manifest: Manifest = {slug: o.slug, channel: o.channel, at: new Date().toISOString(), files: []};
  // a second archive of the same video keeps what the first moved
  const mf = join(dest, 'manifest.json');
  if (existsSync(mf)) { try { const old: Manifest = JSON.parse(readFileSync(mf, 'utf8')); manifest.files.push(...old.files.filter((f) => f.move && !plan.files.some((p) => p.path === f.path))); } catch { /* new manifest */ } }
  let done = 0, bytes = 0;
  const total = plan.files.length;
  log(`${total} files: ${(plan.moveBytes / 1e9).toFixed(2)} GB to move, ${(plan.copyBytes / 1e6).toFixed(0)} MB of music and voice to copy (they stay here too)`);
  for (const f of plan.files) {
    const src = join(o.root, f.path), dst = join(dest, f.path);
    mkdirSync(dirname(dst), {recursive: true});
    const h = await sha(src);
    if (!(existsSync(dst) && statSync(dst).size === f.bytes && (await sha(dst)) === h)) {
      copyKeepingTime(src, dst);
      if (statSync(dst).size !== f.bytes || (await sha(dst)) !== h) throw new Error(`the copy of ${f.path} does not match: nothing of it was removed. Check the drive and try again.`);
    }
    manifest.files.push({...f, sha256: h});
    if (f.move) { unlinkSync(src); prune(dirname(src), o.root); bytes += f.bytes; }
    if (++done % 500 === 0 || done === total) log(`${done}/${total} files, ${(bytes / 1e9).toFixed(2)} GB freed`);
  }
  writeFileSync(mf, `${JSON.stringify(manifest, null, 1)}\n`);
  const prev = archiveNote(o.root, o.paths.videos, o.slug);
  const note: ArchiveNote = {dir: dest, at: manifest.at, files: manifest.files.filter((f) => f.move).length, bytes: (prev?.bytes ?? 0) + bytes};
  mkdirSync(join(o.root, o.paths.videos, o.slug), {recursive: true});
  writeFileSync(join(o.root, o.paths.videos, o.slug, NOTE), `${JSON.stringify(note, null, 2)}\n`);
  log(`archived to ${dest}: ${(bytes / 1e9).toFixed(2)} GB freed on this computer`);
  return note;
}

/** A copy as old as the original: the studio tells what is out of date from file times. */
function copyKeepingTime(src: string, dst: string) { copyFileSync(src, dst); const t = statSync(src); utimesSync(dst, t.atime, t.mtime); }
/** Copies the moved files back (checked), keeps the drive copy, and removes the note. */
export async function restoreVideo(o: {root: string; paths: {videos: string; out: string}; slug: string; log?: (m: string) => void}) {
  const log = o.log ?? (() => {});
  const note = archiveNote(o.root, o.paths.videos, o.slug);
  if (!note) throw new Error(`${o.slug} is not archived`);
  if (!existsSync(note.dir)) throw new Error(`${note.dir} is not there: plug the drive in first`);
  const m: Manifest = JSON.parse(readFileSync(join(note.dir, 'manifest.json'), 'utf8'));
  const moved = m.files.filter((f) => f.move);
  let done = 0;
  for (const f of moved) {
    const src = join(note.dir, f.path), dst = join(o.root, f.path);
    if (existsSync(dst) && statSync(dst).size === f.bytes) { done++; continue; }
    mkdirSync(dirname(dst), {recursive: true});
    copyKeepingTime(src, dst);
    if ((await sha(dst)) !== f.sha256) throw new Error(`${f.path} came back different from when it was archived: stopped`);
    if (++done % 500 === 0 || done === moved.length) log(`${done}/${moved.length} files back`);
  }
  unlinkSync(join(o.root, o.paths.videos, o.slug, NOTE));
  log(`${o.slug} is back on this computer (the drive keeps its copy)`);
}

/** Drives plugged in (macOS /Volumes, Linux /media/<user> and /run/media/<user>), with their free space. */
export function drives(): {name: string; path: string; free: number; size: number}[] {
  const roots = process.platform === 'darwin' ? ['/Volumes'] : [`/media/${process.env.USER ?? ''}`, `/run/media/${process.env.USER ?? ''}`];
  const out: {name: string; path: string; free: number; size: number}[] = [];
  for (const r of roots) {
    if (!existsSync(r)) continue;
    for (const n of readdirSync(r)) {
      const p = join(r, n);
      if (n === 'Macintosh HD' || n === 'Recovery' || n.startsWith('.')) continue;
      const s = freeSpace(p);
      if (s) out.push({name: n, path: p, ...s});
    }
  }
  return out;
}
export function freeSpace(p: string): {free: number; size: number} | null {
  const r = spawnSync('df', ['-k', p], {encoding: 'utf8', timeout: 5000});
  const l = r.stdout?.trim().split('\n')[1]?.split(/\s+/);
  if (!l || r.status !== 0) return null;
  return {size: Number(l[1]) * 1024, free: Number(l[3]) * 1024};
}
