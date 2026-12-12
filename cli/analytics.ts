/**
 * vp analytics <slug> [--lang xx]   pull a published video's numbers into videos/<slug>/performance/d<N>-<lang>.{json,md}
 * vp analytics --all                every video with an upload in videos/<slug>/publish/youtube.json
 *   --json                          print the data instead of a summary line
 * Also updates <paths.performance>/history.csv (one row per video and language). Lessons stay with the
 * video-performance skill and the owner. Sign in first: vp youtube login --for analytics (docs/youtube.md).
 */
import {existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {loadChannel} from './channel';
import {apiFor} from './youtube-session';
import {fetchVideoAnalytics, scenesFromPlan, signals, summaryMarkdown, upsertHistory} from '../src/youtube/analytics';
import {readRecord} from '../src/youtube/record';

const argv = process.argv.slice(2);
const flag = (k: string) => argv.includes(`--${k}`);
const arg = (k: string) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : undefined; };
const slugArg = argv.find((a, i) => !a.startsWith('--') && argv[i - 1] !== '--lang');
if (!slugArg && !flag('all')) { console.error('usage: vp analytics <slug> [--lang xx] | --all (see cli/analytics.ts)'); process.exit(2); }

const ch = loadChannel();
const recordOf = (slug: string) => readRecord(join(ch.paths.videos, slug, 'publish', 'youtube.json'));
const targets: {slug: string; lang: string; videoId: string}[] = [];
const slugs = flag('all') ? (existsSync(ch.paths.videos) ? readdirSync(ch.paths.videos).filter((s) => existsSync(join(ch.paths.videos, s, 'publish', 'youtube.json'))) : []) : [slugArg!];
for (const slug of slugs) for (const [lang, u] of Object.entries(recordOf(slug).uploads)) if (u.videoId && (!arg('lang') || arg('lang') === lang)) targets.push({slug, lang, videoId: u.videoId});
if (!targets.length) { console.error(`no uploaded video found${slugArg ? ` for ${slugArg}` : ''} (vp publish writes videos/<slug>/publish/youtube.json)`); process.exit(1); }

const api = apiFor(ch, 'analytics');
const historyFile = join(ch.paths.performance, 'history.csv');
let failed = 0;
for (const t of targets) {
  try {
    const a = await fetchVideoAnalytics(api, t.videoId);
    const planFile = join(ch.paths.out, t.slug, t.lang, 'plan.json');
    const scenes = existsSync(planFile) ? scenesFromPlan(JSON.parse(readFileSync(planFile, 'utf8'))) : [];
    const sig = signals(a, scenes);
    const dir = join(ch.paths.videos, t.slug, 'performance');
    mkdirSync(dir, {recursive: true});
    const base = join(dir, `d${a.day}-${t.lang}`);
    writeFileSync(`${base}.json`, JSON.stringify({...a, signals: sig}, null, 1) + '\n');
    writeFileSync(`${base}.md`, summaryMarkdown(t.slug, t.lang, a, sig));
    mkdirSync(ch.paths.performance, {recursive: true});
    writeFileSync(historyFile, upsertHistory(existsSync(historyFile) ? readFileSync(historyFile, 'utf8') : null, t.slug, t.lang, a, sig));
    if (flag('json')) console.log(JSON.stringify({...t, ...a, signals: sig}, null, 1));
    else console.log(`${t.slug} ${t.lang} day ${a.day}: ${a.metrics.views ?? 0} views, 0:30 retention ${sig.ret30 ?? 'n/a'}%, ${sig.dips.length} drop(s) -> ${base}.md`);
    if (!scenes.length) console.log(`  (no ${planFile}: drops are not mapped to scenes)`);
  } catch (e) { failed++; console.error(`${t.slug} ${t.lang}: ${(e as Error).message}`); }
}
if (targets.length) console.log(`history: ${historyFile}`);
process.exit(failed ? 1 : 0);
