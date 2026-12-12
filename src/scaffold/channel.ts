/**
 * New channel repo from templates/channel. Pure parts (answers -> files) are separate from writing, so the wizard,
 * tests and the studio app share them. Template rules: files ending .tmpl get {{key}} filled (unknown keys fail);
 * other files copy as they are; names in RENAMES get their real dot-names (npm drops .gitignore from packages).
 */
import {existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync} from 'node:fs';
import {dirname, join, relative, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parse} from 'yaml';
import {z} from 'zod';
import {Channel} from '../schema/channel';
import {Lang} from '../schema/storyboard';

export const ChannelAnswers = z.object({
  name: z.string().trim().min(1).max(80),
  handle: z.string().regex(/^@[\w.-]+$/, 'handle like @mychannel').optional(),
  country: z.string().regex(/^[A-Z]{2}$/, 'two-letter country code like US or IN').default('US'),
  niche: z.string().trim().min(1).default('to be decided'),
  level: z.string().trim().min(1).default('curious adults'),
  languages: z.array(Lang).min(1).default(['en']),
  baseLanguage: Lang.optional(),
  owner: z.string().trim().min(1).default('the channel owner'),
  /** Unset = left for later; vp publish blocks until it is decided. */
  madeForKids: z.boolean().optional(),
  containsSyntheticMedia: z.boolean().optional(),
}).transform((a) => ({...a, baseLanguage: a.baseLanguage ?? a.languages[0]}))
  .refine((a) => a.languages.includes(a.baseLanguage), {message: 'baseLanguage must be one of languages', path: ['baseLanguage']});
export type ChannelAnswers = z.input<typeof ChannelAnswers>;

/** The platform package's own folder (source checkout or installed tarball). */
export const platformRoot = (from = dirname(fileURLToPath(import.meta.url))): string => {
  for (let d = from; ; d = dirname(d)) {
    if (existsSync(join(d, 'templates', 'channel')) && existsSync(join(d, 'package.json'))) return d;
    if (dirname(d) === d) throw new Error('templates/channel not found next to the video-platform package');
  }
};

/** Versions the new channel pins: this platform release and the exact libraries it was tested with. */
export const platformPins = (root = platformRoot()) => {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const repo = String(pkg.repository?.url ?? '').replace(/^git\+/, '').replace(/\.git$/, '');
  const owner = /github\.com\/([^/]+)\//.exec(repo)?.[1]?.toLowerCase() ?? 'studio';
  const dev = {...pkg.devDependencies, ...pkg.dependencies};
  return {
    vp_package: `@${owner}/video-platform`, vp_scope: owner, vp_version: pkg.version as string, vp_repo: repo, vp_repo_path: repo.replace(/^https:\/\/github\.com\//, '').toLowerCase(),
    remotion: dev.remotion, react: dev.react, zod: dev.zod, types_react: dev['@types/react'], typescript: dev.typescript,
  } as Record<string, string>;
};

const RENAMES: Record<string, string> = {_gitignore: '.gitignore', npmrc: '.npmrc', 'env.example': '.env.example'};
const renamed = (rel: string) => { const base = rel.split('/').pop()!; return RENAMES[base] ? rel.slice(0, -base.length) + RENAMES[base] : rel; };
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
const j = (v: unknown) => JSON.stringify(v);
const kebab = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\w\s.-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-') || 'channel';

/** Answers -> {relative path: content}. Throws when the answers are invalid or the result is not a valid channel. */
export const renderChannel = (input: ChannelAnswers, root = platformRoot()): Map<string, Buffer | string> => {
  const a = ChannelAnswers.parse(input);
  const pins = platformPins(root);
  const yesNo = (key: string, v: boolean | undefined, what: string) =>
    v == null ? `    # ${key}: false            # ${what}: decide before the first upload (vp publish blocks until set)` : `    ${key}: ${v}`;
  const vars: Record<string, string> = {
    ...pins,
    name: a.name, name_json: j(a.name), name_text: j(a.name).slice(1, -1),
    handle_line: a.handle ? `handle: ${j(a.handle)}` : '# handle: "@yourhandle"',
    country_json: j(a.country), niche_json: j(a.niche), level_json: j(a.level),
    languages_json: j(a.languages), base: a.baseLanguage, owner: a.owner, owner_json: j(a.owner),
    package_name_json: j(kebab(a.handle?.slice(1) ?? a.name)),
    made_for_kids_line: yesNo('madeForKids', a.madeForKids, 'made for kids (COPPA)'),
    ai_use_line: yesNo('containsSyntheticMedia', a.containsSyntheticMedia, 'YouTube "AI use" (realistic altered or synthetic content)'),
  };
  const tdir = join(root, 'templates', 'channel');
  const files = new Map<string, Buffer | string>();
  for (const f of walk(tdir)) {
    const rel = relative(tdir, f).split('\\').join('/');
    if (!rel.endsWith('.tmpl')) { files.set(renamed(rel), readFileSync(f)); continue; }
    const text = readFileSync(f, 'utf8').replace(/\{\{(\w+)\}\}/g, (_, k) => {
      if (!(k in vars)) throw new Error(`template ${relative(tdir, f)} uses unknown {{${k}}}`);
      return vars[k];
    });
    files.set(renamed(rel.slice(0, -'.tmpl'.length)), text);
  }
  // The template must always produce a channel the platform accepts.
  const ch = Channel.safeParse(parse(String(files.get('channel.yaml'))));
  if (!ch.success) throw new Error(`template produced an invalid channel.yaml:\n${ch.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n')}`);
  JSON.parse(String(files.get('package.json')));
  JSON.parse(String(files.get('videos/hello/storyboard.json')));
  return files;
};

/** Writes the files into `dir`, which must be missing or empty. Returns the paths written. */
export const writeChannel = (dir: string, files: Map<string, Buffer | string>) => {
  const target = resolve(dir);
  if (existsSync(target) && readdirSync(target).filter((f) => f !== '.git').length) throw new Error(`${target} is not empty: pick a new folder`);
  for (const [rel, content] of files) {
    const p = join(target, rel);
    mkdirSync(dirname(p), {recursive: true});
    writeFileSync(p, content);
  }
  return [...files.keys()].sort();
};

export const suggestedDir = (a: Pick<ChannelAnswers, 'name' | 'handle'>) => kebab(a.handle?.slice(1) ?? a.name);
