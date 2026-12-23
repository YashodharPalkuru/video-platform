/**
 * vp publish <slug> [--lang xx]            dry run: what would be sent, blockers, quota (nothing leaves the machine)
 * vp publish <slug> --upload               upload as private (or channel.yaml youtube.defaults.privacy), then
 *                                          thumbnail, captions, playlist; resumes and skips what youtube.json says is done
 *   --privacy private|unlisted             never public: the owner checks the video in Studio and publishes there
 *   --schedule <ISO time> --confirm-schedule   private now, YouTube makes it public at that time
 *   --video <mp4> --thumbnail <png>        other files than the defaults
 *   --new-upload                           upload a second video although youtube.json has one for this language
 *   --skip-facts                           skip the `vp check --stage upload` gate (dry run only)
 *   --json                                 the plan (or result) as JSON
 * Sign in first: vp youtube login --for publish (docs/youtube.md).
 */
import {loadChannel} from './channel';
import {join} from 'node:path';
import {factIssues} from './fact-gate';
import {explainerFiles} from '../src/explainer/files';
import {existsSync, readFileSync} from 'node:fs';
import {voiceGate, explainerGate, isExplainer} from '../src/explainer/gate';
import {apiFor} from './youtube-session';
import {buildPublishPlan, type PublishPlan} from '../src/youtube/plan';
import {executePlan} from '../src/youtube/publish';
import {QUOTA} from '../src/youtube/limits';
import {studioUrl} from '../src/youtube/record';

const argv = process.argv.slice(2);
const flag = (k: string) => argv.includes(`--${k}`);
const arg = (k: string) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : undefined; };
const VALUED = new Set(['--lang', '--privacy', '--schedule', '--video', '--thumbnail']);
const slug = argv.find((a, i) => !a.startsWith('--') && !VALUED.has(argv[i - 1]));
if (!slug) { console.error('usage: vp publish <slug> [--lang xx] [--upload] (see cli/publish.ts)'); process.exit(2); }

const ch = loadChannel();
const privacy = arg('privacy');
if (privacy && !['private', 'unlisted'].includes(privacy)) { console.error(`--privacy must be private or unlisted. vp publish never makes a video public; do that in YouTube Studio after checking it.`); process.exit(2); }
const schedule = arg('schedule');
const upload = flag('upload');
if (schedule && upload && !flag('confirm-schedule')) { console.error(`--schedule makes the video PUBLIC at ${schedule} without another check. Add --confirm-schedule if that is what you want.`); process.exit(2); }
if (flag('skip-facts') && upload) { console.error('--skip-facts is for dry runs only: uploads need `vp check --stage upload` to pass.'); process.exit(2); }

/** Fact-check errors as blocker lines; a code that repeats a lot (e.g. ten missing sign-offs) becomes one line. */
const factGates = async () => {
  const errs = (await factIssues(slug, 'upload')).filter((i) => i.level === 'error');
  const byCode = new Map<string, typeof errs>();
  for (const i of errs) byCode.set(i.code, [...(byCode.get(i.code) ?? []), i]);
  return [...byCode].flatMap(([code, list]) => list.length > 3
    ? [`fact check: ${list.length} × ${code} (${list.map((i) => i.scene ?? i.claim ?? /"([^"]+)"/.exec(i.message)?.[1]).filter(Boolean).slice(0, 12).join(', ')}); details: vp check ${slug} --stage upload`]
    : list.map((i) => `fact check: ${code}${i.scene ? ` [${i.scene}]` : ''} ${i.message}`));
};
// An explainer (studio chat) has its own gate: sourced facts, a valid shot list and the owner's approved review.
const vef = explainerFiles(ch.paths.videos, ch.paths.out, slug, arg('lang') ?? ch.baseLanguage);
const explainer = isExplainer(join(ch.paths.videos, slug));
const gates: string[] = flag('skip-facts') ? [] : explainer ? explainerGate(join(ch.paths.videos, slug), arg('short') ? {} : {video: arg('video') ?? vef.video, qa: vef.qa}) : await factGates();
// --short <id>: a Short from shorts/cuts.json, with its own title and its own record (the long video's is untouched).
const short = arg('short') ? (() => {
  const ef = explainerFiles(ch.paths.videos, ch.paths.out, slug, arg('lang') ?? ch.baseLanguage);
  const cut = (existsSync(ef.cuts) ? JSON.parse(readFileSync(ef.cuts, 'utf8')).cuts ?? [] : []).find((c: {id: unknown}) => String(c.id) === arg('short'));
  if (!cut) { console.error(`no cut ${arg('short')} in ${ef.cuts}`); process.exit(2); }
  return {id: String(cut.id), title: String(cut.title ?? slug), video: ef.short(String(cut.id))};
})() : undefined;
// The voice is checked even with --skip-facts: a draft (Mac) voice or a build older than the voice never goes out.
if (explainer) gates.push(...voiceGate(join(ch.paths.videos, slug), arg('video') ?? short?.video ?? vef.video));
const plan = buildPublishPlan(ch, slug, {explainer, lang: arg('lang'), privacy: privacy as 'private' | 'unlisted' | undefined, publishAt: schedule, video: short?.video ?? arg('video'), thumbnail: arg('thumbnail'), newUpload: flag('new-upload'), gates,
  ...(short ? {short: {id: short.id, title: short.title}} : {})});

const print = (p: PublishPlan) => {
  const v = p.video;
  console.log(`vp publish ${p.slug} · ${p.lang} · ${upload ? 'UPLOAD' : 'dry run (nothing is sent; add --upload)'}\n`);
  if (v) {
    console.log(`title        ${v.snippet.title}`);
    console.log(`description  ${Buffer.byteLength(v.snippet.description)} / 5000 bytes, ${v.snippet.description.split('\n').filter((l) => /^\d{1,2}:\d{2}\s/.test(l)).length} chapters`);
    console.log(`tags         ${v.snippet.tags.length}`);
    console.log(`privacy      ${v.status.privacyStatus}${v.status.publishAt ? ` → public at ${v.status.publishAt}` : ''}`);
    console.log(`category     ${v.snippet.categoryId} · language ${v.snippet.defaultLanguage} · made for kids ${v.status.selfDeclaredMadeForKids ? 'yes' : 'no'} · AI use ${v.status.containsSyntheticMedia ? 'yes' : 'no'} · paid promotion ${v.paidProductPlacementDetails?.hasPaidProductPlacement ? 'yes' : 'no'}`);
  }
  console.log('\nsteps');
  for (const s of p.steps) console.log(`  ${s.skip ? 'skip' : 'run '}  ${s.id.padEnd(9)} ${s.skip ?? s.detail}${s.skip ? '' : `  (${QUOTA[s.method].units} unit${QUOTA[s.method].units > 1 ? 's' : ''}, ${QUOTA[s.method].bucket})`}`);
  console.log(`  quota: ${p.quota.units} units of 10,000/day${p.quota.uploads ? ' + 1 of 100 uploads/day' : ''}`);
  for (const w of p.warnings) console.log(`warn   ${w}`);
  for (const b of p.blockers) console.log(`BLOCK  ${b}`);
  console.log(p.blockers.length ? `\n${p.blockers.length} blocker(s): nothing can be uploaded until they are fixed.` : upload ? '' : '\nready: run again with --upload');
};

if (!upload) {
  if (flag('json')) console.log(JSON.stringify(plan, null, 1)); else print(plan);
  process.exit(plan.blockers.length ? 1 : 0);
}
if (!flag('json')) print(plan);
if (plan.blockers.length) process.exit(1);
let last = -1;
const res = await executePlan(plan, apiFor(ch, 'publish'), ch, (s) => console.log(s), (sent, total) => {
  const pct = Math.floor((sent / total) * 10) * 10;
  if (pct !== last) { last = pct; process.stdout.write(`${pct}% `); if (pct === 100) process.stdout.write('\n'); }
}).catch((e: Error) => { console.error(`\npublish stopped: ${e.message}`); process.exit(1); });
if (flag('json')) console.log(JSON.stringify({...res, record: plan.files.record}, null, 1));
else console.log(`\ndone: ${res.done.join(', ') || 'nothing new'} · video ${res.videoId} (${plan.video?.status.privacyStatus})\ncheck it, then schedule or publish it from the studio (YouTube › Releases) or YouTube Studio: ${studioUrl(res.videoId)}\nrecord: ${plan.files.record}`);
