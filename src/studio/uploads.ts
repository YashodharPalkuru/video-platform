/**
 * Files the owner attaches in the chat: a recording, pictures, a document. The browser sends the raw bytes; they wait in
 * <out>/studio/uploads/<id>/ until the message goes, then move into the video's uploads/ folder, where the lead reads them.
 * Both places stay on this computer: out/ is ignored by git, uploads/ gets its own .gitignore, and the store skips it.
 */
import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {basename, extname, join} from 'node:path';
import {pipeline} from 'node:stream/promises';
import {Transform, type Readable} from 'node:stream';
import {freeSpace} from '../archive/archive';
import type {ChatFile, Upload} from './api-types';
import {gb, RESERVE} from './disk';

export const MAX_FILE = 4e9;
/** Files on one message. */
export const MAX_FILES = 10;
/** A file never sent is removed after this long. */
const STALE_MS = 2 * 24 * 3600_000;
/** What the lead can work with. No svg or html: the studio serves these files, and a page could run its script. */
const KINDS: Record<ChatFile['kind'], string[]> = {
  video: ['mp4', 'mov', 'm4v', 'webm', 'mkv'],
  audio: ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'opus', 'flac'],
  image: ['png', 'jpg', 'jpeg', 'webp', 'gif'],
  document: ['pdf', 'txt', 'md', 'csv', 'tsv', 'srt', 'json', 'docx'],
};
export const kindOfFile = (name: string) => { const e = extname(name).slice(1).toLowerCase(); return (Object.keys(KINDS) as ChatFile['kind'][]).find((k) => KINDS[k].includes(e)); };

/** A name that is safe as a file and in a command, and still reads as the owner's (Telugu and Hindi letters stay). */
export const safeName = (name: string) => {
  const b = basename(name.replace(/\\/g, '/')).normalize('NFC'), e = extname(b);
  const stem = b.slice(0, b.length - e.length).replace(/[^\p{L}\p{M}\p{N}._-]+/gu, '-').replace(/^[-.]+|[-.]+$/g, '');
  return `${[...stem].slice(0, 60).join('') || 'file'}${e.toLowerCase()}`;
};
const refuse = (code: number, message: string) => Object.assign(new Error(message), {code});
const ID = /^[a-f0-9]{16}$/;

type Meta = Pick<ChatFile, 'seconds' | 'width' | 'height' | 'sound'>;
/** Length, size and sound of a video or recording. Nothing when ffprobe is missing or cannot read it. */
export const probe = (file: string) => new Promise<Meta>((ok) => {
  const p = spawn('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type,width,height:stream_side_data=rotation:stream_disposition=attached_pic', '-of', 'json', file], {stdio: ['ignore', 'pipe', 'ignore'], timeout: 30_000});
  let out = '';
  p.stdout.on('data', (b) => { out += b; });
  p.on('error', () => ok({}));
  p.on('close', () => {
    try {
      type Stream = {codec_type?: string; width?: number; height?: number; side_data_list?: {rotation?: number}[]; disposition?: {attached_pic?: number}};
      const j = JSON.parse(out) as {format?: {duration?: string}; streams?: Stream[]};
      const v = j.streams?.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic), secs = Number(j.format?.duration);
      // A phone held upright records sideways with a rotation mark.
      const turned = Math.abs(v?.side_data_list?.find((d) => d.rotation)?.rotation ?? 0) % 180 === 90;
      ok({...(secs > 0 ? {seconds: Math.round(secs * 10) / 10} : {}), ...(v?.width && v.height ? {width: turned ? v.height : v.width, height: turned ? v.width : v.height} : {}), sound: !!j.streams?.some((s) => s.codec_type === 'audio')});
    } catch { ok({}); }
  });
});

const clean = (dir: string, now = Date.now()) => {
  for (const id of existsSync(dir) ? readdirSync(dir) : []) { const d = join(dir, id); try { if (ID.test(id) && now - statSync(d).mtimeMs > STALE_MS) rmSync(d, {recursive: true, force: true}); } catch { /* gone */ } }
};

/** Take one file in from the browser. Throws with a `code` (HTTP status) and a message for the owner. */
export const receive = async (dir: string, name: string, body: Readable, size?: number): Promise<Upload> => {
  const kind = kindOfFile(name), said = safeName(name);
  if (!kind) throw refuse(400, `${basename(name)} cannot be used here. Send a video, a sound, a picture (png, jpg, webp, gif) or a document (pdf, docx, txt, md, csv, srt).`);
  if ((size ?? 0) > MAX_FILE) throw refuse(413, `${said} is over ${gb(MAX_FILE)}`);
  mkdirSync(dir, {recursive: true});
  clean(dir);
  const free = freeSpace(dir)?.free;
  if (size && free !== undefined && free - size < RESERVE) throw refuse(507, `Not enough space on the studio computer: ${said} is ${gb(size)}, and only ${gb(free)} is free (the studio keeps ${gb(RESERVE)} spare).`);
  const id = randomBytes(8).toString('hex'), at = join(dir, id), file = join(at, said);
  mkdirSync(at);
  let n = 0;
  const count = new Transform({transform(c: Buffer, _e, next) { n += c.length; next(n > MAX_FILE ? refuse(413, `${said} is over ${gb(MAX_FILE)}`) : null, c); }});
  try {
    await pipeline(body, count, createWriteStream(file));
    if (!n) throw refuse(400, `${said} is empty`);
    if (size !== undefined && n !== size) throw refuse(400, `${said} did not arrive whole`);
  } catch (e) { rmSync(at, {recursive: true, force: true}); throw e; }
  const up: Upload = {id, name: said, kind, bytes: n, ...(kind === 'video' || kind === 'audio' ? await probe(file) : {})};
  writeFileSync(join(at, '.upload.json'), JSON.stringify(up));
  return up;
};

export const forget = (dir: string, id: string) => { if (ID.test(id)) rmSync(join(dir, id), {recursive: true, force: true}); };

const free = (dir: string, name: string) => {
  const e = extname(name), stem = name.slice(0, name.length - e.length);
  for (let i = 1; ; i++) { const n = i === 1 ? name : `${stem}-${i}${e}`; if (!existsSync(join(dir, n))) return n; }
};
/** The message goes: its files move into the video. All or none: a missing one stops it before any has moved. */
export const attach = (dir: string, ids: string[], vdir: string): ChatFile[] => {
  if (ids.length > MAX_FILES) throw refuse(400, `at most ${MAX_FILES} files on one message`);
  const ups = [...new Set(ids)].map((id): Upload => {
    try { if (ID.test(id)) return JSON.parse(readFileSync(join(dir, id, '.upload.json'), 'utf8')); } catch { /* gone */ }
    throw refuse(400, 'an attached file is not there any more: attach it again');
  });
  if (!ups.length) return [];
  const to = join(vdir, 'uploads');
  mkdirSync(to, {recursive: true});
  writeFileSync(join(to, '.gitignore'), '*\n');
  return ups.map(({id, ...u}) => {
    const name = free(to, u.name);
    renameSync(join(dir, id, u.name), join(to, name));
    forget(dir, id);
    return {...u, name, path: `uploads/${name}`};
  });
};
/** The message could not go after all: its files wait again under the same ids. */
export const giveBack = (dir: string, ids: string[], vdir: string, files: ChatFile[]) => [...new Set(ids)].forEach((id, i) => {
  const {path, ...u} = files[i];
  mkdirSync(join(dir, id), {recursive: true});
  renameSync(join(vdir, path), join(dir, id, u.name));
  writeFileSync(join(dir, id, '.upload.json'), JSON.stringify({...u, id}));
});
/** A message taken back before it was sent takes its files with it. */
export const detach = (vdir: string, files: ChatFile[]) => { for (const f of files) rmSync(join(vdir, 'uploads', basename(f.path)), {force: true}); };
