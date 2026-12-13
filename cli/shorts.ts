/**
 * Cut vertical Shorts from a long video.
 *   vp shorts <video> [--count 3] [--max 60] [--lang en,es] [--dry] [--stills] [--render [--draft] [--allow-below-standard]]
 *
 *   --dry     list the candidates and their scores; write nothing
 *   (none)    write the short storyboards + voice manifests + shorts.json
 *   --stills  also review frames, contact sheet and the first frame per language
 *   --render  also MP4 (+ SRT) per language; --draft = 720p review render
 *
 * Settings: channel.yaml `shorts` (count, length, size, caption style, end card, component swaps). Hints per video:
 * storyboard `shorts.picks` / `shorts.avoid`, scene `vertical`. See docs/shorts.md.
 * Output (paths from the channel root):
 *   videos/<slug>/shorts/<slug>-short-<n>.json      storyboards (render with any vp command)
 *   videos/<slug>/shorts/shorts.json                 manifest for review tools
 *   public/voice/<slug>-short-<n>/<lang>/manifest.json  the long video's voice, reused (no new TTS)
 *   out/<slug>-short-<n>/<lang>/...                  stills, renders
 */
import {isMain} from '../src/host/os';
import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {join, relative} from 'node:path';
import {renderStill} from '@remotion/renderer';
import {Storyboard, type Lang} from '../src/schema/storyboard';
import {Shorts} from '../src/shorts/config';
import {buildPlan} from '../src/engine/plan';
import type {VoiceManifest} from '../src/engine/voice-types';
import {validateStoryboard} from '../src/engine/validate';
import {buildShort, chooseShorts, scoreCandidates, shortSlug, voiceSubset, SHORTS_MANIFEST_VERSION, type Candidate, type ShortEntry, type ShortsManifest} from '../src/shorts';
import {loadChannel, loadRegistry, OUT, PUBLIC, storyboardPath} from './channel';
import {arg, browserExecutable, browserLog, chromiumOptions, getBundle, getComposition, RENDER_TIMEOUT} from './remotion';

export type ShortsOptions = {count?: number; maxSeconds?: number; langs?: Lang[]; dry?: boolean; stills?: boolean; render?: boolean; draft?: boolean; allowBelow?: boolean};

const readManifest = (slug: string, lang: string): VoiceManifest | null => {
  const f = join(PUBLIC(), 'voice', slug, lang, 'manifest.json');
  return existsSync(f) ? (JSON.parse(readFileSync(f, 'utf8')) as VoiceManifest) : null;
};
const secs = (s: Record<string, number>) => Object.entries(s).map(([l, v]) => `${l} ${v.toFixed(1)}s`).join(', ');
const topReasons = (c: Candidate, k = 3) => [...c.reasons].sort((a, b) => Math.abs(b.points) - Math.abs(a.points)).slice(0, k).map((r) => `${r.points > 0 ? '+' : ''}${r.points} ${r.why}`).join('; ');

export const runShorts = async (file: string, o: ShortsOptions = {}): Promise<ShortsManifest | null> => {
  const ch = loadChannel();
  const cfg = Shorts.parse({...ch.shorts, ...(o.count ? {count: o.count} : {}), ...(o.maxSeconds ? {maxSeconds: o.maxSeconds} : {})}); // flags get the same limits as channel.yaml
  const raw = readFileSync(file, 'utf8');
  const sb = Storyboard.parse(JSON.parse(raw));
  if (sb.meta.derivedFrom) throw new Error(`${file} is already a ${sb.meta.derivedFrom.kind} of ${sb.meta.derivedFrom.slug}: cut from the long video`);
  const hash = createHash('sha1').update(raw).digest('hex').slice(0, 12);
  const langs = o.langs ?? (sb.meta.langs as Lang[]);
  const voice = Object.fromEntries(langs.map((l) => [l, readManifest(sb.meta.slug, l)]));
  const plans = langs.map((l) => buildPlan(sb, l, voice[l]));
  const noVoice = langs.filter((l) => !voice[l]);
  if (noVoice.length) console.log(`note: no voice yet for ${noVoice.join(', ')}: lengths are estimated (run vp voice first for exact cuts)`);

  const candidates = scoreCandidates({storyboard: sb, plans, config: cfg});
  const chosen = chooseShorts(candidates, cfg.count);
  console.log(`${sb.meta.slug}: ${candidates.length} candidate runs, ${chosen.length} picked (max ${cfg.maxSeconds} s, ${cfg.width}x${cfg.height})`);
  chosen.forEach((c, i) => console.log(`  ${i + 1}. ${c.scenes[0]} .. ${c.scenes.at(-1)} (${c.scenes.length} scenes, ${secs(c.seconds)})  score ${c.score}${c.picked ? '  [picked]' : ''}\n     ${topReasons(c)}`));
  if (!chosen.length) console.log(`  none: no run of scenes is ${cfg.minSeconds}-${cfg.maxSeconds} s in every language. Add storyboard shorts.picks or change channel.yaml shorts.`);
  if (o.dry) return null;

  const videoDir = join(ch.paths.videos, sb.meta.slug, 'shorts');
  mkdirSync(videoDir, {recursive: true});
  // Earlier runs may have cut more shorts: remove their storyboards so the folder matches the manifest.
  for (const f of readdirSync(videoDir)) if (/-short-\d+\.json$/.test(f) && !chosen.some((_, i) => f === `${shortSlug(sb.meta.slug, i + 1)}.json`)) rmSync(join(videoDir, f));

  const registry = await loadRegistry(ch);
  const entries: ShortEntry[] = [];
  for (const [i, c] of chosen.entries()) {
    const n = i + 1;
    const short = buildShort({storyboard: sb, candidate: c, config: cfg, n, sourceHash: hash});
    const path = join(videoDir, `${short.meta.slug}.json`);
    writeFileSync(path, JSON.stringify(short, null, 1) + '\n');
    const warnings: string[] = [];
    const v = validateStoryboard(short, registry, ch.languages, ch.transitions, ch.baseLanguage);
    for (const is of v.issues) if (is.level === 'error') warnings.push(`invalid: ${is.where}: ${is.msg}`);
    const seconds: Record<string, number> = {};
    for (const l of langs) {
      const m = voice[l];
      if (m) {
        const dir = join(PUBLIC(), 'voice', short.meta.slug, l);
        mkdirSync(dir, {recursive: true});
        writeFileSync(join(dir, 'manifest.json'), JSON.stringify(voiceSubset(m, c.scenes), null, 2));
      }
      if (v.storyboard) {
        const p = buildPlan(v.storyboard, l, m ? voiceSubset(m, c.scenes) : null);
        seconds[l] = +(p.durationInFrames / p.fps).toFixed(2);
        if (seconds[l] > cfg.maxSeconds) warnings.push(`${l}: ${seconds[l]} s is over ${cfg.maxSeconds} s`);
      }
    }
    if (!v.ok) console.log(`  ${n}: ${warnings.join('\n     ')}`);
    entries.push({n, slug: short.meta.slug, storyboard: path, title: short.meta.title, scenes: c.scenes, seconds, score: c.score, reasons: c.reasons, picked: !!c.picked, warnings, outputs: Object.fromEntries(langs.map((l) => [l, {}]))});
  }

  const manifest: ShortsManifest = {
    version: SHORTS_MANIFEST_VERSION,
    source: {slug: sb.meta.slug, storyboard: file, hash},
    createdAt: new Date().toISOString(),
    settings: {count: cfg.count, maxSeconds: cfg.maxSeconds, width: cfg.width, height: cfg.height, captions: cfg.captions, endCard: cfg.endCard?.component ?? null},
    shorts: entries,
    alternatives: candidates.filter((c) => !chosen.includes(c)).slice(0, 8).map(({scenes, seconds, score, reasons}) => ({scenes, seconds, score, reasons})),
  };
  const manifestPath = join(videoDir, 'shorts.json');
  const save = () => writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  save();

  if (o.stills || o.render) {
    const {runStills} = await import('./stills');
    const {runRender} = await import('./render');
    for (const e of entries) {
      if (e.warnings.some((w) => w.startsWith('invalid'))) { console.log(`skip ${e.slug}: storyboard is invalid`); continue; }
      if (o.stills) {
        await runStills(e.storyboard, langs);
        const serveUrl = await getBundle();
        const short = Storyboard.parse(JSON.parse(readFileSync(e.storyboard, 'utf8')));
        for (const l of langs) {
          const dir = join(OUT(), e.slug, l);
          const {comp, inputProps} = await getComposition(serveUrl, short, l);
          const first = join(dir, 'first-frame.png');
          await renderStill({composition: comp, serveUrl, inputProps, frame: 0, output: first, browserExecutable, chromiumOptions, timeoutInMilliseconds: RENDER_TIMEOUT, onBrowserLog: browserLog});
          const stillsDir = join(dir, 'stills');
          Object.assign(e.outputs[l], {contactSheet: join(dir, 'contact-sheet.png'), firstFrame: first, stills: existsSync(stillsDir) ? readdirSync(stillsDir).sort().map((f) => join(stillsDir, f)) : []});
        }
        save();
      }
      if (o.render) {
        const outs = await runRender(e.storyboard, langs, o.draft ? 'draft' : 'final', o.allowBelow);
        outs.forEach((mp4, k) => Object.assign(e.outputs[langs[k]], {video: mp4, srt: join(OUT(), e.slug, langs[k], `${e.slug}-${langs[k]}.srt`)}));
        save();
      }
    }
  }
  console.log(`wrote ${relative('.', manifestPath)} (${entries.length} shorts)`);
  return manifest;
};

if (isMain(import.meta.url)) {
  const a = process.argv[2];
  if (!a || a.startsWith('--')) { console.error('usage: vp shorts <video> [--count 3] [--max 60] [--lang en,es] [--dry] [--stills] [--render [--draft]]'); process.exit(2); }
  const flag = (k: string) => process.argv.includes(`--${k}`);
  const num = (k: string) => (arg(k) ? Number(arg(k)) : undefined);
  await runShorts(storyboardPath(a), {
    count: num('count'), maxSeconds: num('max'), langs: arg('lang')?.split(',') as Lang[] | undefined,
    dry: flag('dry'), stills: flag('stills'), render: flag('render'), draft: flag('draft'), allowBelow: flag('allow-below-standard'),
  });
}
