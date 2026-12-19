/**
 * A workspace: the platform repo, the design-system repo and one or more channel repos side by side, so the studio
 * app and Claude see all of them. workspace.yaml (in the workspace folder) lists them by path:
 *
 *   version: 1
 *   platform: video-platform          # this repo (vp, skills)
 *   design: design-studio             # design system + video kits (optional)
 *   channels: [my-channel]            # folders with channel.yaml
 *
 * Paths are relative to workspace.yaml (or absolute). `vp workspace init` finds the repos next to it.
 */
import {existsSync, readdirSync, readFileSync, statSync} from 'node:fs';
import {isAbsolute, join, resolve} from 'node:path';
import {parse, stringify} from 'yaml';
import {z} from 'zod';

export const Workspace = z.object({
  version: z.literal(1),
  name: z.string().optional(),
  platform: z.string().optional(),
  design: z.string().optional(),
  channels: z.array(z.string()).default([]),
  /** Extra studio extensions: module paths (relative to this file), each default-exporting a StudioExtension. */
  extensions: z.array(z.string()).default([]),
  /**
   * The studio works on the local store instead of the channel repos: each channel is ~/StudioCache/<id> (VP_CACHE_DIR,
   * the folder's name in `channels`), kept in step with ~/StudioData (VP_STORE_DIR). See src/studio/storesync.ts.
   */
  store: z.boolean().optional(),
  /** Reviewer name written into approvals and comments. Default: git user.name, else "owner". */
  reviewer: z.string().optional(),
});
export type Workspace = z.infer<typeof Workspace>;
export const WORKSPACE_FILE = 'workspace.yaml';

export const loadWorkspace = (dir: string) => {
  const file = join(dir, WORKSPACE_FILE);
  if (!existsSync(file)) return null;
  const r = Workspace.safeParse(parse(readFileSync(file, 'utf8')));
  if (!r.success) throw new Error(`${file}: ${r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
  return r.data;
};
export const abs = (dir: string, p: string) => (isAbsolute(p) ? p : resolve(dir, p));

const pkgName = (d: string) => { try { return JSON.parse(readFileSync(join(d, 'package.json'), 'utf8')).name as string; } catch { return ''; } };
export const isPlatform = (d: string) => /\/video-platform$|^@studio\/video-platform$/.test(pkgName(d)) && existsSync(join(d, 'cli', 'vp.mjs'));
export const isDesign = (d: string) => existsSync(join(d, 'packages', 'video')) && existsSync(join(d, 'packages', 'react'));
export const isChannel = (d: string) => existsSync(join(d, 'channel.yaml')) || existsSync(join(d, 'channel.yml'));

/** Look at the folder and its sub-folders (one level) for the three kinds of repo. Example channels inside the platform repo are ignored. */
export const discover = (dir: string): Workspace => {
  const subs = readdirSync(dir).filter((f) => !f.startsWith('.') && f !== 'node_modules').map((f) => join(dir, f)).filter((f) => statSync(f).isDirectory());
  const cands = [dir, ...subs];
  const rel = (p: string) => (p === dir ? '.' : p.slice(dir.length + 1));
  const platform = cands.find(isPlatform);
  const design = cands.find(isDesign);
  return {version: 1, platform: platform && rel(platform), design: design && rel(design), channels: cands.filter(isChannel).map(rel), extensions: []};
};

export const workspaceYaml = (w: Workspace) =>
  `# Video workspace: the repos the studio app (vp studio) and Claude work across. Paths are relative to this file.\n${stringify(w)}`;

/** Notes for Claude at the workspace root: where things live and the review contract. */
export const workspaceClaudeMd = (w: Workspace) => `# Video workspace

${w.platform ? `- \`${w.platform}/\`: video platform (vp CLI, storyboard engine, the video-* skills in \`skills/\`, \`docs/standard.md\`).\n` : ''}${w.design ? `- \`${w.design}/\`: design system and video kits (components the channels import).\n` : ''}${w.channels.map((c) => `- \`${c}/\`: channel repo (channel.yaml, playbook/, videos/<slug>/).`).join('\n')}

Work on a video from inside its channel repo. Run vp as \`npx vp\` there.

## Review contract (the studio app)
- \`videos/<slug>/approvals.json\`: the owner's decisions per step and scene. Read it; never write it.
- \`videos/<slug>/comments.json\`: the owner's comments. Address every \`open\` comment for your step: change the files,
  then set that comment's \`status\` to \`addressed\` with a one-line \`reply\` (what changed, which file) and \`addressedAt\`.
  Never set \`resolved\`, never delete a comment.
- Write new versions of a file in place (git keeps history). Paid voice and uploads are never yours to start.
`;
