/** `vp explainer`: one file per command, one table, and nothing that a command needs outside its own entry. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs, type Command} from '../cli/explainer/command';
import {COMMANDS, help} from '../cli/explainer/index';

const dir = fileURLToPath(new URL('../cli/explainer/commands', import.meta.url));

test('explainer commands: every command file is in the table, once, with its help', () => {
  const names = COMMANDS.map((c) => c.name);
  assert.equal(new Set(names).size, names.length, 'no name twice');
  const declared = readdirSync(dir).flatMap((x) => [...readFileSync(join(dir, x), 'utf8').matchAll(/^ {2}name: '([^']+)'/gm)].map((m) => m[1]));
  assert.deepEqual([...declared].sort(), [...names].sort());
  for (const c of COMMANDS) assert.match(c.usage[0], new RegExp(`^vp explainer ${c.name} `), c.name);
});

test('explainer commands: a new command is one entry: its help shows', () => {
  const extra: Command = {name: 'hum', usage: ['vp explainer hum <slug>   hums'], run: () => undefined};
  assert.match(help([...COMMANDS, extra]), /vp explainer hum <slug> {3}hums/);
});

test('explainer commands: an option takes a value only when a command says so', () => {
  const a = parseArgs(['images', '--only', 's1', 'spoon', '--draft'], COMMANDS.flatMap((c) => c.valued ?? []));
  assert.deepEqual([a.sub, a.pos, a.arg('only'), a.flag('draft'), a.flag('confirm')], ['images', ['spoon'], 's1', true, false]);
  assert.deepEqual(parseArgs(['sample', 'hi', '--voice', 'a', '--voice', 'b'], ['voice']).many('voice'), ['a', 'b']);
});
