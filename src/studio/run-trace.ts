/**
 * The studio's own runs in the harness's list (`vp harness runs`): each job it starts (voice, images, builds, scenes,
 * Shorts, audit, uploads) and each one-off AI call (names, ideas, style guides, instructions). One small file per run in
 * the harness's trace format, <channel>/.harness/runs/<run>/trace.jsonl: a start and an end line, no prompt, no answer.
 * Only for channels with the harness on. A trace is a record, never a gate: a failure to write it is ignored.
 */
import {appendFileSync, existsSync, mkdirSync, readFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {parse} from 'yaml';
import type {Tokens} from '../ledger/claude';

export type RunRecord = {engine: string; step: string; slug?: string; startedAt: string; endedAt?: string; ok: boolean; note?: string;
  usage?: {model?: string; session?: string; tokens: Tokens; usd?: number}};

const harnessOn = (root: string) => {
  try {
    const f = ['channel.yaml', 'channel.yml'].map((x) => join(root, x)).find((x) => existsSync(x));
    return !!f && !!(parse(readFileSync(f, 'utf8')) as {explainer?: {harness?: unknown}})?.explainer?.harness;
  } catch { return false; }
};

export const recordRun = (root: string, r: RunRecord): string | undefined => {
  if (!harnessOn(root)) return undefined;
  try {
    const end = r.endedAt ?? new Date().toISOString(), slug = r.slug ?? '-';
    const run = `${r.startedAt.replace(/[-:.TZ]/g, '').slice(0, 14)}-${r.engine}-${r.step.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)}-${Math.random().toString(36).slice(2, 6)}`;
    const dir = join(root, '.harness', 'runs', run);
    mkdirSync(dir, {recursive: true});
    const u = r.usage;
    const lines = [
      {t: 'run-start', at: r.startedAt, run, engine: r.engine, step: r.step, slug},
      {t: 'run-end', at: end, run, ok: r.ok, ms: Math.max(0, Date.parse(end) - Date.parse(r.startedAt)), ...(r.note ? {note: r.note.slice(0, 200)} : {}),
        // input counts the whole prompt and cached the part of it that was read from the cache, as the harness's own runs do
        ...(u ? {usage: {...(u.session ? {session: u.session} : {}), ...(u.model ? {model: u.model} : {}), input: u.tokens.input + u.tokens.cacheRead + u.tokens.cacheWrite, output: u.tokens.output, cached: u.tokens.cacheRead, turns: 1, ...(u.usd !== undefined ? {usd: u.usd} : {})}} : {})},
    ];
    appendFileSync(join(dir, 'trace.jsonl'), lines.map((l) => `${JSON.stringify(l)}\n`).join(''));
    return run;
  } catch { return undefined; }
};

/** A ledger line that cost money: not an agent, an audit or images on a plan, not a render on this computer. */
export const isCharge = (e: {provider: string; kind: string}) => !['claude', 'agent', 'render', 'audit'].includes(e.kind) && !e.provider.endsWith('-plan');

/** What paid providers charged for a video since a time, from the channel's ledger, in words (agents on a plan and renders on this computer are free). */
export const chargesSince = (root: string, ledger: string, since: string, slug: string): string[] => {
  let text = '';
  try { text = readFileSync(resolve(root, ledger), 'utf8'); } catch { return []; }
  return text.split('\n').flatMap((l) => {
    try {
      const e = JSON.parse(l) as {at: string; provider: string; kind: string; slug: string; credits?: number; usd?: number};
      if (e.slug !== slug || Date.parse(e.at) < Date.parse(since) || !isCharge(e)) return [];
      return [`${e.provider} ${e.kind}${e.credits ? ` ${e.credits} credits` : e.usd ? ` $${e.usd}` : ''}`];
    } catch { return []; }
  });
};
