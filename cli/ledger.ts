/** Local spend ledger for paid voice providers: one JSON line per generated clip. Read for the monthly cap. */
import {loadChannel} from './channel';
import {appendFileSync, existsSync, mkdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {LedgerEntry, parseLedger} from '../src/engine/gates';

export const LEDGER = process.env.VOICE_LEDGER ?? loadChannel().paths.ledger;
export const readLedger = (): LedgerEntry[] => (existsSync(LEDGER) ? parseLedger(readFileSync(LEDGER, 'utf8')) : []);
export const logLedger = (e: LedgerEntry) => {
  mkdirSync(join(LEDGER, '..'), {recursive: true});
  appendFileSync(LEDGER, JSON.stringify(e) + '\n');
};
