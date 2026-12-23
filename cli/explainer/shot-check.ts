/** A video's shot list against SHOT_CHECKS (src/explainer/check.ts), and how the result is said. */
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {hostVoiceProblem, readHost} from '../../src/explainer/host-take';
import {checkShots, notMadeYet, type CheckResult} from '../../src/explainer/check';
import {sceneNamed} from '../../src/explainer/scene-code';
import type {ShotList} from '../../src/explainer/shots';
import {platformRoot} from '../../src/scaffold/channel';
import {kitMissing, scenesDir} from '../../src/scaffold/scenes';
import {loadCards} from '../../src/shots/library';
import {loadFormats, loadStyles} from '../../src/styles/library';
import {readJson} from './command';
import {idOf, type VideoContext} from './video';

/** Holds a shot list to everything in SHOT_CHECKS; card and scene lengths count once the shots have times. */
export const check = ({f, ch, channelStyle, endCard}: VideoContext, s: ShotList, o: {timed?: boolean} = {}): CheckResult => checkShots({
  list: s, exists: (rel) => existsSync(join(f.dir, rel)), written: sceneNamed(scenesDir(process.cwd(), ch)),
  times: new Map(o.timed !== false && existsSync(f.times) ? (readJson(f.times) as [string, number, number][]).map(([id, a, b]) => [id, [a, b] as const]) : []),
  cards: () => loadCards(platformRoot()).cards, styles: () => new Map(loadStyles(platformRoot()).map((x) => [x.id, x.spec])),
  base: idOf(f.style), format: loadFormats(platformRoot()).find((x) => x.id === idOf(f.format))?.spec, guests: channelStyle?.guests,
  kitMissing: () => kitMissing(scenesDir(process.cwd(), ch)), endCard: endCard(),
  ...(o.timed !== false ? {host: readHost(f), hostVoice: existsSync(f.voice) ? hostVoiceProblem(f) : undefined} : {}),
});
export const sayAdvice = (advice: string[]) => { for (const x of advice) console.log(`  advice (not a problem; fine when the owner asked for it): ${x}`); };
/** The voice just set the real shot times: a card's length was chosen from an estimate, so say now which no longer fit, not after the build. */
export const sayMisfits = (c: VideoContext, s: ShotList) => {
  const r = check(c, s), p = [...r.block, ...r.fix].filter((x) => !notMadeYet(x));
  if (p.length) console.log(`with this voice ${p.length} shot problem(s), fix in shots.json before the look (another card or scene, or join shots; keep the words, they are voiced): ${p.join('; ')}`);
  sayAdvice(r.advice);
};
