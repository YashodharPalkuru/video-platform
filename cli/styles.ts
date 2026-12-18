/**
 * vp styles: the platform's style library (templates/styles/<id>) without a video.
 *   vp styles                     list the styles by gallery shelf, with what each is best for
 *   vp styles suggest "<topic>"   which base style fits a topic (for a video: vp explainer style <slug> --suggest)
 *   vp styles new <id> [--from-study <channel>/style/<study>] [--like <id>]
 *                                 scaffold templates/styles/<id>/ (style.json that parses, style.md with the standard
 *                                 sections) for skills/video-style to finish; --from-study copies the study's pace and
 *                                 palette hints into notes, --like starts from an existing style's grammar
 *   vp styles audit [<id> | --all] [--json]
 *                                 score styles 0-10 with a fix list per category (src/styles/audit.ts); without a
 *                                 recorded visual check the score is provisional (the file score only)
 *   vp styles audit <id> --visual <0-10> --notes "<what the frames show>" [--ref <kind>[:<id>[:<score>]]] [--frames a,b]
 *                                 record Claude's visual check in templates/styles/<id>/audit.json (skills/video-style)
 * Runs anywhere: it needs no channel.
 */
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {auditInput, loadFormats, loadStyles, readVisual, stylesDir} from '../src/styles/library';
import {suggestionLines, suggestStyles} from '../src/styles/suggest';
import {auditLines, auditStyle, topFixes, type VisualCheck} from '../src/styles/audit';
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
  '       vp styles audit <id> --visual <0-10> --notes "<what the frames show>" [--ref frame|film|style|outside[:<id>[:<score>]]] [--frames <clip@50%,...>]',
].join('\n');
const arg = (k: string) => { const i = rest.indexOf(`--${k}`); return i >= 0 ? rest[i + 1] : undefined; };
const positional = () => rest.filter((x, i) => !x.startsWith('--') && !['--from-study', '--like', '--visual', '--notes', '--ref', '--frames'].includes(rest[i - 1] ?? ''));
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
  const specs = styles.map((s) => s.spec);
  const visual = arg('visual');
  if (visual !== undefined) {
    // Record the visual check: Claude looked at the frames (skills/video-style AUDIT step 2) and gives the score.
    const e = id ? styles.find((s) => s.id === id) ?? die(`no style "${id}" (vp styles lists them)`) : die('--visual needs a style id');
    const score = Number(visual), notes = arg('notes')?.trim();
    if (!(score >= 0 && score <= 10)) die('--visual takes a score from 0 to 10');
    if (!notes || notes.length < 20) die('--notes is required: say what the frames show, frame by frame for each problem');
    const [kind, refId, refScore] = (arg('ref') ?? '').split(':');
    if (kind && !['frame', 'film', 'style', 'outside'].includes(kind)) die('--ref is frame, film, style or outside, optionally :<id>:<score>');
    const v: VisualCheck = {score, date: new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10), notes: notes!,
      ...(kind ? {reference: {kind: kind as 'frame', ...(refId ? {id: refId} : {}), ...(refScore ? {score: Number(refScore)} : {})}} : {}),
      ...(arg('frames') ? {frames: arg('frames')!.split(',').map((x) => x.trim()).filter(Boolean)} : {})};
    const file = join(e.dir, 'audit.json');
    const prev = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown> : {};
    writeFileSync(file, `${JSON.stringify({...prev, visual: v}, null, 1)}\n`);
    if (!readVisual(e.dir)) die(`${file}: the visual check did not read back`);
  }
  const pick = id ? [styles.find((s) => s.id === id) ?? die(`no style "${id}" (vp styles lists them)`)] : styles;
  const audits = pick.map((e) => auditStyle(auditInput(e), specs));
  if (rest.includes('--json')) console.log(JSON.stringify(id ? audits[0] : audits, null, 1));
  else if (id) console.log(auditLines(audits[0]).join('\n'));
  else {
    console.log(`${'style'.padEnd(20)} file visual final`);
    for (const a of [...audits].sort((x, y) => x.score - y.score || x.id.localeCompare(y.id))) {
      console.log(`${a.id.padEnd(20)} ${a.file.toFixed(1).padStart(4)}  ${a.visual ? a.visual.score.toFixed(1).padStart(4) : '   -'}  ${a.provisional ? `${a.score.toFixed(1)}?` : a.score.toFixed(1).padStart(4)}  ${topFixes(a, 1)[0]?.fix ?? 'nothing to fix'}`);
    }
    const mean = audits.reduce((t, a) => t + a.score, 0) / (audits.length || 1);
    const prov = audits.filter((a) => a.provisional).length;
    console.log(`\n${audits.length} styles, mean ${mean.toFixed(1)}/10${prov ? `; ${prov} provisional (no visual check yet, marked ?)` : ''}. One style with every fix: vp styles audit <id>. The visual check (frames against the essence and a reference) is in skills/video-style.`);
  }
} else die(USAGE);
