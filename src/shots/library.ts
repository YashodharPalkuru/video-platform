/** The shot card library on disk: templates/shots/<id>.json, each checked against src/shots/card.ts. Node only. */
import {existsSync, readdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {cardProblems, ShotCard} from './card';

export const cardsDir = (platform: string) => join(platform, 'templates', 'shots');

export const loadCards = (platform: string): {cards: ShotCard[]; problems: string[]} => {
  const dir = cardsDir(platform);
  if (!existsSync(dir)) return {cards: [], problems: []};
  const cards: ShotCard[] = [], problems: string[] = [];
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
    let c: ShotCard;
    try { c = ShotCard.parse(JSON.parse(readFileSync(join(dir, f), 'utf8'))); } catch (e) { throw new Error(`${join(dir, f)}: ${(e as Error).message}`); }
    if (`${c.id}.json` !== f) problems.push(`${f}: id "${c.id}" is not its file name`);
    problems.push(...cardProblems(c));
    cards.push(c);
  }
  return {cards, problems};
};
