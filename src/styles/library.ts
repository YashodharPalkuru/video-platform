/**
 * The platform's style and format libraries on disk: templates/styles/<id>/{style.json, style.md, kit/?, project/?} and
 * templates/formats/<id>/{format.json, format.md}. Each file is checked against src/styles/spec.ts when read, so a bad
 * style never reaches a video. Node only (fs).
 */
import {existsSync, readdirSync, readFileSync} from 'node:fs';
import {join, relative, sep} from 'node:path';
import {Format, formatProblems, Style, styleProblems} from './spec';
import {auditAll, type AuditInput, type StyleAudit, type VisualCheck} from './audit';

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
/** What the auditor (src/styles/audit.ts) reads for one style: its spec, style.md, file list and own code. */
export const auditInput = (e: Entry<Style>): AuditInput => {
  const files = filesIn(e.dir);
  const md = existsSync(join(e.dir, 'style.md')) ? readFileSync(join(e.dir, 'style.md'), 'utf8') : '';
  const code = files.filter((f) => /^(kit|project\/src)\/.*\.(tsx?|jsx?|mjs)$/.test(f)).map((f) => readFileSync(join(e.dir, f), 'utf8')).join('\n');
  const visual = readVisual(e.dir);
  return {spec: e.spec, md, files, code, ...(visual ? {visual} : {})};
};
/** The recorded visual check (audit.json "visual": {score, date, notes, reference?, frames?}), when there is one. */
export const readVisual = (dir: string): VisualCheck | undefined => {
  const f = join(dir, 'audit.json');
  if (!existsSync(f)) return undefined;
  const v = (JSON.parse(readFileSync(f, 'utf8')) as {visual?: VisualCheck}).visual;
  return v && typeof v.score === 'number' && v.score >= 0 && v.score <= 10 && typeof v.date === 'string' && typeof v.notes === 'string' ? v : undefined;
};
/** Audit every style in the library against the others. */
export const auditStyles = (entries: Entry<Style>[]): StyleAudit[] => auditAll(entries.map(auditInput));
