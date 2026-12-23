/**
 * vp styles: the platform's style library (templates/styles/<id>) without a video.
 *   vp styles                     list the styles by gallery shelf, ready ones first and best score first, drafts marked
 *   vp styles suggest "<topic>"   which base style fits a topic (for a video: vp explainer style <slug> --suggest)
 *   vp styles new <id> [--from-study <channel>/style/<study>] [--like <id>]
 *                                 scaffold templates/styles/<id>/ (src/styles/scaffold.ts: style.json with status draft,
 *                                 style.md whose every section asks for the deep part: numbers, colour roles, text
 *                                 sizes, timed recipes, sound sync, a demo film shot list) for skills/video-style to
 *                                 finish; --from-study puts the study's measures (measure.json) under the section each
 *                                 fills, --like starts from an existing style's grammar
 *   vp styles audit [<id> | --all] [--json] [--gate <0-10>]
 *                                 score styles 0-10 with a fix list per category (src/styles/audit.ts): 70% the
 *                                 reviewed look (style.json "review"), 30% the files; unreviewed styles stop at 6.
 *                                 Each fix says its gain; a review older than the frames says "re-review". --gate N
 *                                 (default 8) exits 1 listing every style under N or due a re-review (for loops)
 *   vp styles audit <id> --review <0-10> --areas finish=7,hero=5,composition=6,type=6,colour=8,motion=6
 *                    --against reference|essence [--ref "<what it was, in plain words>"] [--note "<frame: fix>"]...
 *                                 record Claude's look review in the style's style.json "review" (skills/video-style)
 *                                 and set "status": ready at 8 or more with the demo film built and no TODO, else draft
 * Runs anywhere: it needs no channel.
 */
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {auditInput, auditStyles, loadFormats, loadStyles, rankStyles, STYLE_LESSONS, styleQuality, stylesDir} from '../src/styles/library';
import {suggestionLines, suggestStyles} from '../src/styles/suggest';
import {auditLines, auditStyle, gateFailures, READY_SCORE, readiness, topFixes} from '../src/styles/audit';
import {scaffoldStyle, type StudyMeasures} from '../src/styles/scaffold';
import {Style} from '../src/styles/spec';
import {STYLE_ALIASES} from '../src/styles/aliases';

const platform = fileURLToPath(new URL('../', import.meta.url));
const [sub, ...rest] = process.argv.slice(2);
const USAGE = [
  'usage: vp styles [list]',
  '       vp styles suggest "<what the video is about>"',
  '       vp styles new <id> [--from-study <channel>/style/<study-id>] [--like <existing id>]',
  '       vp styles audit [<id> | --all] [--json] [--gate <0-10>]',
  '       vp styles audit <id> --review <0-10> --areas finish=N,hero=N,composition=N,type=N,colour=N,motion=N --against reference|essence [--ref "<what>"] [--note "<frame: fix>"]... (at most 3 notes)',
].join('\n');
const arg = (k: string) => { const i = rest.indexOf(`--${k}`); return i >= 0 ? rest[i + 1] : undefined; };
const args = (k: string) => rest.flatMap((x, i) => (x === `--${k}` && rest[i + 1] !== undefined ? [rest[i + 1]] : []));
const VALUED = ['--from-study', '--like', '--review', '--areas', '--against', '--ref', '--note', '--gate'];
const positional = () => rest.filter((x, i) => !x.startsWith('--') && !VALUED.includes(rest[i - 1] ?? ''));
const die = (m: string): never => { console.error(`vp styles: ${m}`); process.exit(1); };
const styles = loadStyles(platform);

/** What a channel's example-video study (vp style add) says in numbers: pace, words per minute, colours per sheet. */
function studyNotes(dir: string): string[] {
  if (!existsSync(join(dir, 'source.json')) && !existsSync(join(dir, 'measure.json'))) die(`${dir} is not a study made by vp style add or vp style measure (no source.json or measure.json)`);
  const src = (existsSync(join(dir, 'source.json')) ? JSON.parse(readFileSync(join(dir, 'source.json'), 'utf8')) : {}) as {seconds?: number; frameEvery?: number; pace?: Record<string, number>};
  const out = [`- Study: ${dir} (read its style.md and look at every sheet-*.jpg; do not copy its words, names or branding here)`];
  if (src.seconds) out.push(`- Length: ${src.seconds} s; a contact-sheet frame every ${src.frameEvery ?? '?'} s`);
  const tx = join(dir, 'transcript.txt');
  if (existsSync(tx) && src.seconds) { const w = readFileSync(tx, 'utf8').split(/\s+/).filter(Boolean).length; out.push(`- Voice: about ${Math.round((w / src.seconds) * 60)} words a minute (${w} words)`); }
  if (src.pace) out.push(`- Measured pace: ${Object.entries(src.pace).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  const sheets = readdirSync(dir).filter((f) => /^sheet-\d+\.jpg$/.test(f)).sort();
  for (const sh of sheets) {
    // Eight colours per sheet (ffmpeg palettegen): hints for the palette, to be checked against the frames.
    const r = spawnSync('ffmpeg', ['-v', 'error', '-i', join(dir, sh), '-vf', 'palettegen=max_colors=8:reserve_transparent=0,format=rgb24', '-f', 'rawvideo', '-'], {maxBuffer: 1 << 20});
    if (r.status !== 0 || !r.stdout?.length) { out.push(`- ${sh}: (no colours: is ffmpeg installed?)`); continue; }
    const hex = new Set<string>();
    for (let i = 0; i + 2 < Math.min(r.stdout.length, 8 * 3); i += 3) hex.add(`#${[r.stdout[i], r.stdout[i + 1], r.stdout[i + 2]].map((b) => b.toString(16).padStart(2, '0')).join('')}`);
    out.push(`- ${sh} colours: ${[...hex].join(' ')}`);
  }
  return out;
}

function scaffold(id: string) {
  if (!/^[a-z][a-z0-9-]{0,30}$/.test(id)) die(`"${id}" is not a style id: lower case letters, digits and dashes, starting with a letter`);
  const dir = join(stylesDir(platform), id);
  if (existsSync(dir)) die(`templates/styles/${id} already exists: pick another id, or audit it with vp styles audit ${id}`);
  if (STYLE_ALIASES[id]) die(`"${id}" is an old name of ${STYLE_ALIASES[id]}: pick another id`);
  const likeId = arg('like');
  const like = likeId ? styles.find((s) => s.id === likeId)?.spec ?? die(`no style "${likeId}" to start like (vp styles lists them)`) : undefined;
  const studyDir = arg('from-study') ? resolve(arg('from-study')!) : undefined;
  const notes = studyDir ? studyNotes(studyDir) : [];
  // measure.json (vp style measure): the deep numbers, placed under the scaffold section each one fills.
  const mj = studyDir ? join(studyDir, 'measure.json') : '';
  const measures = mj && existsSync(mj) ? JSON.parse(readFileSync(mj, 'utf8')) as StudyMeasures : undefined;
  const {spec, md} = scaffoldStyle({id, like, ...(studyDir ? {study: {dir: studyDir, measures, notes}} : {})});
  mkdirSync(dir, {recursive: true});
  writeFileSync(join(dir, 'style.json'), JSON.stringify(spec, null, 2) + '\n');
  writeFileSync(join(dir, 'style.md'), md);
  const a = auditStyle({spec, md, files: ['style.json', 'style.md']}, styles.map((s) => s.spec));
  console.log(`✓ templates/styles/${id}/style.json + style.md (status draft)${like ? ` (started like ${likeId})` : ''}${studyDir ? ` with ${notes.length - 1} notes from the study${measures ? ' and its measures in every section' : ' (no measure.json: run vp style measure in the channel for the deep numbers)'}` : ''}`);
  console.log(`  audit now: ${a.score}/10. Finish it with skills/video-style (MAKE${studyDir ? ' or FROM A VIDEO' : ''}): every TODO asks for the deep part (a number, a role, a timed recipe).`);
  console.log(`  It ships as ready only with its demo film built (demo/${id}.mp4) and a look review of ${READY_SCORE} or more: vp styles audit ${id} --review ...`);
}

if (sub === '--help' || sub === '-h') console.log(USAGE);
else if (!sub || sub === 'list') {
  const shelves = new Map<string, typeof styles>();
  for (const s of styles) { const k = s.spec.family ?? 'other'; shelves.set(k, [...(shelves.get(k) ?? []), s]); }
  const quality = styleQuality(auditStyles(styles));
  for (const [family, list] of shelves) {
    console.log(`\n${family}`);
    for (const s of rankStyles(list, quality)) console.log(`  ${s.id.padEnd(16)} ${(quality[s.id]?.score ?? 0).toFixed(1)}${quality[s.id]?.status === 'ready' ? '       ' : ' draft '}${s.spec.title} [${s.spec.uses.join(', ')}]${s.spec.bestFor.length ? `: ${s.spec.bestFor.slice(0, 3).join('; ')}` : ''}${s.problems.length ? `  (${s.problems.length} problem${s.problems.length > 1 ? 's' : ''})` : ''}`);
  }
} else if (sub === 'suggest') {
  const topic = rest.filter((a) => !a.startsWith('--')).join(' ').trim();
  if (!topic) { console.error(USAGE); process.exit(1); }
  const format = loadFormats(platform).find((f) => f.id === 'explainer')?.spec;
  const specs = styles.map((s) => s.spec);
  console.log(suggestionLines(specs, suggestStyles(specs, {topic, format, quality: styleQuality(auditStyles(styles))})).join('\n'));
  if (existsSync(join(platform, STYLE_LESSONS))) console.log(`\nBefore picking, read ${STYLE_LESSONS}: what earlier videos taught about these styles.`);
} else if (sub === 'new') {
  const [id] = positional();
  if (!id) die(USAGE);
  scaffold(id);
} else if (sub === 'audit') {
  const [id] = positional();
  if (arg('review') !== undefined) recordReview(id ?? die('--review needs a style id'));
  const fresh = arg('review') !== undefined ? loadStyles(platform) : styles;
  const specs = fresh.map((s) => s.spec);
  const pick = id ? [fresh.find((s) => s.id === id) ?? die(`no style "${id}" (vp styles lists them)`)] : fresh;
  const audits = pick.map((e) => auditStyle(auditInput(e), specs));
  const gate = rest.includes('--gate') ? Number(arg('gate') ?? READY_SCORE) : undefined;
  if (gate !== undefined && !(gate >= 0 && gate <= 10)) die('--gate takes the score every style must reach, 0 to 10 (default 8)');
  if (rest.includes('--json')) console.log(JSON.stringify(id ? audits[0] : audits, null, 1));
  else if (id) console.log(auditLines(audits[0]).join('\n'));
  else {
    console.log(`${'style'.padEnd(20)} look files overall status    first fix (gain)`);
    for (const a of [...audits].sort((x, y) => x.score - y.score || x.id.localeCompare(y.id))) {
      const top = topFixes(a, 1)[0];
      console.log(`${a.id.padEnd(20)} ${a.look === undefined ? '   -' : a.look.toFixed(1).padStart(4)} ${a.files.toFixed(1).padStart(5)} ${a.score.toFixed(1).padStart(7)} ${(a.stale ? 're-review' : a.status).padEnd(9)} ${top ? `${top.gain >= 0.05 ? `(+${top.gain.toFixed(1)}) ` : ''}${top.fix}` : 'nothing to fix'}`);
    }
    const mean = audits.reduce((t, a) => t + a.score, 0) / (audits.length || 1);
    console.log(`\n${audits.length} styles, mean ${mean.toFixed(1)}/10, ${audits.filter((a) => a.status === 'ready').length} ready. One style with every fix: vp styles audit <id>. The look counts 70%: score it by eye with skills/video-style AUDIT (unreviewed styles stop at 6).`);
  }
  if (gate !== undefined) {
    // For loops: exit 1 while any style is under the gate or has a stale look review.
    const fail = gateFailures(audits, gate);
    const log = rest.includes('--json') ? console.error : console.log;
    if (!fail.length) log(`gate ${gate}: all ${audits.length} pass`);
    else {
      log(`gate ${gate}: ${fail.length} of ${audits.length} under it`);
      for (const f of fail) log(`  ${f.id.padEnd(20)} ${f.score.toFixed(1).padStart(4)}  ${f.why.join('; ')}${f.next ? `. Next: ${f.next}` : ''}`);
      process.exit(1);
    }
  }
} else die(USAGE);

/** Write Claude's look review (skills/video-style AUDIT) into templates/styles/<id>/style.json "review". */
function recordReview(id: string) {
  const e = styles.find((s) => s.id === id) ?? die(`no style "${id}" (vp styles lists them)`);
  const score = Number(arg('review'));
  if (!(score >= 0 && score <= 10)) die('--review takes the look score, 0 to 10');
  const areas: Record<string, number> = {};
  for (const kv of (arg('areas') ?? '').split(',').filter(Boolean)) {
    const [k, v] = kv.split('=').map((x) => x.trim());
    areas[k] = Number(v);
  }
  const against = arg('against');
  if (against !== 'reference' && against !== 'essence') die('--against is reference (a reference video study or frame; always when one exists) or essence');
  const notes = args('note').map((n) => n.trim()).filter(Boolean);
  if (notes.length > 3) die('at most 3 notes, each naming the frame and the fix');
  const at = new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
  const review = {score, areas, against, ...(arg('ref') ? {reference: arg('ref')} : {}), at, notes};
  const file = join(e.dir, 'style.json');
  const raw = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
  const ok = Style.safeParse({...raw, review});
  if (!ok.success) die(`the review does not fit style.json: ${ok.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')} (areas are finish, hero, composition, type, colour, motion, each 0-10)`);
  // Ready only at READY_SCORE or more with the demo film built and nothing left to do; else a draft (honest either way).
  const why = readiness({...auditInput(e), spec: Style.parse({...raw, review})}, {look: score});
  const status = why.length ? 'draft' : 'ready';
  writeFileSync(file, `${JSON.stringify({...raw, review, status}, null, 2)}\n`);
  console.log(`Saved the look review in ${file}: status ${status}${why.length ? ` (${why.join('; ')})` : ''}.`);
}
