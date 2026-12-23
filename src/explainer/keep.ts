/** "Still fine": someone looked at a step whose source changed after it, and keeps it (checked.json: step -> when). Node-only. */
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {FRESH_RULES} from './freshness';

export const KEEPABLE = [...new Set(FRESH_RULES.filter((r) => r.level === 'check').map((r) => r.step))];
export const keepStep = (file: string, step: string, now = new Date()) => {
  if (!KEEPABLE.includes(step)) throw new Error(`only ${KEEPABLE.join(', ')} can be kept; any other step that is out of date has to be done again`);
  const was = (() => { try { return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}; } catch { return {}; } })();
  writeFileSync(file, JSON.stringify({...was, [step]: now.toISOString()}, null, 1) + '\n');
};
