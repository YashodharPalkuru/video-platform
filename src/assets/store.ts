/**
 * The channel's asset folder (channel.yaml `assets.dir`, default assets/):
 *   drafts/<name>.svg + drafts/<name>.json   work in progress (written by the writer, checked by `vp asset check`)
 *   icons/<name>.svg + icons/<name>.json      saved: normalised SVG + metadata (licence, description, hash)
 *   diagrams/<name>.svg + diagrams/<name>.json
 *   index.json                                every saved asset as kit parts, generated: channels pass it to video-core registerIcons()
 */
import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {checkSvg, type CheckResult} from './check';
import {partsToSvg} from './parts';
import {KINDS, styleFor, type AssetKind, type AssetsConfig} from './style';

export const NAME = /^[a-z][a-zA-Z0-9]{1,39}$/;
export const LICENCE = 'Own work: drawn for this channel (no third-party artwork traced or copied).';

export type AssetMeta = {
  name: string; kind: AssetKind; title: string; description: string; tags: string[]; category?: string;
  licence: string; source: 'generated' | 'hand-drawn'; author: string;
  createdAt: string; updatedAt: string; sha256: string; parts: number; box: [number, number];
};
export type DraftMeta = Pick<AssetMeta, 'name' | 'kind' | 'description' | 'tags' | 'category'> & {title?: string; author?: string; source?: AssetMeta['source']};
export type IndexEntry = {kind: AssetKind; cat?: string; box: [number, number]; parts: string[]};

const json = <T>(f: string): T => JSON.parse(readFileSync(f, 'utf8')) as T;
const write = (f: string, v: unknown) => writeFileSync(f, `${JSON.stringify(v, null, 2)}\n`);

export class AssetStore {
  constructor(readonly root: string, readonly cfg: AssetsConfig, readonly now = () => new Date().toISOString()) {}
  dir = (kind: AssetKind) => join(this.root, `${kind}s`);
  get drafts() { return join(this.root, 'drafts'); }
  get indexFile() { return join(this.root, 'index.json'); }

  /** Saved assets, every kind. */
  list(): AssetMeta[] {
    return KINDS.flatMap((k) => (existsSync(this.dir(k)) ? readdirSync(this.dir(k)).filter((f) => f.endsWith('.json')).sort().map((f) => json<AssetMeta>(join(this.dir(k), f))) : []));
  }
  listDrafts(): DraftMeta[] {
    return existsSync(this.drafts) ? readdirSync(this.drafts).filter((f) => f.endsWith('.json')).sort().map((f) => json<DraftMeta>(join(this.drafts, f))) : [];
  }
  find(name: string): {meta: AssetMeta; svg: string} | null {
    for (const k of KINDS) {
      const f = join(this.dir(k), `${name}.json`);
      if (existsSync(f)) return {meta: json<AssetMeta>(f), svg: readFileSync(join(this.dir(k), `${name}.svg`), 'utf8')};
    }
    return null;
  }

  /** Start a draft: metadata + an empty canvas with the right viewBox. Never overwrites. */
  newDraft(d: DraftMeta): {svg: string; meta: string} {
    if (!NAME.test(d.name)) throw new Error(`name "${d.name}" must be camelCase letters and digits, 2-40 long (like the kit: solarPanel)`);
    if (this.find(d.name)) throw new Error(`"${d.name}" is already saved; pick another name or delete ${this.dir(this.find(d.name)!.meta.kind)}/${d.name}.*`);
    mkdirSync(this.drafts, {recursive: true});
    const svg = join(this.drafts, `${d.name}.svg`), meta = join(this.drafts, `${d.name}.json`);
    if (existsSync(svg) || existsSync(meta)) throw new Error(`draft ${d.name} exists: edit ${svg}`);
    const s = styleFor(d.kind, this.cfg);
    write(meta, d);
    writeFileSync(svg, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${s.box[0]} ${s.box[1]}" fill="none" stroke="currentColor" stroke-width="${s.stroke}" stroke-linecap="round" stroke-linejoin="round">\n  <title>${d.title ?? d.name}</title>\n  <!-- ${d.description.replace(/--/g, '-')} -->\n</svg>\n`);
    return {svg, meta};
  }

  draft(name: string): {meta: DraftMeta; svg: string; file: string} {
    const file = join(this.drafts, `${name}.svg`);
    if (!existsSync(file)) throw new Error(`no draft ${name} (${file}); start one with vp asset new ${name} --desc "..."`);
    const mf = join(this.drafts, `${name}.json`);
    return {meta: existsSync(mf) ? json<DraftMeta>(mf) : {name, kind: 'icon', description: '', tags: []}, svg: readFileSync(file, 'utf8'), file};
  }

  check(svg: string, kind: AssetKind): CheckResult { return checkSvg(svg, styleFor(kind, this.cfg)); }

  /** Check a draft and, if it passes, write the normalised SVG + metadata, rebuild index.json, delete the draft. */
  save(name: string, {force = false} = {}): {result: CheckResult; meta?: AssetMeta; file?: string} {
    const d = this.draft(name);
    const result = this.check(d.svg, d.meta.kind);
    if (!result.ok) return {result};
    if (!d.meta.description?.trim()) throw new Error(`draft ${name} has no description (drafts/${name}.json): it is the record of what the asset shows`);
    const prev = this.find(name);
    if (prev && !force) throw new Error(`"${name}" is already saved; pass --force to replace it`);
    const s = styleFor(d.meta.kind, this.cfg);
    const title = d.meta.title ?? result.title ?? name;
    const out = partsToSvg(result.parts, {box: s.box, stroke: s.stroke, accent: s.accentColor, title});
    const t = this.now();
    const meta: AssetMeta = {
      name, kind: d.meta.kind, title, description: d.meta.description.trim(), tags: d.meta.tags ?? [], ...(d.meta.category ? {category: d.meta.category} : {}),
      licence: LICENCE, source: d.meta.source ?? 'generated', author: d.meta.author ?? 'unknown',
      createdAt: prev?.meta.createdAt ?? t, updatedAt: t,
      sha256: createHash('sha256').update(out).digest('hex'), parts: result.parts.length, box: s.box,
    };
    mkdirSync(this.dir(d.meta.kind), {recursive: true});
    const file = join(this.dir(d.meta.kind), `${name}.svg`);
    writeFileSync(file, out);
    write(join(this.dir(d.meta.kind), `${name}.json`), meta);
    rmSync(d.file); rmSync(join(this.drafts, `${name}.json`), {force: true});
    this.writeIndex();
    return {result, meta, file};
  }

  /** index.json: name -> kit parts, rebuilt from the saved SVG files (so a hand edit of a saved file is picked up). */
  writeIndex(): Record<string, IndexEntry> {
    const index: Record<string, IndexEntry> = {};
    for (const m of this.list()) {
      const svg = readFileSync(join(this.dir(m.kind), `${m.name}.svg`), 'utf8');
      const r = this.check(svg, m.kind);
      if (!r.ok) throw new Error(`${m.kind}s/${m.name}.svg no longer passes: ${r.issues.filter((i) => i.level === 'error').map((i) => i.msg).join('; ')}`);
      index[m.name] = {kind: m.kind, ...(m.category ? {cat: m.category} : {}), box: m.box, parts: r.parts};
    }
    mkdirSync(this.root, {recursive: true});
    write(this.indexFile, index);
    return index;
  }
  index(): Record<string, IndexEntry> { return existsSync(this.indexFile) ? json(this.indexFile) : {}; }
}
