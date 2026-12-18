/**
 * vp shots [list] [--intent <i>] [--category <c>] [--json]   the shot card library, best fit first
 * vp shots show <id>                                           one card in full (steps, kit pieces, pitfalls, example)
 */
import {platformRoot} from '../src/scaffold/channel';
import {loadCards} from '../src/shots/library';
import {CATEGORIES, cardsFor, type Category} from '../src/shots/card';
import {INTENT_IDS, type Intent} from '../src/styles/intents';

const args = process.argv.slice(2);
const opt = (k: string) => (args.includes(`--${k}`) ? args[args.indexOf(`--${k}`) + 1] : undefined);
const [cmd = 'list', id] = args.filter((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'));
try {
  if (cmd === '--help' || args.includes('--help')) { console.log('vp shots [list] [--intent <i>] [--category <c>] [--json] | vp shots show <id>'); process.exit(0); }
  const {cards, problems} = loadCards(platformRoot());
  for (const p of problems) console.error(`  ${p}`);
  if (cmd === 'show') {
    const c = cards.find((x) => x.id === id);
    if (!c) throw new Error(`no card "${id}" (vp shots list)`);
    if (args.includes('--json')) { console.log(JSON.stringify(c, null, 2)); process.exit(0); }
    console.log(`${c.id}: ${c.title} (${c.category}; ${c.intents.join(', ')}; ${c.length[0]}-${c.length[1]} s; made as ${c.made}${c.hits ? `; ${c.hits} beat hit(s)` : ''})`);
    console.log(`  ${c.summary}\n  fits: ${c.fits}\n  moves: ${c.moves.join(', ')}${c.kit.length ? `\n  kit: ${c.kit.join(', ')}` : ''}\n  at most ${c.maxPerVideo} a video`);
    for (const s of c.steps) console.log(`  ${String(Math.round(s.at * 100)).padStart(3)}%  ${s.what}`);
    for (const p of c.pitfalls) console.log(`  avoid: ${p}`);
    if (c.example) console.log(`  example: ${JSON.stringify(c.example)}`);
    process.exit(0);
  }
  if (cmd !== 'list') throw new Error(`unknown "${cmd}": vp shots [list] | vp shots show <id>`);
  const intent = opt('intent') as Intent | undefined, category = opt('category') as Category | undefined;
  if (intent && !INTENT_IDS.includes(intent)) throw new Error(`no intent "${intent}" (${INTENT_IDS.join(', ')})`);
  if (category && !(category in CATEGORIES)) throw new Error(`no category "${category}" (${Object.keys(CATEGORIES).join(', ')})`);
  const list = cardsFor(cards, {intent, category});
  if (args.includes('--json')) { console.log(JSON.stringify(list, null, 1)); process.exit(0); }
  for (const c of list) console.log(`${c.id.padEnd(18)} ${c.category.padEnd(8)} ${c.intents.join('/').padEnd(22)} ${`${c.length[0]}-${c.length[1]}s`.padEnd(7)} ${c.summary}`);
  console.log(`${list.length} card(s)`);
} catch (e) { console.error(`vp shots: ${(e as Error).message}`); process.exit(1); }
