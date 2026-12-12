/**
 * vp library <video>: how much of the visual library (grounds, layouts, media components) the storyboard uses,
 * against what the channel has available. Report only (exit 0); the blocking check is `vp variety`.
 *   --json   machine-readable result (studio Library panel)
 */
import {readFileSync} from 'node:fs';
import {Storyboard} from '../src/schema/storyboard';
import {describeUsage, libraryCatalogue, libraryUsage} from '../src/standard/library';
import {fileArg} from './remotion';
import {loadChannel} from './channel';

if (process.argv.includes('--catalogue')) { console.log(libraryCatalogue(loadChannel())); process.exit(0); }
const file = fileArg();
if (!file) { console.error('usage: vp library <video-slug | path/storyboard.json> [--json] | vp library --catalogue'); process.exit(2); }
const ch = loadChannel();
const parsed = Storyboard.safeParse(JSON.parse(readFileSync(file, 'utf8')));
if (!parsed.success) { console.error(`${file}: not a valid storyboard (run vp validate)`); process.exit(2); }
const u = libraryUsage(parsed.data, ch);
console.log(process.argv.includes('--json') ? JSON.stringify(u, null, 2) : describeUsage(u));
