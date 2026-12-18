/**
 * The platform's style and format libraries on disk: templates/styles/<id>/{style.json, style.md, kit/?, project/?} and
 * templates/formats/<id>/{format.json, format.md}. Each file is checked against src/styles/spec.ts when read, so a bad
 * style never reaches a video. Node only (fs).
 */
import {spawnSync} from 'node:child_process';
import {existsSync, readdirSync, readFileSync, statSync} from 'node:fs';
import {join, relative, sep} from 'node:path';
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
export const framesChanged = (dir: string, files: string[]): string | undefined => {
  const seen = files.filter((f) => SEEN.test(f));
  if (!seen.length) return undefined;
  const day = (t: number) => new Date(t - new Date(t).getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
  const log = spawnSync('git', ['log', '-1', '--format=%cs', '--', ...seen], {cwd: dir, encoding: 'utf8'});
  if (log.status !== 0) return day(Math.max(...seen.map((f) => statSync(join(dir, f)).mtimeMs)));
  // Uncommitted (changed or new) frames: porcelain paths are from the repo root, so match on the folder-relative end.
  const st = (spawnSync('git', ['status', '--porcelain', '--untracked-files=all', '--', ...seen], {cwd: dir, encoding: 'utf8'}).stdout ?? '').split('\n').filter(Boolean);
  const dirty = seen.filter((f) => st.some((l) => l.endsWith(`/${f}`))).map((f) => join(dir, f));
  const dates = [log.stdout.trim(), ...dirty.map((f) => day(statSync(f).mtimeMs))].filter(Boolean).sort();
  return dates.at(-1);
};
/** What the auditor (src/styles/audit.ts) reads for one style: its spec, style.md, file list, own code, and when its
 *  frames last changed (for the look review's staleness). */
export const auditInput = (e: Entry<Style>): AuditInput => {
  const files = filesIn(e.dir);
  const md = existsSync(join(e.dir, 'style.md')) ? readFileSync(join(e.dir, 'style.md'), 'utf8') : '';
  const code = files.filter((f) => /^(kit|project\/src)\/.*\.(tsx?|jsx?|mjs)$/.test(f)).map((f) => readFileSync(join(e.dir, f), 'utf8')).join('\n');
  const changed = framesChanged(e.dir, files);
  return {spec: e.spec, md, files, code, ...(changed ? {changed} : {})};
};
/** Audit every style in the library against the others. */
export const auditStyles = (entries: Entry<Style>[]): StyleAudit[] => auditAll(entries.map(auditInput));
