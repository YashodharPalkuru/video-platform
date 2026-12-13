/**
 * Channel rules and the platform skills, for the studio's Profile and Skills screens.
 * Where channel rules live (strongest first):
 *   1. checks in code: channel.yaml limits + vp check / standard / QA gates (a run cannot pass them by wording)
 *   2. CLAUDE.md in the channel repo: short rules Claude reads on every run (studio runs start in the channel root)
 *   3. playbook/<step>.md: per-step guidance each video-* skill reads first ("Channel context"); it wins over skill defaults
 * Skills stay in the platform (edited by PR there), so channels never fork them.
 */
import {existsSync, readdirSync, readFileSync, statSync} from 'node:fs';
import {join} from 'node:path';
import type {SkillInfo} from './api-types';

/** Files the studio may edit in a channel: CLAUDE.md, playbook/**.md, lessons/**.md. */
export const RULE_FILE = /^(CLAUDE\.md|(playbook|lessons)\/([\w.-]+\/)*[\w.-]+\.md)$/;

const walk = (root: string, dir: string, depth = 3): string[] =>
  !existsSync(join(root, dir)) || depth < 0 ? [] : readdirSync(join(root, dir)).filter((f) => !f.startsWith('.')).sort()
    .flatMap((f) => (statSync(join(root, dir, f)).isDirectory() ? walk(root, `${dir}/${f}`, depth - 1) : [`${dir}/${f}`]));

/** Short label from the path: playbook/script.md -> Script, playbook/README.md -> Overview, lessons/x/y.md -> x / y. */
const titleOf = (rel: string) => {
  const parts = rel.replace(/\.md$/, '').split('/').slice(1).map((x) => (/^readme$/i.test(x) ? 'overview' : x.replace(/[-_]+/g, ' ')));
  const t = parts.join(' / ');
  return t.charAt(0).toUpperCase() + t.slice(1);
};

/** The channel's rule files, CLAUDE.md first. */
export const ruleFiles = (root: string) =>
  ['CLAUDE.md', ...walk(root, 'playbook'), ...walk(root, 'lessons')].filter((f) => RULE_FILE.test(f) && existsSync(join(root, f)))
    .map((path) => ({path, title: path === 'CLAUDE.md' ? 'Every run' : `${path.startsWith('lessons/') ? 'Lesson: ' : ''}${titleOf(path)}`}));

const front = (text: string) => {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text); // \r: files saved by Windows editors
  const get = (k: string) => m && new RegExp(`^${k}:\\s*(.+)$`, 'm').exec(m[1])?.[1].trim().replace(/^["']|["']$/g, '');
  return {name: get('name') ?? '', description: get('description') ?? ''};
};

/** Platform skills (skills/<name>/SKILL.md) and, per skill, the channel playbook file that adjusts it. */
export const listSkills = (platform: string, channelRoot?: string): SkillInfo[] => {
  const dir = join(platform, 'skills');
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((d) => existsSync(join(dir, d, 'SKILL.md'))).sort().map((d) => {
    const f = front(readFileSync(join(dir, d, 'SKILL.md'), 'utf8'));
    const step = d.replace(/^video-/, '');
    const channelFiles = channelRoot ? [`playbook/${step}.md`, `playbook/${step}`].filter((p) => existsSync(join(channelRoot, p))) : [];
    return {name: f.name || d, description: f.description, path: `skills/${d}/SKILL.md`, channelFiles};
  });
};
