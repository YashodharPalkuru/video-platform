import {readFileSync} from 'node:fs';
import {validateStoryboard} from '../src/engine/validate';
import {fileArg} from './remotion';
import {loadChannel, loadRegistry} from './channel';
const file = fileArg();
if (!file) { console.error('usage: vp validate <video-slug | path/storyboard.json>'); process.exit(2); }
const {ok, issues} = validateStoryboard(JSON.parse(readFileSync(file, 'utf8')), await loadRegistry(), loadChannel().languages);
for (const i of issues) console.log(`${i.level === 'error' ? 'ERROR' : 'warn '}  ${i.where}: ${i.msg}`);
console.log(ok ? `OK  ${file} (${issues.length} warnings)` : `FAILED  ${file}`);
process.exit(ok ? 0 : 1);
