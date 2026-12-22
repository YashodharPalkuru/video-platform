/**
 * One idea scout for one channel (Node): gathers what the channel knows, asks Claude (read-only plus web search, on the
 * owner's Claude login), keeps the best ideas in ideas/ideas.json and writes the run's API-equivalent price to the
 * channel ledger. A lock file keeps the studio, the launcher's timer and the owner's "Scout now" from running twice.
 */
import {existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import type {Channel} from '../schema/channel';
import {listVideos, videoTitle} from '../studio/channels';
import {bibleFile, episodesOf, listSeries, readDropped, readVideoSeries} from '../series/series';
import {readRecord} from '../youtube/record';
import {claudeOnce, type ClaudeRun} from '../studio/onboard';
import {agentEntry, appendCostEntry, claudeEntry, readCostLedger, zeroTokens} from '../ledger';
import {parseModelRef, priceFor, tokensUsd} from '../agents';
import {blockedTitles, ideasConfig, isDue, mergeScout, parseScout, scoutPrompt, seriesDue, type IdeasFile, type ScoutMaterial} from './ideas';
import {readIdeas, writeIdeas} from './store';

const read = (f: string, max = 4000) => { try { return readFileSync(f, 'utf8').slice(0, max); } catch { return undefined; } };
const LOCK = 'ideas/.scout.lock';
const LOCK_MAX_MS = 25 * 60_000;

/** When the video went (or goes) out: the base-language upload's schedule or upload time. */
export const releasedAt = (root: string, ch: Channel, slug: string) => {
  const f = join(root, ch.paths.videos, slug, 'publish', 'youtube.json');
  if (!existsSync(f)) return undefined;
  try { const u = readRecord(f).uploads[ch.baseLanguage]; return u?.live?.publishAt ?? u?.publishAt ?? u?.uploadedAt; } catch { return undefined; }
};

export const channelVideos = (root: string, ch: Channel) => listVideos(root, ch).map((slug) => {
  const dir = join(root, ch.paths.videos, slug);
  const s = readVideoSeries(dir), d = readDropped(dir), r = releasedAt(root, ch, slug);
  return {slug, title: videoTitle(dir, slug), ...(s.series ? {series: s.series, ...(s.episode ? {episode: s.episode} : {})} : {}), ...(r ? {published: true, releasedAt: r} : {}), ...(d ? {dropped: d} : {})};
});

export const seriesOf = (root: string, ch: Channel, now: Date) => listSeries(root).map((s) => {
  const eps = episodesOf(join(root, ch.paths.videos), s.id).map((e) => ({episode: e.episode, releasedAt: releasedAt(root, ch, e.slug)}));
  return {...seriesDue(s, eps, now), ...(s.about ? {about: s.about} : {}), ...((): {bible?: string} => { const b = read(bibleFile(root, s.id), 2000); return b ? {bible: b} : {}; })()};
});

export const material = (root: string, ch: Channel, file: IdeasFile, now: Date): ScoutMaterial => {
  const cfg = ideasConfig(ch.ideas);
  const claudeMd = read(join(root, 'CLAUDE.md'), 6000);
  const howTo = claudeMd?.split('## How this channel explains')[1];
  const hist = read(join(root, ch.paths.performance, 'history.csv'), 200_000);
  const lessons = [read(join(root, ch.paths.lessons, 'topic.md')), read(join(root, ch.paths.lessons, 'youtube.md'))].filter(Boolean).join('\n');
  return {
    channel: {name: ch.name, language: ch.baseLanguage, topics: cfg.topics, sources: cfg.sources, news: cfg.news,
      ...(ch.audience.level || ch.audience.niche ? {audience: [ch.audience.level, ch.audience.niche, ch.audience.country].filter(Boolean).join(', ')} : {}),
      ...(ch.description ? {about: ch.description} : {})},
    ...((): {playbook?: string} => { const p = [howTo, read(join(root, 'playbook', 'topics.md'), 2000)].filter(Boolean).join('\n'); return p ? {playbook: p} : {}; })(),
    series: seriesOf(root, ch, now),
    videos: channelVideos(root, ch),
    ...(hist ? {numbers: [hist.split('\n')[0], ...hist.trim().split('\n').slice(1).slice(-40)].join('\n')} : {}),
    ...(lessons ? {lessons} : {}),
    ideas: file.ideas.filter((i) => i.status !== 'new').map((i) => ({title: i.title, status: i.status, ...(i.dropped?.reason ? {reason: i.dropped.reason} : {})})),
    now: now.toISOString().slice(0, 16).replace('T', ' ') + ' UTC',
    count: cfg.count,
  };
};

/** Taken when free or stale; false while another scout runs on this channel. */
const takeLock = (root: string) => {
  const f = join(root, LOCK);
  if (existsSync(f) && Date.now() - statSync(f).mtimeMs < LOCK_MAX_MS) return false;
  mkdirSync(dirname(f), {recursive: true});
  writeFileSync(f, String(process.pid));
  return true;
};
export const scoutRunning = (root: string) => { const f = join(root, LOCK); return existsSync(f) && Date.now() - statSync(f).mtimeMs < LOCK_MAX_MS; };

export type ScoutResult = {ran: boolean; skipped?: string; kept?: number; repeats?: string[]; error?: string};
/**
 * Scout one channel. `ifDue`: only when a run time has passed since the last run (the timers); off for the owner's
 * Scout now. Never throws for a Claude failure: the run is recorded as failed and the next run time tries again.
 */
export const scout = async (root: string, ch: Channel, run: ClaudeRun, o: {ifDue?: boolean; by: 'schedule' | 'owner'; now?: Date}): Promise<ScoutResult> => {
  const now = o.now ?? new Date();
  const cfg = ideasConfig(ch.ideas);
  if (!cfg.enabled && o.by === 'schedule') return {ran: false, skipped: 'ideas are off for this channel (channel.yaml ideas.enabled)'};
  if (o.ifDue && !isDue(readIdeas(root), now, cfg.times)) return {ran: false, skipped: 'not due yet'};
  if (!takeLock(root)) return {ran: false, skipped: 'a scout is already running'};
  const model = cfg.model ?? run.model ?? 'opus';
  try {
    // Checked again under the lock: another timer may have finished a run between the check above and the lock.
    if (o.ifDue && !isDue(readIdeas(root), now, cfg.times)) return {ran: false, skipped: 'not due yet'};
    const before = readIdeas(root);
    const m = material(root, ch, before, now);
    let cost: {usd?: number; session?: string; models?: string[]; tokens?: ReturnType<typeof zeroTokens>} = {};
    let answer: string;
    try {
      answer = await claudeOnce({...run, model, step: 'idea scout'}, scoutPrompt(m), root, [], 15 * 60_000,
        {research: true, onResult: (e) => { cost = {usd: e.costUsd, session: e.session, models: e.models, tokens: e.tokens}; }});
    } catch (e) {
      const f = readIdeas(root);
      writeIdeas(root, {...f, runs: [...f.runs, {at: now.toISOString(), ok: false, error: (e as Error).message.slice(0, 300), model, by: o.by}]});
      return {ran: true, error: (e as Error).message};
    }
    let entry: number | undefined;
    const agent = parseModelRef(model).agent;
    if (agent !== 'claude' && cost.tokens) {
      try {
        const usd = tokensUsd(cost.tokens, priceFor(cost.models?.[0] ?? parseModelRef(model).model, ch.agents?.prices));
        appendCostEntry(join(root, ch.paths.ledger), agentEntry({at: new Date().toISOString(), agent, slug: '_ideas', step: 'ideas', session: cost.session, model: parseModelRef(model).model, tokens: cost.tokens, usd}));
        entry = usd;
      } catch { /* the ideas matter more than their ledger line */ }
    } else if (cost.usd !== undefined) {
      try {
        const lf = join(root, ch.paths.ledger);
        const e = claudeEntry({at: new Date().toISOString(), slug: '_ideas', step: 'ideas', session: cost.session, models: cost.models, totalUsd: cost.usd, total: cost.tokens ?? zeroTokens()}, readCostLedger(lf));
        appendCostEntry(lf, e); entry = e.apiEquivalentUsd;
      } catch { /* the ideas matter more than their ledger line */ }
    }
    const seriesIds = m.series.map((s) => s.id);
    let fresh;
    try { fresh = parseScout(answer, seriesIds); } catch (e) {
      const f = readIdeas(root);
      writeIdeas(root, {...f, runs: [...f.runs, {at: now.toISOString(), ok: false, error: (e as Error).message, model, by: o.by, ...(entry !== undefined ? {apiUsd: entry} : {})}]});
      return {ran: true, error: (e as Error).message};
    }
    // Re-read: the owner may have saved or dropped an idea while Claude worked.
    const cur = readIdeas(root);
    const merged = mergeScout(cur, fresh, blockedTitles(cur, m.videos, now), cfg.count, now.toISOString());
    writeIdeas(root, {...merged.file, runs: [...cur.runs, {at: now.toISOString(), ok: true, model, by: o.by, kept: merged.kept, ...(merged.repeats.length ? {repeats: merged.repeats} : {}), ...(entry !== undefined ? {apiUsd: entry} : {})}]});
    return {ran: true, kept: merged.kept, repeats: merged.repeats};
  } finally {
    rmSync(join(root, LOCK), {force: true});
  }
};
