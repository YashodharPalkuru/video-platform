/**
 * vp variety <video>: the variety gate on the storyboard (grounds, layouts, transitions at section changes).
 * Exit 1 when it fails. Rules: channel.yaml standard.variety over the platform default (docs/standard.md §Variety).
 *   --json   machine-readable result (studio gates)
 */
import {readFileSync} from 'node:fs';
import {Storyboard} from '../src/schema/storyboard';
import {checkVariety, describeVariety} from '../src/standard/variety';
import {fileArg} from './remotion';
import {loadChannel} from './channel';

const file = fileArg();
if (!file) { console.error('usage: vp variety <video-slug | path/storyboard.json> [--json]'); process.exit(2); }
const ch = loadChannel();
const parsed = Storyboard.safeParse(JSON.parse(readFileSync(file, 'utf8')));
if (!parsed.success) { console.error(`${file}: not a valid storyboard (run vp validate)`); process.exit(2); }
const r = checkVariety(parsed.data, ch.standard.variety);
if (process.argv.includes('--json')) console.log(JSON.stringify(r, null, 2));
else {
  console.log(describeVariety(r));
  for (const f of r.fails) console.log(`  FAIL  ${f}`);
}
process.exit(r.ok ? 0 : 1);
