/** `vp check --stage upload` as a function, for gates in other commands (same rules as cli/facts.ts). */
import {existsSync, readFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {Storyboard} from '../src/schema/storyboard';
import {ClaimsSheet, type Stage} from '../src/factcheck/claims';
import {check, type Issue} from '../src/factcheck/check';
import {loadChannel, loadRegistry, PUBLIC, storyboardPath} from './channel';

export const factIssues = async (video: string, stage: Stage): Promise<Issue[]> => {
  const ch = loadChannel();
  const sbPath = resolve(storyboardPath(video));
  if (!existsSync(sbPath)) return [{level: 'error', code: 'NO_STORYBOARD', message: `no storyboard at ${sbPath}`}];
  const sb = Storyboard.safeParse(JSON.parse(readFileSync(sbPath, 'utf8')));
  if (!sb.success) return [{level: 'error', code: 'STORYBOARD_INVALID', message: 'storyboard is not schema-valid (vp validate)'}];
  const cp = join(dirname(sbPath), 'claims.json');
  const sheet = existsSync(cp) ? ClaimsSheet.safeParse(JSON.parse(readFileSync(cp, 'utf8'))) : null;
  if (sheet && !sheet.success) return [{level: 'error', code: 'CLAIMS_INVALID', message: 'claims.json is not schema-valid'}];
  const voice: Record<string, any> = {};
  for (const l of ch.languages) { const f = join(PUBLIC(), 'voice', sb.data.meta.slug, l, 'manifest.json'); if (existsSync(f)) voice[l] = JSON.parse(readFileSync(f, 'utf8')); }
  const facts = Object.fromEntries(Object.entries(await loadRegistry()).filter(([, e]) => e.facts).map(([k, e]) => [k, e.facts!]));
  const {targetMinutes: _, ...rules} = ch.factcheck;
  return check(sb.data, sheet?.data ?? null, {stage, voice, langs: sb.data.meta.langs, rules, facts});
};
