/** The steps of a video as the rail shows them. */
import {existsSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {archiveNote} from '../../src/archive/archive';
import type {RailFile} from '../../src/explainer/freshness';
import {type StepView, stepViews} from '../../src/explainer/progress';
import type {Channel} from '../../src/schema/channel';
import {at, files, hasScenes, mtime, readJson} from './files';
import {tools} from './jobs';

/**
 * Archiving moves the renders (3D frames, the video) to the drive, and deleting frames touches their folders: read from
 * the files, 3D and Build would turn "not done" or "out of date" while the archive runs and after. So the rail keeps
 * what those two steps showed when the archive started (rail-before-archive.json), or, without that, shows them done.
 */
export const RAIL_SNAP = 'rail-before-archive.json';
const RENDERS = new Set(['scenes', 'build']);

const moving = (root: string, ch: Channel, slug: string) => !!archiveNote(root, ch.paths.videos, slug)
  || tools.list(root, ch, slug).some((j) => (j.status === 'running' || j.status === 'queued') && /^(Archive|Bring back)/.test(j.label));

const keepRenders = (root: string, ch: Channel, slug: string, live: StepView[]): StepView[] => {
  if (!moving(root, ch, slug)) return live;
  const snap: StepView[] | undefined = readJson(join(root, ch.paths.videos, slug, RAIL_SNAP))?.steps;
  return live.map((s) => {
    if (!RENDERS.has(s.id) || (s.state === 'done' && !s.stale)) return s;
    const was = snap?.find((x) => x.id === s.id);
    if (was) return was;
    const {stale: _, ...rest} = s;
    return {...rest, state: 'done', detail: 'Renders are on the drive'};
  });
};

export const railOf = (root: string, ch: Channel, slug: string) => {
  const f = files(root, ch, slug);
  const read = (k: RailFile) => { try { return readFileSync(at(root, f[k]), 'utf8'); } catch { return undefined; } };
  return keepRenders(root, ch, slug, stepViews(f, (p) => existsSync(at(root, p)), read, (p) => mtime(at(root, p)), {scenes: hasScenes(root, ch)}));
};
