/**
 * Does every part of the pipeline know the tools it may use? Reads docs/capabilities.md (one row per capability: its
 * key command or file and the skills whose steps use it), the `vp` commands every src/<id>/module.ts registers, and
 * the skills, and prints a matrix: capability x skill (and x channel, with --workspace).
 *   npx tsx scripts/check-awareness.ts [--workspace <dir with channel folders>]   exits 1 on a gap
 * test/skills.test.ts runs the same checks on the platform alone (rows, skills, commands); channels live outside this
 * repo, so their checks (CLAUDE.md points at this map; playbook/visuals.md has a `## Style` naming real styles) run here.
 */
import {existsSync, readdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

export type Capability = {name: string; key: string; skills: string[]; channelRule: string};

/** Rows of the table in docs/capabilities.md. Key = the first `backticked` text of the second column. */
export const readCapabilities = (md = readFileSync(join(root, 'docs/capabilities.md'), 'utf8')): Capability[] =>
  md.split('\n').filter((l) => /^\|/.test(l) && !/^\|\s*-/.test(l) && !/^\|\s*Capability\s*\|/.test(l)).map((l) => {
    const c = l.split('|').slice(1, -1).map((x) => x.trim());
    return {name: c[0], key: /`([^`]+)`/.exec(c[1] ?? '')?.[1] ?? '', skills: [...new Set((c[2] ?? '').match(/video-[a-z]+/g) ?? [])], channelRule: c[3] ?? ''};
  });

/** Commands listed under "## Internal" in docs/capabilities.md (run by the owner or the platform, not a skill step). */
export const internalCommands = (md = readFileSync(join(root, 'docs/capabilities.md'), 'utf8')) =>
  [...(md.split('## Internal')[1] ?? '').matchAll(/`vp ([\w-]+)`/g)].map((m) => m[1]);

export const skillTexts = (): Record<string, string> => Object.fromEntries(readdirSync(join(root, 'skills'), {withFileTypes: true})
  .filter((d) => d.isDirectory() && existsSync(join(root, 'skills', d.name, 'SKILL.md')))
  .map((d) => [d.name, readFileSync(join(root, 'skills', d.name, 'SKILL.md'), 'utf8')]));

/** Does a skill name the key? A one-word key (`hero`, `finish`) must appear as code (in backticks or quotes). */
export const namesKey = (text: string, key: string) => (/^\w+$/.test(key) ? new RegExp(`[\`"]${key}[\`"]`).test(text) : text.includes(key));

/** `vp <name>` as a whole command word (so `vp watch` is not found inside `vp watch-gate`). */
export const namesCommand = (text: string, name: string) => new RegExp(`vp ${name.replace(/[-]/g, '\\-')}(?![\\w-])`).test(text);

/** Problems on the platform side: rows naming missing skills or skills that do not name the key; commands nobody names. */
export const platformGaps = (commands: string[]) => {
  const caps = readCapabilities(), skills = skillTexts(), internal = internalCommands(), gaps: string[] = [];
  for (const c of caps) {
    if (!c.key) gaps.push(`capabilities.md row "${c.name}": no \`command or file\` in its second column`);
    if (!c.skills.length) gaps.push(`capabilities.md row "${c.name}": names no skill`);
    for (const s of c.skills) {
      if (!skills[s]) gaps.push(`capabilities.md row "${c.name}": skill ${s} does not exist`);
      else if (c.key && !namesKey(skills[s], c.key)) gaps.push(`capabilities.md row "${c.name}": skills/${s}/SKILL.md does not mention ${c.key}`);
    }
  }
  const all = Object.values(skills).join('\n');
  for (const cmd of commands) if (!namesCommand(all, cmd) && !internal.includes(cmd)) gaps.push(`vp ${cmd}: registered in src/*/module.ts but named in no skills/*/SKILL.md and not in docs/capabilities.md "## Internal"`);
  return gaps;
};

/** Channel folders (a channel.yaml inside) in a workspace, and what each channel's agent reads. */
export const channelTexts = (workspace: string): Record<string, {claude: string; playbook: string; visuals: string}> =>
  Object.fromEntries(readdirSync(workspace, {withFileTypes: true}).filter((d) => d.isDirectory() && existsSync(join(workspace, d.name, 'channel.yaml'))).map((d) => {
    const dir = join(workspace, d.name), pb = join(dir, 'playbook');
    const read = (f: string) => (existsSync(f) ? readFileSync(f, 'utf8') : '');
    const playbook = existsSync(pb) ? readdirSync(pb).filter((f) => f.endsWith('.md')).map((f) => read(join(pb, f))).join('\n') : '';
    return [d.name, {claude: read(join(dir, 'CLAUDE.md')), playbook, visuals: read(join(pb, 'visuals.md'))}];
  }));

export const channelGaps = (workspace: string) => {
  const styles = readdirSync(join(root, 'templates/styles')), gaps: string[] = [];
  for (const [ch, t] of Object.entries(channelTexts(workspace))) {
    if (!t.claude.includes('capabilities.md')) gaps.push(`${ch}: CLAUDE.md has no Tools line pointing at video-platform docs/capabilities.md`);
    const style = t.visuals.split(/^## Style\s*$/m)[1]?.split(/^## /m)[0];
    if (style === undefined) gaps.push(`${ch}: playbook/visuals.md has no "## Style" section`);
    else if (!styles.some((id) => new RegExp(`(^|[^\\w-])${id}([^\\w-]|$)`).test(style))) gaps.push(`${ch}: playbook/visuals.md "## Style" names no style from templates/styles`);
    if (!t.claude.includes('playbook/visuals.md')) gaps.push(`${ch}: CLAUDE.md does not point at playbook/visuals.md for the style`);
  }
  return gaps;
};

const main = async () => {
  const {MODULES} = await import(pathToFileURL(join(root, 'src/modules.gen.ts')).href);
  const commands: string[] = MODULES.flatMap((m: {commands?: {name: string}[]}) => (m.commands ?? []).map((c) => c.name));
  const ws = process.argv.includes('--workspace') ? process.argv[process.argv.indexOf('--workspace') + 1] : undefined;
  const caps = readCapabilities(), skills = skillTexts(), channels = ws ? channelTexts(ws) : {};
  const sk = Object.keys(skills).sort(), ch = Object.keys(channels).sort();
  const short = (s: string) => s.replace(/^video-/, '').slice(0, 5);
  const w = Math.max(...caps.map((c) => c.name.length)) + 1;
  console.log(`${''.padEnd(w)}${sk.map((s) => short(s).padEnd(6)).join('')}| ${ch.map((c) => c.slice(0, 8).padEnd(9)).join('')}`);
  for (const c of caps) {
    const cell = (s: string) => (namesKey(skills[s], c.key) ? (c.skills.includes(s) ? 'X' : 'x') : c.skills.includes(s) ? '!' : '.');
    const chCell = (n: string) => (namesKey(`${channels[n].claude}\n${channels[n].playbook}`, c.key) ? 'x' : '.');
    console.log(`${c.name.slice(0, w - 1).padEnd(w)}${sk.map((s) => cell(s).padEnd(6)).join('')}| ${ch.map((n) => chCell(n).padEnd(9)).join('')}`);
  }
  console.log('\nX = the step that uses it names it (required), x = also mentioned, ! = required but missing, . = not mentioned.');
  if (ch.length) console.log('Channels: x = the channel names it in CLAUDE.md or playbook/ (only needed where the channel narrows it; every channel reads the skills and docs/capabilities.md).');
  const gaps = [...platformGaps(commands), ...(ws ? channelGaps(ws) : [])];
  const unnamed = commands.filter((c) => !namesCommand(Object.values(skills).join('\n'), c));
  console.log(`\nvp commands: ${commands.length} registered, ${commands.length - unnamed.length} named in skills, internal: ${unnamed.join(', ') || 'none'}`);
  console.log(gaps.length ? `\nGaps (${gaps.length}):\n${gaps.map((g) => `  - ${g}`).join('\n')}` : '\nGaps: none');
  if (gaps.length) process.exit(1);
};
if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();
