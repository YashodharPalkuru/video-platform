/**
 * Remembers an answer worked out from files until one of them changes: Home asks for every video every few seconds, and
 * almost none of them moved. A stamp is each path's time and size; `maxMs` bounds what a stamp cannot see (a file
 * rewritten deep inside a folder). Node-only.
 */
import {statSync} from 'node:fs';

const stampOf = (paths: string[]) => paths.map((p) => { try { const s = statSync(p); return `${s.mtimeMs}:${s.size}`; } catch { return '-'; } }).join('|');
export class FileMemo<T> {
  private kept = new Map<string, {stamp: string; until: number; value: T}>();
  constructor(private maxMs = 60_000, private now: () => number = Date.now) {}
  get(key: string, paths: string[], make: () => T): T {
    const stamp = stampOf(paths), was = this.kept.get(key);
    if (was && was.stamp === stamp && this.now() < was.until) return was.value;
    const value = make();
    // Spread over the second half of the time, so a whole library does not come due in one request.
    this.kept.set(key, {stamp, until: this.now() + this.maxMs * (0.5 + Math.random() / 2), value});
    return value;
  }
}
