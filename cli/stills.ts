/**
 * Review stills: two frames per scene (mid, settled end) -> contact sheet per language.
 *   vp stills <video> [--lang en,te] [--no-pace]
 * Output: out/<slug>/<lang>/stills/*.png, out/<slug>/<lang>/contact-sheet.png, out/<slug>/<lang>/plan.json
 */
import {isMain, pythonCmd} from '../src/host/os';
import {OUT} from './channel';
import {execFileSync, spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, relative, resolve} from 'node:path';
import {renderFrames, renderStill} from '@remotion/renderer';
import {browserLog, RENDER_TIMEOUT} from './remotion';
import {Lang} from '../src/schema/storyboard';
import {motionBench, motionRuns} from './score';
import {loadChannel} from './channel';
import {framingGate, heroMediaGate, median, newPicturesGate, paceProbeGate, stillsTextGate} from '../src/standard/early';
import {mediaRefs} from '../src/media/record';
import {FILM_DEFAULTS, textChecks, textStats, type FilmLimits} from '../src/standard/film';
import {frameText, type TextFrame, type TextLine} from '../src/standard/frames';
import {swiftTool} from './media-tools';
import {standardFor} from '../src/standard';
import {arg, browserExecutable, chromiumOptions, fileArg, getBundle, getComposition, loadStoryboard} from './remotion';

// Font for contact-sheet labels: first that exists (Linux, macOS). Labels are skipped if ffmpeg lacks drawtext (e.g. Homebrew ffmpeg without freetype).
const FONT = ['/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf', '/System/Library/Fonts/Menlo.ttc', '/System/Library/Fonts/Supplemental/Courier New.ttf'].find((f) => existsSync(f));
const HAS_DRAWTEXT = (() => {
  try { return execFileSync('ffmpeg', ['-hide_banner', '-filters'], {encoding: 'utf8'}).includes(' drawtext '); } catch { return false; }
})();

export const runStills = async (file: string, langs?: Lang[], o: {pace?: boolean} = {}) => {
  const sb = loadStoryboard(file);
  const serveUrl = await getBundle();
  const sheets: string[] = [];
  for (const lang of langs ?? sb.meta.langs) {
    const {comp, inputProps, plan} = await getComposition(serveUrl, sb, lang);
    const dir = join(OUT(), sb.meta.slug, lang);
    mkdirSync(join(dir, 'stills'), {recursive: true});
    writeFileSync(join(dir, 'plan.json'), JSON.stringify(plan, null, 2));
    const shots: {frame: number; name: string; label: string}[] = [];
    for (const s of plan.scenes) {
      const mid = s.from + Math.floor(s.durationInFrames * 0.45);
      const end = s.from + s.durationInFrames - 6;
      shots.push({frame: mid, name: `${s.id}-a`, label: `${s.id}  ${(mid / plan.fps).toFixed(1)}s  ${s.timing}`});
      shots.push({frame: end, name: `${s.id}-b`, label: `${s.id}  ${(end / plan.fps).toFixed(1)}s  end`});
    }
    // Stills of scenes the storyboard no longer has would sit beside the new ones and mislead a review: remove them.
    const keep = new Set(shots.map((sh) => `${sh.name}.png`));
    for (const f of readdirSync(join(dir, 'stills'))) if (f.endsWith('.png') && !keep.has(f)) rmSync(join(dir, 'stills', f));
    const files: string[] = [];
    for (const sh of shots) {
      const out = join(dir, 'stills', `${sh.name}.png`);
      await renderStill({composition: comp, serveUrl, inputProps, frame: sh.frame, output: out, browserExecutable, chromiumOptions, timeoutInMilliseconds: RENDER_TIMEOUT, onBrowserLog: browserLog});
      files.push(out);
    }
    // contact sheet, labelled: 4 columns of 640x360 tiles; vertical videos (Shorts) 6 columns of 360x640.
    const tall = comp.height > comp.width;
    const [tw, th] = tall ? [360, 640] : [640, 360];
    const cols = tall ? 6 : 4, rows = Math.ceil(files.length / cols);
    const inputs = files.flatMap((f) => ['-i', f]);
    const lab = shots.map((sh, i) => `[${i}:v]scale=${tw}:${th},drawbox=y=ih-34:w=iw:h=34:color=black@0.75:t=fill${HAS_DRAWTEXT && FONT ? `,drawtext=fontfile=${FONT}:text='${sh.label.replace(/[:']/g, ' ')}':x=10:y=h-26:fontsize=18:fontcolor=white` : ''}[v${i}]`).join(';');
    const pad = Array.from({length: rows * cols - files.length}, (_, k) => `color=c=black:s=${tw}x${th}:d=1[p${k}]`).join(';');
    const all = [...shots.map((_, i) => `[v${i}]`), ...Array.from({length: rows * cols - files.length}, (_, k) => `[p${k}]`)].join('');
    const sheet = join(dir, 'contact-sheet.png');
    const filter = `${lab}${pad ? ';' + pad : ''};${all}xstack=inputs=${rows * cols}:layout=${Array.from({length: rows * cols}, (_, i) => `${(i % cols) * tw}_${Math.floor(i / cols) * th}`).join('|')}[out]`;
    execFileSync('ffmpeg', ['-y', '-v', 'error', ...inputs, '-filter_complex', filter, '-map', '[out]', '-frames:v', '1', sheet]);
    console.log(`${lang}: ${files.length} stills, ${(plan.durationInFrames / plan.fps).toFixed(1)}s -> ${sheet}`);
    for (const w of plan.warnings) console.log(`  warn ${w}`);
    sheets.push(sheet);
    stillsStandard(dir, plan.scenes.map((s) => s.id), {width: comp.width, height: comp.height}, lang);
    stillsText(dir, plan.scenes.map((s) => ({id: s.id, t: (s.from + Math.floor(s.durationInFrames * 0.45)) / plan.fps})), lang);
    await stillsMedia(dir, sb, {comp, serveUrl, inputProps, plan}, lang);
    if (o.pace !== false) await paceProbe(dir, {comp, serveUrl, inputProps, plan}, lang);
  }
  return sheets;
};

/** Share of pixels that differ between two stills (1/10 size, grey levels > 40 apart): where media shows. */
const diffShare = (a: string, b: string) => {
  const raw = (f: string) => execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-vf', 'scale=192:108:flags=area,format=gray', '-f', 'rawvideo', '-'], {maxBuffer: 1 << 24});
  const x = raw(a), y = raw(b);
  let n = 0;
  for (let i = 0; i < x.length; i++) if (Math.abs(x[i] - y[i]) > 40) n++;
  return +(n / x.length).toFixed(3);
};

/**
 * Real media size before the render: each scene's two stills (middle, end) are rendered with every media file painted black, then
 * white (copies in the render bundle; the channel's files are never touched); the pixels that change are real media -> out/<slug>/<lang>/stills-media.json, gated by the film limits. Only for a channel with a measured reference.
 */
const stillsMedia = async (dir: string, sb: {scenes: Array<{id: string; props?: unknown}>}, r: {comp: any; serveUrl: string; inputProps: any; plan: {fps: number; scenes: {id: string; from: number; durationInFrames: number}[]}}, lang: string) => {
  const film = loadChannel().standard.film;
  if (!film?.reference) return;
  const lim = {...FILM_DEFAULTS, ...(film.limits ?? {})} as FilmLimits;
  if (!lim.heroMediaArea || !lim.minHeroMediaShare) return;
  const pub = resolve(r.serveUrl, 'public');
  const files: string[] = [];
  const tmp = mkdtempSync(join(tmpdir(), 'vp-media-'));
  // Every media file the scenes use, painted one flat level (its alpha kept): rendered once black, once white, the
  // pixels that differ are where real media shows, whatever the photo looks like (grey, dark, filtered).
  const paint = (level: number) => {
    for (const f of files) {
      const out = join(tmp, `p${level}-${files.indexOf(f)}${f.slice(f.lastIndexOf('.'))}`);
      execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', `${f}.vp-orig`, '-vf', `format=rgba,geq=r=${level}:g=${level}:b=${level}:a='alpha(X,Y)'`, out]);
      renameSync(out, f);
    }
  };
  try {
    const refs = mediaRefs(sb);
    for (const p of new Set(refs.map((x) => x.path))) {
      const f = resolve(pub, p);
      // Only plain files inside the bundle's own copy of public/: never a link out to the channel's media.
      if (relative(pub, f).startsWith('..') || !existsSync(f) || lstatSync(f).isSymbolicLink() || !realpathSync(f).startsWith(realpathSync(pub))) continue;
      if (!/\.(png|jpe?g|webp)$/i.test(f)) continue;
      renameSync(f, `${f}.vp-orig`);
      files.push(f);
    }
    const shots = r.plan.scenes.filter((s) => refs.some((x) => x.scene === s.id))
      .flatMap((s) => [['a', s.from + Math.floor(s.durationInFrames * 0.45)], ['b', s.from + s.durationInFrames - 6]].map(([k, frame]) => ({id: s.id, k, frame: frame as number})));
    for (const level of [0, 255]) {
      paint(level);
      for (const sh of shots) await renderStill({composition: r.comp, serveUrl: r.serveUrl, inputProps: r.inputProps, frame: sh.frame, output: join(tmp, `${sh.id}-${sh.k}-${level}.png`), browserExecutable, chromiumOptions, timeoutInMilliseconds: RENDER_TIMEOUT, onBrowserLog: browserLog});
    }
    // The scene's two stills (middle, end): media that arrives late in a scene counts too.
    const areas = r.plan.scenes.map((s) => {
      const media = refs.filter((x) => x.scene === s.id).length;
      const area = Math.max(0, ...shots.filter((sh) => sh.id === s.id).map((sh) => diffShare(join(tmp, `${sh.id}-${sh.k}-0.png`), join(tmp, `${sh.id}-${sh.k}-255.png`))));
      return {id: s.id, area, media};
    });
    const gate = heroMediaGate(areas, lim, lang);
    writeFileSync(join(dir, 'stills-media.json'), JSON.stringify({checkedAt: new Date().toISOString(), ...gate, areas}, null, 2));
    console.log(`  real media ${gate.ok ? 'ok' : `below the standard: ${gate.fails.join('; ')}`} (${areas.map((a) => `${a.id} ${Math.round(a.area * 100)}%`).join(', ')})`);
  } catch (e) { console.log(`  warn real-media check did not run (${(e as Error).message})`); }
  finally {
    for (const f of files) { rmSync(f, {force: true}); renameSync(`${f}.vp-orig`, f); }
    rmSync(tmp, {recursive: true, force: true});
  }
};

/**
 * Framing gate on the stills: the render's framing measure (motion_bench --framing) on each scene's settled still,
 * median over scenes -> out/<slug>/<lang>/stills-standard.json. The studio shows it on the Stills step, so framing
 * is fixed before a render. Skipped with a warning when python3 or ffmpeg is missing.
 */
const stillsStandard = (dir: string, ids: string[], size: {width: number; height: number}, lang: string) => {
  try {
    const scenes = ids.map((id) => ({id, f: motionBench(join(dir, 'stills', `${id}-b.png`), ['--framing', '--every', '1'])})).filter((x) => x.f.frames > 0)
      .map((x) => ({id: x.id, solid: x.f.coverage[1], cx: x.f.cx[1]}));
    if (!scenes.length) return;
    const scores = {solidMedian: +median(scenes.map((s) => s.solid)).toFixed(3), centreX: +median(scenes.map((s) => s.cx)).toFixed(3), scenes};
    const std = standardFor(loadChannel().standard, size);
    const gate = framingGate(scores, std, lang);
    writeFileSync(join(dir, 'stills-standard.json'), JSON.stringify({standard: std.version, checkedAt: new Date().toISOString(), ...gate, scores}, null, 2));
    console.log(`  framing ${gate.ok ? 'ok' : `below the standard: ${gate.fails.join('; ')}`}`);
  } catch (e) { console.log(`  warn framing check did not run (${(e as Error).message})`); }
};

/**
 * Text gate on the stills: each scene's settled middle still (the -a shot; the end shot can sit in the outgoing
 * transition, where two scenes' text overlap) read by macOS Vision -> small text, layers and collisions, the film
 * checks -> out/<slug>/<lang>/stills-text.json. Skipped off macOS.
 */
const stillsText = (dir: string, shots: {id: string; t: number}[], lang: string) => {
  if (process.platform !== 'darwin') return;
  try {
    const lim = {...FILM_DEFAULTS, ...(loadChannel().standard.film?.limits ?? {})} as FilmLimits;
    const files = shots.map((s) => join(dir, 'stills', `${s.id}-a.png`));
    const out = execFileSync(swiftTool('textread'), files, {encoding: 'utf8', maxBuffer: 1 << 26});
    const frames: TextFrame[] = out.trim().split('\n').filter(Boolean).map((l, i) => ({t: shots[i].t, lines: (JSON.parse(l).lines ?? []) as TextLine[]}));
    const text = {...textStats(frames, lim.smallText), ...frameText(frames, lim.maxTextLayers ?? Infinity)};
    const gate = stillsTextGate(textChecks(text, lim), shots, lang);
    writeFileSync(join(dir, 'stills-text.json'), JSON.stringify({checkedAt: new Date().toISOString(), ...gate, text: {smallShare: text.smallShare, layers: text.layers?.share, collisions: text.collisions?.length}}, null, 2));
    console.log(`  text ${gate.ok ? 'ok' : `below the standard: ${gate.fails.join('; ')}`}`);
  } catch (e) { console.log(`  warn text check did not run (${(e as Error).message})`); }
};

/** New pictures a minute on the quick render (film_measure --picture-only) -> out/<slug>/<lang>/stills-pictures.json. Only for a channel with standard.film.reference. */
const stillsPictures = (dir: string, video: string, plan: {fps: number; scenes: {id: string; from: number; durationInFrames: number}[]}, lang: string) => {
  try {
    // The film measures compare to a reference the channel measured (standard.film.reference): a channel without one is not held to it.
    const film = loadChannel().standard.film;
    const python = pythonCmd();
    if (!film?.reference || !python) return;
    const r = spawnSync(python, [fileURLToPath(new URL('./film_measure.py', import.meta.url)), video, '--picture-only'], {encoding: 'utf8', maxBuffer: 1 << 26});
    if (r.status !== 0) throw new Error((r.stderr || '').trim().split('\n').pop());
    const pic = JSON.parse(r.stdout).picture;
    const lim = {...FILM_DEFAULTS, ...(film.limits ?? {})} as FilmLimits;
    const gate = newPicturesGate(pic, lim, plan, lang);
    writeFileSync(join(dir, 'stills-pictures.json'), JSON.stringify({checkedAt: new Date().toISOString(), ...gate, picture: {bigChangesPerMin: pic.bigChangesPerMin, bigAt: pic.bigAt}}, null, 2));
    console.log(`  new pictures ${gate.ok ? `ok: ${pic.bigChangesPerMin} a minute` : `below the standard: ${gate.fails.join('; ')}`}`);
  } catch (e) { console.log(`  warn new-pictures check did not run (${(e as Error).message})`); }
};

/**
 * Pace before the render: every 0.2 s of the video at 1/5 size (motion_bench samples 0.2 s at 96x54, so it measures
 * the same thing as on the draft), no audio -> out/<slug>/<lang>/stills-pace.json with the scenes named.
 * About a sixth of a draft render's frames. Skip with --no-pace.
 */
const paceProbe = async (dir: string, c: {comp: any; serveUrl: string; inputProps: any; plan: {fps: number; durationInFrames: number; scenes: {id: string; from: number; durationInFrames: number}[]}}, lang: string) => {
  const tmp = join(dir, 'pace-probe');
  try {
    rmSync(tmp, {recursive: true, force: true}); mkdirSync(tmp, {recursive: true});
    const nth = Math.max(1, Math.round(c.plan.fps * 0.2));
    const t0 = Date.now();
    await renderFrames({composition: c.comp, serveUrl: c.serveUrl, inputProps: c.inputProps, outputDir: tmp, everyNthFrame: nth, scale: 0.2, imageFormat: 'jpeg', jpegQuality: 95, muted: true,
      browserExecutable, chromiumOptions, timeoutInMilliseconds: RENDER_TIMEOUT, onBrowserLog: browserLog, onStart: () => undefined, onFrameUpdate: () => undefined});
    // Frames are named by frame number (0, 6, 12…): number them 1, 2, 3… for ffmpeg.
    const frames = readdirSync(tmp).filter((f) => /\.jpe?g$/.test(f)).sort();
    frames.forEach((f, i) => renameSync(join(tmp, f), join(tmp, `p${String(i + 1).padStart(6, '0')}.jpg`)));
    const video = join(dir, 'pace-probe.mp4');
    execFileSync('ffmpeg', ['-y', '-v', 'error', '-framerate', String(c.plan.fps / nth), '-start_number', '1', '-i', join(tmp, 'p%06d.jpg'), '-vf', 'pad=ceil(iw/2)*2:ceil(ih/2)*2', '-pix_fmt', 'yuv420p', '-crf', '12', video]);
    const std = standardFor(loadChannel().standard, {width: c.comp.width, height: c.comp.height});
    const m = motionBench(video);
    const runs = motionRuns(video, std.pace.maxFrozenS, +(std.pace.maxBeatGapS - 0.4).toFixed(1)); // same margin as paceProbeGate
    const scores = {longestFrozenS: m.longest_frozen_s, longestGapS: Math.max(0, ...m.longest_gaps.map(([, g]: [number, number]) => g)), frozen: runs.frozen, gaps: runs.gaps};
    const gate = paceProbeGate(scores, std, c.plan, lang);
    writeFileSync(join(dir, 'stills-pace.json'), JSON.stringify({standard: std.version, checkedAt: new Date().toISOString(), seconds: +((Date.now() - t0) / 1000).toFixed(1), ...gate, scores}, null, 2));
    stillsPictures(dir, video, c.plan, lang);
    console.log(`  pace (quick render, ${frames.length} frames, ${((Date.now() - t0) / 1000).toFixed(0)}s) ${gate.ok ? `ok: still ${scores.longestFrozenS}s, gap ${scores.longestGapS}s` : `below the standard: ${gate.fails.join('; ')}`}`);
  } catch (e) { console.log(`  warn pace check did not run (${(e as Error).message})`); }
  finally { rmSync(tmp, {recursive: true, force: true}); }
};

if (isMain(import.meta.url)) {
  const f = fileArg();
  if (!f) { console.error('usage: vp stills <video> [--lang en,te]'); process.exit(2); }
  await runStills(f, arg('lang')?.split(',') as Lang[] | undefined, {pace: !process.argv.includes('--no-pace')});
}
