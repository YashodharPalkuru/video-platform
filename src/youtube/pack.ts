/**
 * Reads the publish pack the video-publish skill writes (videos/<slug>/publish/pack.md, or pack.<lang>.md per language).
 * Same layout pack.py checks: a fenced block (or the first line) under "## Title", "## Description", "## Tags".
 * "## Settings" may carry a fenced yaml block (PackSettings) that overrides channel.yaml youtube.defaults for this video.
 */
import {parse} from 'yaml';
import {z} from 'zod';

export const PackSettings = z.object({
  privacy: z.enum(['private', 'unlisted']).optional(),
  category: z.union([z.string(), z.number()]).transform(String).optional(),
  madeForKids: z.boolean().optional(),
  containsSyntheticMedia: z.boolean().optional(),
  paidPromotion: z.boolean().optional(),
  license: z.enum(['youtube', 'creativeCommon']).optional(),
  embeddable: z.boolean().optional(),
  /** Spoken and metadata language (defaults to the pack's language). */
  language: z.string().optional(),
  playlist: z.string().optional(),
}).strict();
export type PackSettings = z.infer<typeof PackSettings>;

export type Pack = {title: string; description: string; tags: string[]; settings: PackSettings; problems: string[]};

/** The section body under "## <heading>..." up to the next "## ". */
const section = (md: string, heading: string) => {
  const re = new RegExp(`^## ${heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^\\n]*\\n([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, 'm');
  return re.exec(md)?.[1];
};
/** First fenced block in a section (any info string), else its first non-empty line. */
const block = (body: string | undefined, info?: RegExp) => {
  if (body == null) return undefined;
  for (const m of body.matchAll(/^```([\w-]*)[^\n]*\n([\s\S]*?)\n```/gm)) if (!info || info.test(m[1])) return m[2];
  if (info) return undefined;
  return body.split('\n').map((l) => l.trim()).find(Boolean);
};

export const parsePack = (md: string): Pack => {
  const problems: string[] = [];
  const need = (h: string) => { const v = block(section(md, h)); if (v == null) problems.push(`pack has no "## ${h}" section with a fenced block or line`); return v ?? ''; };
  const title = need('Title').trim();
  const description = need('Description').replace(/\s+$/, '');
  const tags = need('Tags').split(/[,\n]/).map((t) => t.trim()).filter(Boolean);
  let settings: PackSettings = {};
  const yml = block(section(md, 'Settings'), /^ya?ml$/);
  if (yml != null) {
    const r = PackSettings.safeParse(parse(yml) ?? {});
    if (r.success) settings = r.data;
    else problems.push(...r.error.issues.map((i) => `pack Settings ${i.path.join('.') || '(yaml)'}: ${i.message}`));
  }
  return {title, description, tags, settings, problems};
};
