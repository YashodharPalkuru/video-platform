/** The channel's singer: their Sa, kept once so that no later video has to find it again. <channel>/singer.json. */
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {z} from 'zod';

export const SINGER_FILE = 'singer.json';
const Singer = z.object({/** Hz. */ sa: z.number().min(60).max(600), /** The video it was heard in, or "given". */ from: z.string()}).strict();
export type Singer = z.infer<typeof Singer>;
export const readSinger = (channel: string): Singer | undefined => { const f = join(channel, SINGER_FILE); return existsSync(f) ? Singer.parse(JSON.parse(readFileSync(f, 'utf8'))) : undefined; };
export const writeSinger = (channel: string, s: Singer) => writeFileSync(join(channel, SINGER_FILE), JSON.stringify(Singer.parse({...s, sa: +s.sa.toFixed(1)}), null, 2) + '\n');
