/** Ledger file I/O (Node). Append-only JSONL: safe to append from several processes, easy to read and diff. */
import {appendFileSync, existsSync, mkdirSync, readFileSync} from 'node:fs';
import {dirname} from 'node:path';
import {parseCostLedger, type CostEntry} from './entry';
import {perRunClaude} from './claude';

/** Every line, with old studio-chat running totals turned into each answer's own share (perRunClaude). */
export const readCostLedger = (file: string): CostEntry[] => (existsSync(file) ? perRunClaude(parseCostLedger(readFileSync(file, 'utf8')).entries) : []);

/** Append one entry. */
export const appendCostEntry = (file: string, e: CostEntry) => {
  mkdirSync(dirname(file), {recursive: true});
  appendFileSync(file, JSON.stringify(e) + '\n'); // one write() per line: concurrent appends don't interleave
};
