/**
 * A shot list held to its cards: the card exists, the shot's intent is one the card serves, the shot is as long as
 * the card needs, no card more often than its limit or twice in a row, and a scene card is a scene. Browser-safe.
 */
import type {ShotCard} from './card';

export type CardShot = {id: string; card?: string; intent?: string; scene?: string};

export const shotCardProblems = (shots: CardShot[], cards: ShotCard[], times: Map<string, readonly [number, number]> = new Map()): string[] => {
  const byId = new Map(cards.map((c) => [c.id, c]));
  const out: string[] = [];
  const used = new Map<string, number>();
  shots.forEach((sh, i) => {
    if (!sh.card) return;
    const c = byId.get(sh.card);
    if (!c) { out.push(`shot ${sh.id}: no shot card "${sh.card}" (vp shots list)`); return; }
    used.set(c.id, (used.get(c.id) ?? 0) + 1);
    if (sh.intent && !c.intents.includes(sh.intent as never)) out.push(`shot ${sh.id}: card ${c.id} is for ${c.intents.join('/')}, not "${sh.intent}"`);
    if (c.made === 'scene' && !sh.scene) out.push(`shot ${sh.id}: card ${c.id} is drawn as a scene: set "scene"`);
    if (i > 0 && shots[i - 1].card === sh.card) out.push(`shot ${sh.id}: card ${c.id} twice in a row`);
    const span = times.get(sh.id);
    if (span) {
      const sec = span[1] - span[0];
      if (sec < c.length[0] - 0.05) out.push(`shot ${sh.id}: ${sec.toFixed(1)} s is too short for ${c.id} (at least ${c.length[0]} s)`);
      if (sec > c.length[1] + 0.05) out.push(`shot ${sh.id}: ${sec.toFixed(1)} s is too long for ${c.id} (at most ${c.length[1]} s): split the line`);
    }
  });
  for (const [id, n] of used) { const c = byId.get(id)!; if (n > c.maxPerVideo) out.push(`card ${id} used ${n} times: at most ${c.maxPerVideo} a video`); }
  return out;
};
