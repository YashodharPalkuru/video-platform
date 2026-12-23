import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {type Request, table} from '../cli/studio/routes/table';

const dir = fileURLToPath(new URL('../cli/studio/', import.meta.url));
const r = {} as Request;

test('a route is found by its path, and says itself when it does not answer', async () => {
  const find = table([{path: 'a', handle: async () => true}, {path: '', handle: async () => true}, {path: 'b', handle: async () => false}]);
  assert.equal(await find('a', r), true);
  assert.equal(await find(undefined, r), true); // nothing after the slug: the video itself
  assert.equal(await find('b', r), false);
  assert.equal(await find('constructor', r), false);
});

test('two handlers for one path stop the studio at the start', () => {
  assert.throws(() => table([{path: 'a', handle: async () => true}, {path: 'a', handle: async () => true}]), /two studio routes answer "a"/);
});

test('every list of routes is in the tables', () => {
  const index = readFileSync(join(dir, 'routes/index.ts'), 'utf8');
  for (const f of readdirSync(join(dir, 'routes'))) {
    for (const m of readFileSync(join(dir, 'routes', f), 'utf8').matchAll(/^export const (\w+Routes): Route</gm)) assert.ok(index.includes(`...${m[1]}`), `${f}: ${m[1]} is not in routes/index.ts`);
  }
});
