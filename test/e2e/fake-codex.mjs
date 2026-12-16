#!/usr/bin/env node
// A stand-in for `codex exec` or `agy -p` painting one image (vp explainer images): reads the prompt (stdin, or after -p), writes a small PNG
// where the prompt says to save it, and logs the prompt to $FAKE_CODEX_LOG. No plan quota spent.
import {appendFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
const pi = process.argv.indexOf('-p');
let prompt = pi >= 0 ? process.argv[pi + 1] : '';
if (pi < 0) for await (const c of process.stdin) prompt += c;
if (process.env.FAKE_CODEX_LOG) appendFileSync(process.env.FAKE_CODEX_LOG, JSON.stringify({prompt}) + '\n');
const out = prompt.match(/Save the result as (\S+) and report/)?.[1];
if (!out) { console.error('no path in the prompt'); process.exit(1); }
spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=green:s=640x360', '-frames:v', '1', out]);
console.log(`saved ${out}`);
