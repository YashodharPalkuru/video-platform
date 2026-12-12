/**
 * Review stills: two frames per scene (mid, settled end) -> contact sheet per language.
 *   vp stills <video> [--lang en,te]
 * Output: out/<slug>/<lang>/stills/*.png, out/<slug>/<lang>/contact-sheet.png, out/<slug>/<lang>/plan.json
 */
import {OUT} from './channel';
import {execFileSync} from 'node:child_process';
import {existsSync, mkdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {renderStill} from '@remotion/renderer';
import {browserLog, RENDER_TIMEOUT} from './remotion';
import {Lang} from '../src/schema/storyboard';
import {motionBench} from './score';
import {loadChannel} from './channel';
import {framingGate, median} from '../src/standard/early';
import {standardFor} from '../src/standard';
import {arg, browserExecutable, chromiumOptions, fileArg, getBundle, getComposition, loadStoryboard} from './remotion';

// Font for contact-sheet labels: first that exists (Linux, macOS). Labels are skipped if ffmpeg lacks drawtext (e.g. Homebrew ffmpeg without freetype).
const FONT = ['/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf', '/System/Library/Fonts/Menlo.ttc', '/System/Library/Fonts/Supplemental/Courier New.ttf'].find((f) => existsSync(f));
const HAS_DRAWTEXT = (() => {
  try { return execFileSync('ffmpeg', ['-hide_banner', '-filters'], {encoding: 'utf8'}).includes(' drawtext '); } catch { return false; }
})();

export const runStills = async (file: string, langs?: Lang[]) => {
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
  }
  return sheets;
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

if (import.meta.url === `file://${process.argv[1]}`) {
  const f = fileArg();
  if (!f) { console.error('usage: vp stills <video> [--lang en,te]'); process.exit(2); }
  await runStills(f, arg('lang')?.split(',') as Lang[] | undefined);
}
