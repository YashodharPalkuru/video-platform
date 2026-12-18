/**
 * vp styles: the platform's style library (templates/styles/<id>) without a video.
 *   vp styles                     list the styles by gallery shelf, with what each is best for
 *   vp styles suggest "<topic>"   which base style fits a topic (for a video: vp explainer style <slug> --suggest)
 *   vp styles new <id> [--from-study <channel>/style/<study>] [--like <id>]
 *                                 scaffold templates/styles/<id>/ (style.json that parses, style.md with the standard
 *                                 sections) for skills/video-style to finish; --from-study copies the study's pace and
 *                                 palette hints into notes, --like starts from an existing style's grammar
 *   vp styles audit [<id> | --all] [--json]
 *                                 score styles 0-10 with a fix list per category (src/styles/audit.ts): 70% the
 *                                 reviewed look (style.json "review"), 30% the files; unreviewed styles stop at 6
 *   vp styles audit <id> --review <0-10> --areas finish=7,hero=5,composition=6,type=6,colour=8,motion=6
 *                    --against reference|essence [--ref "<what it was, in plain words>"] [--note "<frame: fix>"]...
 *                                 record Claude's look review in the style's style.json "review" (skills/video-style)
 * Runs anywhere: it needs no channel.
 */
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {auditInput, loadFormats, loadStyles, stylesDir} from '../src/styles/library';
import {suggestionLines, suggestStyles} from '../src/styles/suggest';
import {auditLines, auditStyle, topFixes} from '../src/styles/audit';
import {Style} from '../src/styles/spec';
import {INTENT_IDS, type Intent, type Move} from '../src/styles/intents';
import {STYLE_ALIASES} from '../src/styles/aliases';

const platform = fileURLToPath(new URL('../', import.meta.url));
const [sub, ...rest] = process.argv.slice(2);
const USAGE = [
  'usage: vp styles [list]',
  '       vp styles suggest "<what the video is about>"',
  '       vp styles new <id> [--from-study <channel>/style/<study-id>] [--like <existing id>]',
  '       vp styles audit [<id> | --all] [--json]',
  '       vp styles audit <id> --review <0-10> --areas finish=N,hero=N,composition=N,type=N,colour=N,motion=N --against reference|essence [--ref "<what>"] [--note "<frame: fix>"]... (at most 3 notes)',
].join('\n');
const arg = (k: string) => { const i = rest.indexOf(`--${k}`); return i >= 0 ? rest[i + 1] : undefined; };
const args = (k: string) => rest.flatMap((x, i) => (x === `--${k}` && rest[i + 1] !== undefined ? [rest[i + 1]] : []));
const VALUED = ['--from-study', '--like', '--review', '--areas', '--against', '--ref', '--note'];
const positional = () => rest.filter((x, i) => !x.startsWith('--') && !VALUED.includes(rest[i - 1] ?? ''));
const die = (m: string): never => { console.error(`vp styles: ${m}`); process.exit(1); };
const styles = loadStyles(platform);

/** A camera grammar that already keeps the auditor's rules (still count and compare, one hit on the punchline). */
const DEFAULT_MOVES: Record<Intent, Move> = {establish: 'pull', focus: 'push', reveal: 'locked', context: 'pull', cause: 'pan', compare: 'locked', count: 'locked', punchline: 'crash', breath: 'drift', section: 'tilt'};

/** What a channel's example-video study (vp style add) says in numbers: pace, words per minute, colours per sheet. */
function studyNotes(dir: string): string[] {
  if (!existsSync(join(dir, 'source.json'))) die(`${dir} is not a study made by vp style add (no source.json)`);
  const src = JSON.parse(readFileSync(join(dir, 'source.json'), 'utf8')) as {seconds?: number; frameEvery?: number; pace?: Record<string, number>};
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
  const study = arg('from-study') ? resolve(arg('from-study')!) : undefined;
  const notes = study ? studyNotes(study) : [];
  const was = (t: string) => `TODO rewrite in this style's own words (${likeId} says: ${t})`;
  const draft = like ? {
    ...like, id, title: 'TODO name', summary: 'For TODO: what content this style is for', essence: was(like.essence),
    camera: Object.fromEntries(INTENT_IDS.map((i) => [i, {move: like.camera[i].move, how: was(like.camera[i].how)}])),
    feel: {...like.feel, notes: was(like.feel.notes ?? '')},
    transitions: like.transitions.map((t) => ({id: t.id, how: was(t.how)})),
    sound: {sfx: was(like.sound.sfx), instruments: was(like.sound.instruments), ...(like.sound.ambience ? {ambience: was(like.sound.ambience)} : {})},
    variation: like.variation.map(was), pitfalls: like.pitfalls.map(was), bridges: like.bridges.map((b) => ({id: b.id, how: was(b.how)})),
    signatures: like.signatures.map((s) => ({...s, fits: was(s.fits), how: was(s.how)})), bestFor: like.bestFor.map(was),
    library: undefined, preview: undefined,
  } : {
    id, title: 'TODO name', summary: 'For TODO: what content this style is for',
    render: 'scenes', skip: ['look', 'images'], scenes: true,
    essence: 'TODO: the one sentence that never changes (the picture, the medium, what every move means)',
    fonts: {display: {latin: 'TODO', devanagari: 'Noto Sans Devanagari', telugu: 'Noto Sans Telugu'}, text: {latin: 'TODO', devanagari: 'Noto Sans Devanagari', telugu: 'Noto Sans Telugu'}},
    palette: {ground: '#111111', ink: '#eeeeee', second: '#777777', accent: '#e5484d'},
    fps: 30,
    camera: Object.fromEntries(INTENT_IDS.map((i) => [i, {move: DEFAULT_MOVES[i], how: `TODO: how a ${DEFAULT_MOVES[i]} looks in this medium`}])),
    feel: {ease: 'in-out', maxSpeed: 0.2, notes: 'TODO: how moves start and settle, how long a key reading holds (at least 1.5 s), what sets the tempo'},
    transitions: [{id: 'todo-cut', how: 'TODO: a transition made from the medium itself, never a default fade'}, {id: 'todo-section', how: 'TODO: how a new section arrives'}],
    sound: {sfx: 'TODO', instruments: 'TODO', ambience: 'TODO'},
    variation: ['TODO', 'TODO', 'TODO', 'TODO'],
    pitfalls: ['TODO'],
    uses: ['video', 'scene'],
    bridges: [{id: 'todo-in', how: 'TODO: how it enters a host video'}, {id: 'todo-out', how: 'TODO: how it leaves'}],
    signatures: [
      {id: 'todo-one', fits: 'TODO: the content it fits', intents: ['reveal'], how: 'TODO'},
      {id: 'todo-two', fits: 'TODO: the content it fits', intents: ['punchline'], how: 'TODO'},
    ],
    bestFor: ['TODO: content it is best for', 'TODO: a second kind of content'],
    needs: [],
  };
  const spec = Style.parse(JSON.parse(JSON.stringify(draft)));
  const md = [
    `# Style: TODO name`, '',
    'TODO: two or three sentences: what a video in this style looks like, how it is made (code scenes from the design-studio style library, painted images, or both), and which explainer steps it skips.',
    ...(like ? ['', `Started like ${likeId} (templates/styles/${likeId}/): every sentence is to be rewritten for this style, and the essence must say what it does that ${likeId} does not.`] : []),
    '', '## Order', 'Topic → Facts → Story → Shots → Voice → Soundtrack → Scenes → Build → Review → Audit → Publish. TODO: what this style adds or skips.',
    '', '## The look', '- TODO: ground, ink, texture, type (latin, devanagari, telugu).', '- The accent (palette "accent") means one thing only: TODO. Nothing else uses it.',
    '', '## Motion', '- Camera moves run continuously at an even rate (zooms at a log rate), never stop-start; no move faster than feel.maxSpeed.', '- A key reading or lock-on holds at least 1.5 s before the next move.', '- TODO: what moves in the frame, what never moves.',
    '', '## Library scenes', 'Drawn by design-studio (video-core/styles), never in video-platform. TODO: one scene request per signature (what it shows, its props, its length).',
    '', '## As a guest scene', 'TODO: what it is for inside another style\'s video, and how its bridges bring it in and out.',
    '', '## Hard rules',
    '- Labels and on-screen text at least 40 px (credits may be smaller); meaningful lines 8-12 px, never thinner than 6.',
    '- The hero fills at least a quarter of the frame; nothing off screen.',
    '- One accent colour with one meaning.',
    '- TODO: this style\'s own rules.',
    '', '## Pitfalls', '- TODO: what goes wrong in this medium, and the fix.',
    ...(notes.length ? ['', '## From the study (TODO: use these, then delete this section)', ...notes] : []),
    '',
  ].join('\n');
  mkdirSync(dir, {recursive: true});
  writeFileSync(join(dir, 'style.json'), JSON.stringify(spec, null, 2) + '\n');
  writeFileSync(join(dir, 'style.md'), md);
  const a = auditStyle({spec, md, files: ['style.json', 'style.md']}, styles.map((s) => s.spec));
  console.log(`✓ templates/styles/${id}/style.json + style.md${like ? ` (started like ${likeId})` : ''}${study ? ` with ${notes.length - 1} notes from the study` : ''}`);
  console.log(`  audit now: ${a.score}/10. Finish it with skills/video-style (MAKE${study ? ' or FROM A VIDEO' : ''}), then: vp styles audit ${id}`);
}

if (sub === '--help' || sub === '-h') console.log(USAGE);
else if (!sub || sub === 'list') {
  const shelves = new Map<string, typeof styles>();
  for (const s of styles) { const k = s.spec.family ?? 'other'; shelves.set(k, [...(shelves.get(k) ?? []), s]); }
  for (const [family, list] of shelves) {
    console.log(`\n${family}`);
    for (const s of list) console.log(`  ${s.id.padEnd(16)} ${s.spec.title} [${s.spec.uses.join(', ')}]${s.spec.bestFor.length ? `: ${s.spec.bestFor.slice(0, 3).join('; ')}` : ''}${s.problems.length ? `  (${s.problems.length} problem${s.problems.length > 1 ? 's' : ''})` : ''}`);
  }
} else if (sub === 'suggest') {
  const topic = rest.filter((a) => !a.startsWith('--')).join(' ').trim();
  if (!topic) { console.error(USAGE); process.exit(1); }
  const format = loadFormats(platform).find((f) => f.id === 'explainer')?.spec;
  const specs = styles.map((s) => s.spec);
  console.log(suggestionLines(specs, suggestStyles(specs, {topic, format})).join('\n'));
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
  if (rest.includes('--json')) console.log(JSON.stringify(id ? audits[0] : audits, null, 1));
  else if (id) console.log(auditLines(audits[0]).join('\n'));
  else {
    console.log(`${'style'.padEnd(20)} look files overall  first fix`);
    for (const a of [...audits].sort((x, y) => x.score - y.score || x.id.localeCompare(y.id))) {
      console.log(`${a.id.padEnd(20)} ${a.look === undefined ? '   -' : a.look.toFixed(1).padStart(4)} ${a.files.toFixed(1).padStart(5)} ${a.score.toFixed(1).padStart(7)}  ${topFixes(a, 1)[0]?.fix ?? 'nothing to fix'}`);
    }
    const mean = audits.reduce((t, a) => t + a.score, 0) / (audits.length || 1);
    console.log(`\n${audits.length} styles, mean ${mean.toFixed(1)}/10. One style with every fix: vp styles audit <id>. The look counts 70%: score it by eye with skills/video-style AUDIT (unreviewed styles stop at 6).`);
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
  writeFileSync(file, `${JSON.stringify({...raw, review}, null, 2)}\n`);
  console.log(`Saved the look review in ${file}.`);
}
