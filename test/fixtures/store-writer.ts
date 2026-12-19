// Child process for test/store.test.ts: increments one counter item `n` times with conditional puts (retry on conflict).
import {openLocalStore} from '../../src/store/local';
import {isConditionFailed} from '../../src/store/types';

const [root, n, tag] = process.argv.slice(2);
const s = openLocalStore(root);
let conflicts = 0;
for (let i = 0; i < Number(n); i++) {
  for (;;) {
    const cur = await s.docs.get('P#race', 'counter');
    try {
      await s.docs.put({pk: 'P#race', sk: 'counter', count: ((cur?.count as number) ?? 0) + 1, last: tag}, {ifVersion: cur?._v ?? 0});
      break;
    } catch (e) {
      if (!isConditionFailed(e)) throw e;
      conflicts++;
    }
  }
  await s.docs.put({pk: 'P#race', sk: `own#${tag}#${String(i).padStart(4, '0')}`}, {ifNotExists: true});
}
process.stdout.write(JSON.stringify({conflicts}));
