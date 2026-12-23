/**
 * The platform's style and format libraries on disk: templates/styles/<id>/{style.json, style.md, kit/?, project/?} and
 * templates/formats/<id>/{format.json, format.md}. Each file is checked against src/styles/spec.ts when read, so a bad
 * style never reaches a video. Node only (fs).
 */
import {spawnSync} from 'node:child_process';
import {existsSync, readdirSync, readFileSync, statSync} from 'node:fs';
import {basename, dirname, join, relative, sep} from 'node:path';
import {Format, formatProblems, Style, styleProblems} from './spec';
import {auditAll, type AuditInput, type StyleAudit} from './audit';

export type Entry<T> = {id: string; dir: string; spec: T; problems: string[]};

const load = <T>(root: string, file: string, parse: (x: unknown) => T, check: (x: T) => string[], broken?: (id: string, error: string) => void): Entry<T>[] => {
  if (!existsSync(root)) return [];
  return readdirSync(root).sort().filter((d) => existsSync(join(root, d, file))).flatMap((id) => {
    const dir = join(root, id);
    let spec: T;
    try { spec = parse(JSON.parse(readFileSync(join(dir, file), 'utf8'))); } catch (e) { const m = `${join(dir, file)}: ${(e as Error).message}`; if (broken) { broken(id, m); return []; } throw new Error(m); }
    const problems = check(spec);
    if ((spec as {id: string}).id !== id) problems.push(`${join(dir, file)}: id "${(spec as {id: string}).id}" is not its folder name "${id}"`);
    const md = file.replace('.json', '.md');
    if (!existsSync(join(dir, md))) problems.push(`${join(dir, md)} is missing`);
    return [{id, dir, spec, problems}];
  });
};

export const stylesDir = (platform: string) => join(platform, 'templates', 'styles');
export const formatsDir = (platform: string) => join(platform, 'templates', 'formats');
export const loadStyles = (platform: string): Entry<Style>[] => load(stylesDir(platform), 'style.json', (x) => Style.parse(x), styleProblems);
/** The styles that parse, and the ones that do not (the studio gallery shows a broken one instead of failing). */
export const loadStylesLenient = (platform: string) => {
  const broken: {id: string; error: string}[] = [];
  const styles = load(stylesDir(platform), 'style.json', (x) => Style.parse(x), styleProblems, (id, error) => broken.push({id, error}));
  return {styles, broken};
};
export const loadFormats = (platform: string): Entry<Format>[] => load(formatsDir(platform), 'format.json', (x) => Format.parse(x), formatProblems);

/** Steps a video skips: the union of its style's and its format's. */
export const skippedSteps = (style?: {skip?: string[]}, format?: {skip?: string[]}) => [...new Set([...(style?.skip ?? []), ...(format?.skip ?? [])])];

/** Files inside a style folder (relative, '/'-separated), skipping node_modules and dot folders. */
const filesIn = (dir: string, root = dir): string[] => readdirSync(dir, {withFileTypes: true}).flatMap((e) =>
  e.name.startsWith('.') || e.name === 'node_modules' ? [] : e.isDirectory() ? filesIn(join(dir, e.name), root) : [relative(root, join(dir, e.name)).split(sep).join('/')]);
/** What the look review scores: the frames and the code that draws them (not style.json or style.md). */
const SEEN = /^(previews|demo|film|kit|project\/src)\/|^(poster|preview)[^/]*\.(jpe?g|png|mp4|webm)$|^demo[^/]*\.mp4$/;
/** Day (YYYY-MM-DD) of the latest change to a style's frames: the last commit that touched them, or the file time of
 *  one changed since (uncommitted). File times alone would call every review stale after a fresh checkout. */
export const framesChanged = (dir: string, files: string[], git = gitDays(dirname(dir))): string | undefined => {
  const seen = files.filter((f) => SEEN.test(f));
  if (!seen.length) return undefined;
  const id = basename(dir), saved = (f: string) => dayOf(statSync(join(dir, f)).mtimeMs);
  return seen.flatMap((f) => (!git ? [saved(f)] : [git.committed.get(`${id}/${f}`) ?? '', ...(git.dirty.some((l) => l.endsWith(`/${id}/${f}`)) ? [saved(f)] : [])])).filter(Boolean).sort().at(-1);
};
const dayOf = (t: number) => new Date(t - new Date(t).getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
/** For every file under a folder: the day of its last commit, and git's status lines for the ones changed since. Asked
 *  once for the whole library: asking per style held the studio for 3 s on each gallery visit. Undefined outside git. */
const gitDays = (root: string): {committed: Map<string, string>; dirty: string[]} | undefined => {
  const git = (...args: string[]) => spawnSync('git', ['-c', 'core.quotepath=off', ...args], {cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024});
  const log = git('log', '--format=@%cs', '--name-only', '--no-renames', '--relative', '--', '.');
  if (log.status !== 0) return undefined;
  const committed = new Map<string, string>();
  let day = '';
  // Newest first, so the first time a file is named is its last change.
  for (const l of log.stdout.split('\n')) if (/^@\d{4}-/.test(l)) day = l.slice(1); else if (l && !committed.has(l)) committed.set(l, day);
  return {committed, dirty: (git('status', '--porcelain', '--untracked-files=all', '--', '.').stdout ?? '').split('\n').filter(Boolean)};
};
/** What the auditor (src/styles/audit.ts) reads for one style: its spec, style.md, file list, own code, and when its
 *  frames last changed (for the look review's staleness). */
export const auditInput = (e: Entry<Style>, git = gitDays(dirname(e.dir))): AuditInput => {
  const files = filesIn(e.dir);
  const md = existsSync(join(e.dir, 'style.md')) ? readFileSync(join(e.dir, 'style.md'), 'utf8') : '';
  const code = files.filter((f) => /^(kit|project\/src)\/.*\.(tsx?|jsx?|mjs)$/.test(f)).map((f) => readFileSync(join(e.dir, f), 'utf8')).join('\n');
  const changed = framesChanged(e.dir, files, git);
  return {spec: e.spec, md, files, code, ...(changed ? {changed} : {})};
};
/** Audit every style in the library against the others. */
/** Each style's audit score and status by id, for ranking (StyleQuality in suggest.ts). */
export const styleQuality = (audits: StyleAudit[]): Record<string, {score: number; status: 'draft' | 'ready'}> =>
  Object.fromEntries(audits.map((a) => [a.id, {score: a.score, status: a.status}]));
/** Ready styles first, then the higher audit score: the order styles are listed in (gallery shelves, vp styles). */
export const rankStyles = <T extends {id: string}>(list: T[], quality: Record<string, {score: number; status: 'draft' | 'ready'}>) =>
  [...list].sort((a, b) => Number(quality[a.id]?.status !== 'ready') - Number(quality[b.id]?.status !== 'ready') || (quality[b.id]?.score ?? 0) - (quality[a.id]?.score ?? 0) || a.id.localeCompare(b.id));
/** The platform's lessons for picking and using styles, read before a style is picked (skills/video-explainer). */
export const STYLE_LESSONS = join('lessons', 'styles.md');
export const auditStyles = (entries: Entry<Style>[]): StyleAudit[] => {
  const git = new Map([...new Set(entries.map((e) => dirname(e.dir)))].map((root) => [root, gitDays(root)]));
  return auditAll(entries.map((e) => auditInput(e, git.get(dirname(e.dir)))));
};
