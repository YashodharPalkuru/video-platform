/**
 * vp: the video platform CLI. Run from a channel repo (it reads ./channel.yaml), or pass --channel <dir>.
 * Commands are not listed here: each module registers its own in src/<id>/module.ts (see src/platform-module.ts).
 * `vp help` lists them all; `vp <command> --help` shows one.
 */
import {extname} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {MODULES} from '../src/modules.gen';
import type {CommandDef} from '../src/platform-module';
import {agentRunRefusal} from '../src/agents/guard';
import {fromAgent} from '../src/agents/lineage';

const COMMANDS = new Map<string, CommandDef>(MODULES.flatMap((m) => (m.commands ?? []).map((c) => [c.name, c] as const)));
const HELP = [
  'vp: the video platform CLI. Run from a channel repo (it reads ./channel.yaml), or pass --channel <dir>.',
  ...MODULES.flatMap((m) => (m.commands ?? []).flatMap((c) => c.usage.map((u) => `  ${u}`))),
  "<video> = a slug under the channel's videos folder, or a path to a storyboard .json.",
].join('\n');

import {existsSync} from 'node:fs';
const argv = process.argv.slice(2);
const ci = argv.indexOf('--channel');
if (ci >= 0) { process.chdir(argv[ci + 1]); argv.splice(ci, 2); }
// The channel's keys (.env, written by the studio's Setup › Keys) for every command, also when Claude runs one in a
// chat. Variables already set win. Spending stays behind --confirm, which the studio never lets Claude pass.
if (existsSync('.env')) try { process.loadEnvFile('.env'); } catch { /* a malformed .env is reported by the command that needs a key */ }
const [cmd, ...rest] = argv;
if (!cmd || cmd === 'help' || cmd === '--help' || cmd === '-h') { console.log(HELP); process.exit(0); }
const def = COMMANDS.get(cmd);
if (!def) {
  console.error(`vp: unknown command "${cmd}". Commands: ${[...COMMANDS.keys()].join(', ')}. \`vp help\` lists what each does.`);
  process.exit(2);
}
// An agent's run (the studio sets VP_AGENT_RUN for every agent it starts) never spends or publishes: the owner clicks.
// The marker can be dropped on the way, so a command that would be refused also looks at who started it.
const would = agentRunRefusal(cmd, rest, {VP_AGENT_RUN: '1'});
const refused = would && (process.env.VP_AGENT_RUN === '1' || fromAgent(process.ppid)) ? would : undefined;
if (refused) { console.error(`vp ${cmd}: refused in an agent run. ${refused}`); process.exit(3); }
// Commands with their own usage text print it; for the rest, `--help` shows the module's usage lines instead of running it.
if ((rest.includes('--help') || rest.includes('-h')) && !def.ownHelp) {
  console.log(def.usage.join('\n'));
  process.exit(0);
}
const ext = extname(fileURLToPath(import.meta.url)); // .ts from source, .js from the published dist/
const mod = fileURLToPath(new URL(`./${def.file}${ext}`, import.meta.url));
process.argv = [process.argv[0], mod, ...(def.prepend ?? []), ...rest]; // each command reads its args as if run directly
// Expected failures (no channel.yaml, bad flags, a refused step) print one line, not a stack trace. VP_DEBUG=1 shows the stack.
try { await import(pathToFileURL(mod).href); } catch (e) { // a file URL: Windows paths (D:\...) are not import specifiers
  if (process.env.VP_DEBUG) throw e;
  console.error(`vp ${cmd}: ${(e as Error)?.message ?? e}`);
  process.exit(1);
}
