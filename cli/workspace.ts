/**
 * Set up a video workspace: the platform, design and channel repos side by side.
 *   vp workspace init [dir]                 find the repos in dir (default .), write workspace.yaml + CLAUDE.md
 *   vp workspace init [dir] --clone <owner> also git-clone missing platform/design repos from github.com/<owner>
 *   vp workspace status [dir]               show what the workspace holds and each repo's git branch/state
 */
import {execFileSync} from 'node:child_process';
import {existsSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {abs, discover, loadWorkspace, workspaceClaudeMd, workspaceYaml, WORKSPACE_FILE} from '../src/studio/workspace';

const args = process.argv.slice(2);
const flag = (n: string) => { const i = args.indexOf(`--${n}`); if (i < 0) return undefined; const v = args[i + 1]; args.splice(i, 2); return v; };
const owner = flag('clone');
const [sub, dirArg] = args;
const dir = resolve(dirArg ?? '.');

const git = (cwd: string, ...a: string[]) => { try { return execFileSync('git', a, {cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']}).trim(); } catch { return ''; } };

if (sub === 'init') {
  if (owner) {
    for (const repo of ['video-platform', 'design-studio']) {
      const have = discover(dir);
      if ((repo === 'video-platform' && have.platform) || (repo === 'design-studio' && have.design)) continue;
      console.log(`cloning ${owner}/${repo} ...`);
      execFileSync('git', ['clone', `https://github.com/${owner}/${repo}.git`, join(dir, repo)], {stdio: 'inherit'});
    }
  }
  const prev = loadWorkspace(dir);
  const found = discover(dir);
  const w = {...found, ...(prev?.reviewer ? {reviewer: prev.reviewer} : {}), extensions: prev?.extensions ?? [], channels: [...new Set([...(prev?.channels ?? []), ...found.channels])]};
  writeFileSync(join(dir, WORKSPACE_FILE), workspaceYaml(w));
  const md = join(dir, 'CLAUDE.md');
  const hadMd = existsSync(md);
  if (!hadMd) writeFileSync(md, workspaceClaudeMd(w));
  console.log(`${WORKSPACE_FILE} written in ${dir}`);
  console.log(`  platform: ${w.platform ?? 'NOT FOUND (vp workspace init --clone <github owner>)'}`);
  console.log(`  design:   ${w.design ?? 'not found (optional)'}`);
  console.log(`  channels: ${w.channels.length ? w.channels.join(', ') : 'none: add a channel repo folder with channel.yaml'}`);
  console.log(`  CLAUDE.md ${hadMd ? 'kept (yours)' : 'written'}\nNext: vp studio --workspace ${dir}`);
} else if (sub === 'status') {
  const w = loadWorkspace(dir);
  if (!w) { console.error(`no ${WORKSPACE_FILE} in ${dir}: run vp workspace init`); process.exit(1); }
  const rows: [string, string | undefined][] = [['platform', w.platform], ['design', w.design], ...w.channels.map((c) => ['channel', c] as [string, string])];
  for (const [kind, p] of rows) {
    if (!p) { console.log(`${kind.padEnd(9)} -`); continue; }
    const d = abs(dir, p);
    const dirty = git(d, 'status', '--porcelain').split('\n').filter(Boolean).length;
    console.log(`${kind.padEnd(9)} ${p.padEnd(28)} ${existsSync(d) ? `${git(d, 'branch', '--show-current') || '(no git)'}${dirty ? `, ${dirty} changed` : ''}` : 'MISSING'}`);
  }
} else {
  console.log('usage: vp workspace init [dir] [--clone <github owner>] | vp workspace status [dir]');
  process.exit(sub ? 2 : 0);
}
