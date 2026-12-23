/**
 * `vp explainer <command> <slug>`: finds the command and runs it on the video. Each command is one file in
 * cli/explainer/commands/, listed in cli/explainer/index.ts (`vp explainer --help` prints them all).
 * Files of a video: src/explainer/files.ts. Shot list format: src/explainer/shots.ts. Render engine: cli/explainer/build.py.
 */
import {die, parseArgs} from './explainer/command';
import {setup} from './explainer/engine';
import {COMMANDS, help} from './explainer/index';
import {openVideo} from './explainer/video';
import {loadEnv} from './env';

const argv = process.argv.slice(2), sub = argv[0];
if (sub === 'setup') { setup(); process.exit(0); }
if (!sub || sub === '--help') { console.log(help()); process.exit(0); }
const command = COMMANDS.find((c) => c.name === sub) ?? die(`vp explainer: unknown "${sub}" (vp explainer --help)`);

loadEnv();
const args = parseArgs(argv, ['lang', ...COMMANDS.flatMap((c) => c.valued ?? [])]);
const first = args.pos[0] ?? die(`usage: vp explainer ${sub} <slug> (vp explainer --help)`);
if (command.takes !== 'text' && !/^[a-z0-9][a-z0-9-]*$/.test(first)) die(`bad slug ${first}`);
await command.run(openVideo(args, first));
