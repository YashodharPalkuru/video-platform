/** Reads the known pieces: the platform's (templates/pieces) and the channel's own (<channel>/pieces), which win on the same id. Node only (fs). */
import {existsSync, readdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {Piece} from './pieces';

const read = (dir: string): Piece[] => (existsSync(dir) ? readdirSync(dir).filter((x) => x.endsWith('.json')).sort() : []).map((x) => {
  const r = Piece.safeParse(JSON.parse(readFileSync(join(dir, x), 'utf8')));
  if (!r.success) throw new Error(`${join(dir, x)}: ${r.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}`);
  if (`${r.data.id}.json` !== x) throw new Error(`${join(dir, x)}: id "${r.data.id}" is not its file name`);
  return r.data;
});
export const loadPieces = (platform: string, channel?: string): Piece[] =>
  [...new Map([...read(join(platform, 'templates', 'pieces')), ...(channel ? read(join(channel, 'pieces')) : [])].map((p) => [p.id, p])).values()];
