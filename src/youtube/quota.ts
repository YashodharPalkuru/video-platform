/**
 * A local count of the YouTube Data API quota this computer spent today, per Google account. YouTube gives no API for
 * "units left", so the studio counts its own calls (the table in limits.ts) and refuses a bulk job that would pass the
 * daily cap. The day is YouTube's: it resets at midnight Pacific time.
 * File: ~/.config/video-platform/youtube/quota/<account>.json
 */
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {configDir} from './auth';
import {DAILY_UNITS, DAILY_UPLOADS, QUOTA, type ApiMethod} from './limits';

export type QuotaDay = {day: string; units: number; uploads: number; calls: Record<string, number>};

/** YYYY-MM-DD in Pacific time (the quota day). */
export const quotaDay = (now = new Date()) => new Intl.DateTimeFormat('en-CA', {timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit'}).format(now);

const file = (account: string) => join(configDir(), 'quota', `${account.replace(/[^\w.-]+/g, '-')}.json`);

export const readQuota = (account: string, now = new Date()): QuotaDay => {
  const day = quotaDay(now);
  try {
    const j = existsSync(file(account)) ? JSON.parse(readFileSync(file(account), 'utf8')) as QuotaDay : null;
    if (j && j.day === day) return j;
  } catch { /* a broken file counts as a fresh day */ }
  return {day, units: 0, uploads: 0, calls: {}};
};

/** Count one call. Unknown methods count 0 (reads we did not price are 1 unit; better to undercount than block). */
export const spend = (account: string, method: string, n = 1, now = new Date()) => {
  const q = readQuota(account, now);
  const m = QUOTA[method as ApiMethod];
  if (method === 'videos.insert') q.uploads += n; else q.units += (m?.units ?? 0) * n;
  q.calls[method] = (q.calls[method] ?? 0) + n;
  mkdirSync(join(configDir(), 'quota'), {recursive: true});
  writeFileSync(file(account), JSON.stringify(q) + '\n');
  return q;
};

export const quotaLeft = (q: QuotaDay) => ({units: Math.max(0, DAILY_UNITS - q.units), uploads: Math.max(0, DAILY_UPLOADS - q.uploads)});

/** Units a list of calls costs. */
export const costOf = (calls: Partial<Record<ApiMethod, number>>) =>
  Object.entries(calls).reduce((t, [m, n]) => t + (m === 'videos.insert' ? 0 : QUOTA[m as ApiMethod].units * (n ?? 0)), 0);

/** Refuses work that would pass today's cap: a clear sentence instead of a quotaExceeded halfway through. */
export const quotaProblem = (q: QuotaDay, units: number) =>
  units > quotaLeft(q).units ? `that needs about ${units} YouTube quota units and ${quotaLeft(q).units} are left today (it resets at midnight Pacific time)` : null;
