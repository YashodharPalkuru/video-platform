/** The Images board. */
import {existsSync, readdirSync, readFileSync} from 'node:fs';
import {basename, join} from 'node:path';
import type {BoardLayer, BoardShot, ImagesBoard} from '../../src/studio/api-types';
import type {Ctx} from '../studio-chat';
import {at, files, readJson} from './files';
import {tools} from './jobs';

/**
 * The image review board: shots in order; each with its painted picture (and reveal), a 3D scene's first frame, and the
 * photos its overlay functions in overlays.py name (any quoted word that is a file's name under photos/ or images/).
 */
export const imagesBoard = (c: Ctx): ImagesBoard => {
  const f = files(c.root, c.ch, c.slug), vdir = at(c.root, f.dir);
  const shots: {id: string; line: string; picture?: string; image?: string; reveal?: {image: string}; scene?: string; overlay?: string | string[]}[] = readJson(at(c.root, f.shots))?.shots ?? [];
  const jobs = tools.list(c.root, c.ch, c.slug);
  const files_ = (d: string): string[] => { try { return readdirSync(join(vdir, d), {recursive: true, encoding: 'utf8'}).filter((x) => /\.(png|jpe?g|webp)$/i.test(x) && !x.split(/[\\/]/).some((p) => p.startsWith('.'))).map((x) => `${d}/${x.replace(/\\/g, '/')}`); } catch { return []; } };
  const byStem = new Map<string, string>();
  for (const p of [...files_('photos'), ...files_('images')]) { const stem = basename(p).replace(/\.[^.]+$/, ''); if (!byStem.has(stem)) byStem.set(stem, p); }
  const old = files_('images/.old').concat((() => { try { return readdirSync(join(vdir, 'images', '.old')).map((x) => `images/.old/${x}`); } catch { return []; } })());
  let src = '';
  try { src = readFileSync(join(vdir, 'overlays.py'), 'utf8'); } catch { /* none */ }
  const body = (fn: string) => { const m = src.match(new RegExp(`^def ${fn}\\b[\\s\\S]*?(?=^\\S)`, 'm')) ?? src.match(new RegExp(`^def ${fn}\\b.*$`, 'm')); return m?.[0] ?? ''; };
  const users = new Map<string, string[]>();
  for (const s of shots) for (const p of [s.image, s.reveal?.image]) if (p) users.set(p, [...(users.get(p) ?? []), s.id]);
  const firstFrame = (id: string) => { const d = `scenes/${id}`; try { const x = readdirSync(join(vdir, d)).filter((y) => y.endsWith('.png')).sort(); return x.length ? `${f.dir}/${d}/${x[Math.floor(x.length / 2)]}` : undefined; } catch { return undefined; } };
  const painted = (p?: string) => !!p && p !== 'grid' && !p.startsWith('#');
  const layer = (kind: 'picture' | 'reveal', p: string, id: string): BoardLayer => {
    const stem = basename(p).replace(/\.[^.]+$/, '');
    const j = [...jobs].reverse().find((x) => x.label === `Repaint ${p}`);
    return {kind, image: p, label: kind === 'picture' ? 'Picture' : 'Reveal (dissolves in)', paintable: true, ...(existsSync(join(vdir, p)) ? {path: `${f.dir}/${p}`} : {}),
      ...((users.get(p) ?? []).length > 1 ? {alsoIn: users.get(p)!.filter((x) => x !== id)} : {}),
      ...(old.some((o) => basename(o).startsWith(`${stem}-`)) ? {earlier: [...new Set(old.filter((o) => basename(o).startsWith(`${stem}-`)))].sort().reverse().map((o) => `${f.dir}/${o}`)} : {}),
      ...(j ? {job: {id: j.id, status: j.status}} : {})};
  };
  const board = shots.map((s, i): BoardShot => {
    const layers: BoardLayer[] = [];
    if (painted(s.image)) layers.push(layer('picture', s.image!, s.id));
    if (s.reveal && painted(s.reveal.image)) layers.push(layer('reveal', s.reveal.image, s.id));
    const scenes = [s.scene, ...[s.overlay ?? []].flat().filter((o) => o.startsWith('scene_')).map((o) => o.slice(6).replace(/_/g, '-'))].filter((x): x is string => !!x);
    for (const id of [...new Set(scenes)]) { const fr = firstFrame(id) ?? firstFrame(id.replace(/-/g, '_')); layers.push({kind: 'scene', label: `3D scene ${id}`, paintable: false, ...(fr ? {path: fr} : {})}); }
    const named = new Set<string>();
    for (const o of [s.overlay ?? []].flat()) for (const m of body(o).matchAll(/['"]([\w.-]{2,60})['"]/g)) if (byStem.has(m[1]) && !named.has(m[1])) { named.add(m[1]); layers.push({kind: 'photo', label: m[1], paintable: false, path: `${f.dir}/${byStem.get(m[1])}`}); }
    const pv = `${f.previews}/${s.id}.jpg`;
    return {id: s.id, n: i + 1, line: s.line, ...(s.picture ? {picture: s.picture} : {}), ...(existsSync(at(c.root, pv)) ? {preview: pv} : {}), layers};
  });
  const all = board.flatMap((b) => b.layers.filter((l) => l.paintable));
  const pj = [...jobs].reverse().find((x) => x.label === 'Shot previews');
  return {approved: !!readJson(at(c.root, f.picks))?.images, ready: all.length > 0 && all.every((l) => l.path), ...(pj ? {previews: {id: pj.id, status: pj.status}} : {}), shots: board};
};
