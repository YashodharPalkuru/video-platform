/**
 * The Analytics screen: how each video did on YouTube (performance/history.csv, written by `vp analytics`) and what it
 * cost to make (the cost ledger). Claude runs on a plan are shown at no cost with their API value beside them: they
 * are not a bill. Node-only (reads files).
 */
import {existsSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import type {Channel} from '../schema/channel';
import type {Analytics} from './api-types';
import {readCostLedger} from '../ledger/store';
import {costOf, resolvePricing} from '../ledger/prices';
import {parseCsv} from '../youtube/analytics';
import type {CostEntry} from '../ledger/entry';

const num = (s?: string) => (s === undefined || s === '' || isNaN(Number(s)) ? undefined : Number(s));

export const channelAnalytics = (root: string, ch: Channel, videos: {slug: string; title: string; published: boolean}[], focus?: string, now = new Date()): Analytics => {
  const pricing = resolvePricing(ch.costs ?? {});
  const entries = readCostLedger(join(root, ch.paths.ledger));
  const usd = (e: CostEntry) => (e.kind === 'claude' || e.kind === 'agent' ? 0 : costOf(e, pricing.prices).usd);
  const month = now.toISOString().slice(0, 7);
  const inMonth = entries.filter((e) => e.at.startsWith(month));
  const hist = join(root, ch.paths.performance, 'history.csv');
  const rows = existsSync(hist) ? parseCsv(readFileSync(hist, 'utf8')) : [];
  const head = rows[0] ?? [];
  const col = (r: string[], k: string) => r[head.indexOf(k)];
  const perf = new Map(rows.slice(1).filter((r) => col(r, 'lang') === undefined || col(r, 'lang') === ch.baseLanguage || !col(r, 'lang')).map((r) => [col(r, 'slug'), r]));
  const list = videos.map((v) => {
    const r = perf.get(v.slug);
    const cost = entries.filter((e) => e.slug === v.slug).reduce((t, e) => t + usd(e), 0);
    const views = r ? num(col(r, 'views_28d')) ?? num(col(r, 'views_7d')) : undefined;
    return {slug: v.slug, title: v.title, views, avgViewPct: r ? num(col(r, 'avg_pct')) : undefined, costUsd: +cost.toFixed(2),
      ...(views ? {costPer1k: +((cost / views) * 1000).toFixed(2)} : {}), published: v.published};
  });
  const pick = focus ?? videos.find((v) => !v.published)?.slug ?? videos[0]?.slug;
  const breakdown = pick ? (() => {
    const mine = entries.filter((e) => e.slug === pick);
    const sum = (f: (e: CostEntry) => boolean) => mine.filter(f);
    const claude = sum((e) => e.kind === 'claude' || e.kind === 'agent');
    const voice = sum((e) => e.provider === 'elevenlabs');
    const images = sum((e) => e.kind === 'image');
    const render = sum((e) => e.kind === 'render');
    const api = claude.reduce((t, e) => t + (e.apiEquivalentUsd ?? 0), 0);
    return {slug: pick, lines: [
      {label: 'Claude (research, story, chat)', detail: `On your Claude plan · ${claude.length} answers${api ? ` · API value $${api.toFixed(2)}` : ''}`, usd: 0},
      {label: 'ElevenLabs voice', detail: `${voice.reduce((t, e) => t + (e.chars ?? 0), 0).toLocaleString('en-US')} characters, ${voice.length} takes`, usd: +voice.reduce((t, e) => t + usd(e), 0).toFixed(2)},
      {label: 'Images', detail: `On your ${ch.explainer?.images === 'agy' ? 'Google (Gemini)' : 'ChatGPT'} plan · ${images.length} images`, usd: +images.reduce((t, e) => t + usd(e), 0).toFixed(2)},
      {label: 'Rendering', detail: `This computer · ${Math.round(render.reduce((t, e) => t + (e.seconds ?? 0), 0) / 60)} min`, usd: +render.reduce((t, e) => t + usd(e), 0).toFixed(2)},
    ]};
  })() : null;
  const viewsAll = list.reduce((t, v) => t + (v.views ?? 0), 0);
  const pcts = list.flatMap((v) => (v.avgViewPct !== undefined ? [v.avgViewPct] : []));
  return {
    channel: ch.name, sample: false,
    totals: {...(perf.size ? {views28d: viewsAll} : {}), ...(pcts.length ? {avgViewPct: Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length)} : {}),
      spentThisMonthUsd: +inMonth.reduce((t, e) => t + usd(e), 0).toFixed(2), videosThisMonth: new Set(inMonth.map((e) => e.slug).filter((s) => videos.some((v) => v.slug === s))).size},
    daily: [], videos: list, breakdown,
  };
};

/** Money and Claude use for the dashboard: this month's spend by kind, and per video what it cost and Claude's API value. */
export type ChannelCosts = {
  month: string; spentUsd: number; claudeUsd: number;
  lines: {label: string; detail: string; usd: number}[];
  /** Per video, all time: total paid, Claude's API value, and what the paid part was for. */
  videos: Record<string, {costUsd: number; claudeUsd: number; claudeRuns: number; voiceUsd: number; voiceChars: number; musicUsd: number; images: number; imagesUsd: number; renderMin: number; otherUsd: number}>;
};
export const channelCosts = (root: string, ch: Channel, now = new Date()): ChannelCosts => {
  const pricing = resolvePricing(ch.costs ?? {});
  const entries = readCostLedger(join(root, ch.paths.ledger)); // Claude lines already per answer (perRunClaude)
  const agent = (e: CostEntry) => e.kind === 'claude' || e.kind === 'agent';
  const usd = (e: CostEntry) => (agent(e) ? 0 : costOf(e, pricing.prices).usd);
  const month = now.toISOString().slice(0, 7);
  const inMonth = entries.filter((e) => e.at.startsWith(month));
  const sum = (xs: CostEntry[]) => +xs.reduce((t, e) => t + usd(e), 0).toFixed(2);
  const of = (f: (e: CostEntry) => boolean) => inMonth.filter(f);
  const voice = of((e) => !agent(e) && e.provider === 'elevenlabs' && (e.kind === 'voice' || e.kind === 'audition'));
  const music = of((e) => !agent(e) && e.provider === 'elevenlabs' && e.kind === 'music');
  const images = of((e) => e.kind === 'image');
  const render = of((e) => e.kind === 'render');
  const known = new Set([...voice, ...music, ...images, ...render]);
  const other = of((e) => !agent(e) && !known.has(e));
  const mins = (xs: CostEntry[]) => { const m = Math.round(xs.reduce((t, e) => t + (e.seconds ?? 0), 0) / 60); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };
  const n = (x: number, one: string) => `${x} ${one}${x === 1 ? '' : 's'}`;
  const lines = [
    {label: 'ElevenLabs voice', detail: `${voice.reduce((t, e) => t + (e.chars ?? 0), 0).toLocaleString('en-US')} characters · ${n(voice.length, 'take')}`, usd: sum(voice)},
    ...(music.length ? [{label: 'ElevenLabs music', detail: `${n(music.length, 'track')} · ${mins(music)}`, usd: sum(music)}] : []),
    {label: 'Images', detail: `${n(images.length, 'image')}${sum(images) ? '' : ` on your ${ch.explainer?.images === 'agy' ? 'Google (Gemini)' : 'ChatGPT'} plan`}`, usd: sum(images)},
    {label: 'Rendering', detail: `This computer · ${mins(render)}`, usd: sum(render)},
    ...(sum(other) ? [{label: 'Other', detail: n(other.length, 'line'), usd: sum(other)}] : []),
  ];
  const videos: ChannelCosts['videos'] = {};
  for (const e of entries) {
    const v = (videos[e.slug] ??= {costUsd: 0, claudeUsd: 0, claudeRuns: 0, voiceUsd: 0, voiceChars: 0, musicUsd: 0, images: 0, imagesUsd: 0, renderMin: 0, otherUsd: 0});
    if (agent(e)) { v.claudeUsd += e.apiEquivalentUsd ?? 0; v.claudeRuns++; continue; }
    const u = usd(e); v.costUsd += u;
    if (e.provider === 'elevenlabs' && (e.kind === 'voice' || e.kind === 'audition')) { v.voiceUsd += u; v.voiceChars += e.chars ?? 0; }
    else if (e.provider === 'elevenlabs' && e.kind === 'music') v.musicUsd += u;
    else if (e.kind === 'image') { v.images++; v.imagesUsd += u; }
    else if (e.kind === 'render') v.renderMin += (e.seconds ?? 0) / 60;
    else v.otherUsd += u;
  }
  for (const v of Object.values(videos)) for (const k of Object.keys(v) as (keyof typeof v)[]) v[k] = k === 'renderMin' ? Math.round(v[k]) : +v[k].toFixed(2);
  return {month, spentUsd: sum(inMonth), claudeUsd: +inMonth.filter(agent).reduce((t, e) => t + (e.apiEquivalentUsd ?? 0), 0).toFixed(2), lines, videos};
};
