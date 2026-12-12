/**
 * The media ledger: one JSON record next to every media file (`public/media/<name>.jpg` + `<name>.json`), so the
 * licence travels with the file. Pure helpers here; cli/media.ts does the I/O.
 */
import {z} from 'zod';
import {Licence, classify, type Verdict} from './licence';

export const MediaRecord = z.object({
  /** File name under the media dir, e.g. "saturn-v.jpg". */
  file: z.string(),
  kind: z.enum(['photo', 'video', 'gif', 'cutout']),
  title: z.string(),
  source: z.object({
    /** nasa, met, commons, loc, pexels, pixabay, storyblocks, adobe, ai, own... */
    provider: z.string(),
    id: z.string().optional(),
    /** Page a person can open to check the licence. Required unless provider is own or ai. */
    url: z.string().optional(),
  }),
  author: z.string().optional(),
  licence: Licence,
  licenceUrl: z.string().optional(),
  /** Credit line as it should appear (overrides the generated one). */
  credit: z.string().optional(),
  people: z.boolean().optional(),
  logos: z.boolean().optional(),
  ai: z.object({tool: z.string(), realistic: z.boolean(), prompt: z.string().optional()}).optional(),
  paid: z.object({service: z.string(), plan: z.string().optional(), licensedAt: z.string().optional()}).optional(),
  cleared: z.object({by: z.string(), at: z.string(), note: z.string().optional()}).optional(),
  /** Derived files (cutout, halftone) point at the record they came from; their licence is the parent's. */
  derivedFrom: z.string().optional(),
  fetchedAt: z.string(),
  sha256: z.string().optional(),
});
export type MediaRecord = z.infer<typeof MediaRecord>;

export const MEDIA_EXT = /\.(jpe?g|png|webp|avif|gif|mp4|mov|webm)$/i;

/** Every media path a storyboard uses: any string prop (at any depth) ending in a media extension. */
export function mediaRefs(sb: {scenes: Array<{id: string; props?: unknown}>}): Array<{scene: string; path: string}> {
  const out: Array<{scene: string; path: string}> = [];
  const walk = (v: unknown, scene: string) => {
    if (typeof v === 'string') { if (MEDIA_EXT.test(v) && !/^(https?:|data:)/.test(v)) out.push({scene, path: v.replace(/^\.?\//, '')}); return; }
    if (Array.isArray(v)) v.forEach((x) => walk(x, scene));
    else if (v && typeof v === 'object') Object.values(v).forEach((x) => walk(x, scene));
  };
  for (const s of sb.scenes) walk(s.props, s.id);
  return out;
}

export const kindOfFile = (f: string): MediaRecord['kind'] => (/\.gif$/i.test(f) ? 'gif' : /\.(mp4|mov|webm)$/i.test(f) ? 'video' : 'photo');

/** One credit line: "Title, Author, Source (Licence)". Empty when no credit is needed and none was set. */
export function creditLine(r: MediaRecord, always = false): string {
  if (r.credit) return r.credit;
  if (!classify(r).credit && !always) return '';
  const src: Record<string, string> = {nasa: 'NASA', met: 'The Met', commons: 'Wikimedia Commons', loc: 'Library of Congress', pexels: 'Pexels', pixabay: 'Pixabay', smithsonian: 'Smithsonian'};
  const lic = r.licence === 'NASA' ? '' : r.licence === 'Pexels' || r.licence === 'Pixabay' ? '' : ` (${r.licence})`;
  return [r.title, r.author, src[r.source.provider] ?? r.source.provider].filter(Boolean).join(', ') + lic;
}

export type MediaIssue = {scene: string; path: string; status: 'missing' | 'no-record' | 'invalid' | Verdict['status']; reasons: string[]};
export type MediaCheck = {ok: boolean; needsPerson: boolean; aiDisclosure: boolean; items: MediaIssue[]; credits: string[]};

/**
 * Gate: every file the storyboard uses exists and has a valid record whose licence is ok (block = fail;
 * pause = a person must clear it with `vp media clear`). `look(path)` returns the record (or why not).
 */
export function checkMedia(refs: Array<{scene: string; path: string}>, look: (path: string) => {exists: boolean; record?: MediaRecord; error?: string}): MediaCheck {
  const items: MediaIssue[] = []; const credits = new Set<string>(); let ai = false;
  const seen = new Set<string>();
  for (const r of refs) {
    if (seen.has(r.path)) continue; seen.add(r.path);
    const l = look(r.path);
    if (!l.exists) { items.push({scene: r.scene, path: r.path, status: 'missing', reasons: ['file not found under the public dir']}); continue; }
    if (l.error) { items.push({scene: r.scene, path: r.path, status: 'invalid', reasons: [l.error]}); continue; }
    if (!l.record) { items.push({scene: r.scene, path: r.path, status: 'no-record', reasons: ['no licence record: vp media get or vp media add writes one']}); continue; }
    const rec = l.record; const v = classify(rec);
    if (!rec.source.url && !['own', 'ai'].includes(rec.source.provider) && rec.licence !== 'own') v.reasons.push('no source URL recorded'), (v.status = v.status === 'ok' ? 'pause' : v.status);
    if (rec.ai?.realistic) ai = true;
    const c = creditLine(rec); if (c) credits.add(c);
    items.push({scene: r.scene, path: r.path, status: v.status, reasons: v.reasons});
  }
  const bad = items.filter((i) => i.status !== 'ok' && i.status !== 'pause');
  return {ok: bad.length === 0, needsPerson: items.some((i) => i.status === 'pause'), aiDisclosure: ai, items, credits: [...credits]};
}
