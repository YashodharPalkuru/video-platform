/**
 * Voice first: the beat sheet (videos/<slug>/beats.md, the Script step) becomes the storyboard's scene list and
 * base-language narration before Visuals runs, so the draft voice can speak it and Visuals plans on real word timings.
 * Pure: text in, storyboard out.
 */
export type BeatRow = {id: string; narration: string};

/** Rows of the beat sheet's table: first cell a scene id (cold-01), second the narration with {#markers}. */
export const parseBeats = (md: string): BeatRow[] => md.split('\n')
  .map((l) => l.trim()).filter((l) => l.startsWith('|'))
  .map((l) => l.slice(1, l.endsWith('|') ? -1 : undefined).split('|').map((c) => c.trim()))
  .filter((c) => /^[a-z][a-z0-9_-]*$/.test(c[0] ?? '') && (c[1] ?? '').length > 0)
  .map((c) => ({id: c[0], narration: c[1]}));

type Scene = {id: string; section?: string; component: string; narration?: Record<string, string>; props?: unknown; [k: string]: unknown};
type Board = {version: number; meta: Record<string, unknown>; scenes: Scene[]; [k: string]: unknown};

/**
 * Seed or sync: scenes follow the beat sheet's order; a scene the storyboard already has keeps everything and takes the
 * beat sheet's base narration (other languages are dropped when the base line changed: Localize redoes them); a new
 * scene is a placeholder for Visuals (component `Draft`); a scene the script no longer has is removed. Scenes Visuals split
 * from a beat (<beat>a, <beat>b) stay while together they still speak the beat's line.
 */
export const seedStoryboard = (rows: BeatRow[], existing: Board | null, meta: {slug: string; title: string; base: string; langs: string[]}): {sb: Board; added: string[]; removed: string[]; changed: string[]} => {
  const sb: Board = existing ?? {version: 1, meta: {slug: meta.slug, title: {[meta.base]: meta.title}, base: meta.base, langs: meta.langs}, scenes: []};
  const old = new Map(sb.scenes.map((s) => [s.id, s]));
  const added: string[] = [], changed: string[] = [];
  // "(owner writes this line; about 8 s)": a slot the owner fills, never spoken by the voice.
  const line = (r: BeatRow) => (/^\(.*\)$/.test(r.narration) ? undefined : r.narration);
  // Visuals may split one beat into scenes <beat>a, <beat>b... (mech-03a, mech-03b) that speak the beat's line between
  // them. While the beat's line is unchanged, the splits are the beat: keep them as they are, never a fresh Draft.
  const words = (t: string | undefined) => (t ?? '').replace(/\{#[^}]*\}/g, ' ').replace(/[^\p{L}\p{N}%.,'-]+/gu, ' ').trim().split(/\s+/).join(' ');
  const splitsOf = (id: string) => sb.scenes.filter((x) => x.id !== id && x.id.startsWith(id) && /^[a-z]\d*$/.test(x.id.slice(id.length)));
  const keptSplits: string[] = [];
  const scenes = rows.flatMap((r): Scene[] => {
    const s = old.get(r.id), n = line(r);
    const parts = s ? [] : splitsOf(r.id);
    if (parts.length && words(parts.map((x) => x.narration?.[meta.base] ?? '').join(' ')) === words(n)) { keptSplits.push(...parts.map((x) => x.id)); return parts; }
    if (!s) { added.push(r.id); return [{id: r.id, section: r.id.split('-')[0], component: 'Draft', ...(n ? {narration: {[meta.base]: n}} : {}), props: {}}]; }
    if (s.narration?.[meta.base] === n) return [s];
    changed.push(r.id);
    const {narration: _drop, ...rest} = s;
    return [n ? {...rest, narration: {[meta.base]: n}} : rest];
  });
  const keep = new Set([...rows.map((r) => r.id), ...keptSplits]);
  const removed = sb.scenes.filter((s) => !keep.has(s.id)).map((s) => s.id);
  return {sb: {...sb, scenes}, added, removed, changed};
};
