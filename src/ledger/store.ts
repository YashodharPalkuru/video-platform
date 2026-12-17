/** Ledger file I/O (Node). Append-only JSONL: safe to append from several processes, easy to read and diff. */
import {appendFileSync, existsSync, mkdirSync, readFileSync} from 'node:fs';
import {dirname} from 'node:path';
import {parseCostLedger, type CostEntry} from './entry';
import {perRunClaude} from './claude';

/** Every line, with old studio-chat running totals turned into each answer's own share (perRunClaude). */
export const readCostLedger = (file: string): CostEntry[] => (existsSync(file) ? perRunClaude(parseCostLedger(readFileSync(file, 'utf8')).entries) : []);

/** Append one entry. A queue job id from VP_QUEUE_JOB is added so queue reports can attribute the cost. */
export const appendCostEntry = (file: string, e: CostEntry, env: Record<string, string | undefined> = process.env) => {
  mkdirSync(dirname(file), {recursive: true});
  const job = e.job ?? env.VP_QUEUE_JOB;
  appendFileSync(file, JSON.stringify(job ? {...e, job} : e) + '\n'); // one write() per line: concurrent appends don't interleave
};
