/** ideas/ideas.json in a channel: read (a broken file is kept aside) and written whole (Node only). */
import {existsSync, mkdirSync, readFileSync, renameSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {IDEAS_FILE, IdeasFile} from './ideas';

export const ideasPath = (root: string) => join(root, IDEAS_FILE);
export const readIdeas = (root: string): IdeasFile => {
  const f = ideasPath(root);
  if (!existsSync(f)) return {version: 1, ideas: [], runs: []};
  try { return IdeasFile.parse(JSON.parse(readFileSync(f, 'utf8'))); } catch {
    // Keep a broken file aside instead of overwriting it on the next write.
    try { renameSync(f, `${f}.bad`); } catch { /* already moved */ }
    return {version: 1, ideas: [], runs: []};
  }
};
export const writeIdeas = (root: string, file: IdeasFile) => {
  const f = ideasPath(root);
  mkdirSync(dirname(f), {recursive: true});
  const tmp = `${f}.tmp`;
  writeFileSync(tmp, JSON.stringify({...file, runs: file.runs.slice(-30)}, null, 2) + '\n');
  renameSync(tmp, f);
};

