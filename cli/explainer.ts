/**
 * The explainer tools: the boring, exact work under the studio's chat (Claude decides, these do).
 *   vp explainer status <slug> [--json]          which steps are done (the studio's left rail)
 *   vp explainer style <slug> [--use <id>] [--update] [--suggest] the styles (templates/styles): list, or pick one for this video
 *   vp explainer format <slug> [--use <id>]     the formats (templates/formats): list, or pick one for this video
 *   vp explainer check <slug> [--drafts]         shots.json (or the options in shots-drafts.json) against its files, cards, styles and format
 *   vp explainer keep <slug> <step>              a step marked "look at this" is still fine: keep it
 *   vp explainer sample "<text>" --voice <id> --out <file.mp3> [--voice <id2> --out <file2.mp3> ...] --confirm [--model eleven_v4 --voice-lang te]
 *                                                a short voice sample (≤ 300 characters) per voice (paid)
 *   vp explainer voice <slug> --voice <id> --confirm             the whole story, with word timings (paid). Model and
 *       language: video.json {"voice": {"model", "lang"}} (default Multilingual v2); a shot's "cue" ("[curious]") is
 *       sent before its line as an emotion tag (Eleven v3/v4), never shown
 *   vp explainer host <slug> [--take <recording>] who talks and where they sit (docs/explainer.md, The host): a person's recording
 *       becomes the narration and is laid over the shots. [--layout corner|side|full|hidden [--only <id,id>]] [--corner bottom-left] [--off]
 *   vp explainer times <slug>                    redo shot timings from the saved voice (free: after editing shot lines' punctuation)
 *   vp explainer times <slug> --estimate         timings from word counts (2.6 words/s, 4 s minimum) before any voice: dry runs, previews
 *   vp explainer image <slug> --out <rel.png> --prompt "..." [--ref <rel.png>]...   one image (owner's plan: Codex, or agy per explainer.images)
 *   vp explainer images <slug> [--only <id,id>]  every shot image that is missing (from shots.json picture + look)
 *   vp explainer previews <slug> [--only ids]   one still per shot with every layer in place (the studio's image board)
 *   vp explainer images <slug> --redo <image> --note "<what to change>"   repaint one image (the old one goes to images/.old/)
 *   vp explainer sheet <slug>                    16-frame contact sheet, for Claude to check before the owner sees it
 *   vp explainer music <slug>                   the channel's music library (music/library.json): file, length, licence
 *   vp explainer music <slug> --use <file>      the video's soundtrack (music.json): the build uses it, the publish step credits it
 *   vp explainer music <slug> --none             no music in this video, not even the channel's bed
 *   vp explainer music <slug> --make "<brief>" [--seconds 180] --confirm   a new instrumental track from ElevenLabs Music (paid)
 *   vp explainer scenes <slug> [--only a,b] [--since <time>]   render shots' 3D scenes (shot "scene": a composition in the channel's Remotion project scenes/) to frames
 *   vp explainer audit <slug> [--round N]       blind audit of the built video: frames + sheets, 3 fresh Claude auditors (your plan), medians
 *   vp explainer build <slug> [--draft] [--no-end-card]   the video: out/<slug>/<lang>/<slug>-<lang>.mp4 + .srt, with
 *                                                the end card for YouTube's end screen (channel.yaml explainer.endCard, 12 s; 5 s on a video under a minute)
 *   vp explainer end-card <slug>                 add the end card to a video built without one (its shots are not drawn again)
 *   vp explainer shorts <slug> [--only <id>]     vertical cuts from shorts/cuts.json: out/<slug>/shorts/
 *   vp explainer setup                           the Python it needs (Pillow), in a private folder
 * Files: src/explainer/files.ts. Shot list format: src/explainer/shots.ts. Render engine: cli/explainer/build.py.
 */
import {ESTIMATE_MIN, ESTIMATE_WPS, estimateTimes, shotTimes as timesOf, spanAlignment, type Alignment} from '../src/explainer/timing';
import {bestDraftVoice} from './voice/draft';
import {scriptLanguage} from '../src/explainer/timing';
import {spawn, spawnSync} from 'node:child_process';
import {constants as fsConstants, copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {basename, dirname, join, relative, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadChannel, PUBLIC} from './channel';
import {loadEnv} from './env';
import {explainerFiles} from '../src/explainer/files';
import {ShotList} from '../src/explainer/shots';
import {checkShots, notMadeYet, type CheckResult} from '../src/explainer/check';
import {imageKey, sceneKey, type RailFile} from '../src/explainer/freshness';
import {keepStep} from '../src/explainer/keep';
import {narrationKey, stepViews} from '../src/explainer/progress';
import {loadFormats, loadStyles} from '../src/styles/library';
import {styleIdOf} from '../src/styles/aliases';
import {Format, type Style} from '../src/styles/spec';
import type {Intent} from '../src/styles/intents';
import {suggestionLines, suggestStyles} from '../src/styles/suggest';
import {loadCards} from '../src/shots/library';
import {paceFor} from '../src/styles/scene-contract';
import {auditorBrief, belowTarget, panelScores, sampleEvery, type AuditLoop} from '../src/explainer/audit';
import {claudeEnv} from '../src/studio/claude';
import {appendCostEntry} from '../src/ledger/store';
import {musicCredits, paidProblems, voiceCredits} from '../src/ledger/paid';
import {markSelf} from '../src/agents/lineage';
import {pythonCmd, venvPython} from '../src/host/os';
import {analyseBeats} from '../src/beats/run';
import {snapCuts, onBeatShare, type BeatGrid} from '../src/beats/grid';
import {agentBin} from '../src/agents/setup';
import {parseModelRef, type AgentId} from '../src/agents';
import {agentOnce} from '../src/studio/onboard';
import {endCardSeconds} from '../src/explainer/config';
import {masterInPlace} from '../src/explainer/master';
import {CORNERS, hostProblems, LAYOUTS, layoutOf, type Layout} from '../src/explainer/host';
import {HOST_VOICE, hostVoiceProblem, readHost, useTake, writeHost} from '../src/explainer/host-take';
import {platformRoot} from '../src/scaffold/channel';
import {browserReady, ensureScenes, kitMissing, libraryEntry, linkSceneMedia, scenesDir} from '../src/scaffold/scenes';
import {RUNTIME_MARK} from '../src/store/runtime';

const argv = process.argv.slice(2);
const [sub, ...rest] = argv;
const arg = (k: string) => { const i = rest.indexOf(`--${k}`); return i >= 0 ? rest[i + 1] : undefined; };
const many = (k: string) => rest.flatMap((a, i) => (a === `--${k}` && rest[i + 1] ? [rest[i + 1]] : []));
const flag = (k: string) => rest.includes(`--${k}`);
const VALUED = new Set(['--since', '--voice', '--out', '--prompt', '--ref', '--only', '--lang', '--use', '--make', '--seconds', '--round', '--redo', '--note', '--model', '--voice-lang', '--take', '--layout', '--corner']);
const pos = rest.filter((a, i) => !a.startsWith('--') && !VALUED.has(rest[i - 1]));
const die = (m: string): never => { console.error(m); process.exit(1); };
let painting = false;
const VENV = process.env.VP_EXPLAINER_VENV ?? join(homedir(), '.cache', 'video-platform', 'explainer-py');
const ENGINE = fileURLToPath(new URL('./explainer/build.py', import.meta.url));

if (sub === 'setup') { setup(); process.exit(0); }
if (!sub || sub === '--help') { console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0]); process.exit(0); }

loadEnv();
const ch = loadChannel();
const slug = pos[0] ?? die(`usage: vp explainer ${sub} <slug> (vp explainer --help)`);
if (sub !== 'sample' && !/^[a-z0-9][a-z0-9-]*$/.test(slug)) die(`bad slug ${slug}`);
const lang = arg('lang') ?? ch.baseLanguage;
const f = explainerFiles(ch.paths.videos, ch.paths.out, slug, lang);
const ledger = resolve(process.env.VOICE_LEDGER ?? ch.paths.ledger);
/** Stop before a paid call that would pass a cap (credits or money). */
const withinCaps = (credits: number, forSlug: string, chars?: number) => {
  const why = paidProblems(ch, ledger, {provider: 'elevenlabs', credits, chars, slug: forSlug});
  if (why.length) die(`not started, nothing was charged:\n${why.map((x) => `  ${x}`).join('\n')}`);
};
const readJson = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
const shotList = () => {
  if (!existsSync(f.shots)) die(`${f.shots} does not exist yet (the Shots step writes it)`);
  const r = ShotList.safeParse(readJson(f.shots));
  if (!r.success) die(`${f.shots} is invalid:\n${r.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n')}`);
  return r.data!;
};

/** The soundtrack and whoosh the build mixes in. */
const sounds = () => {
  // Sounds from channel.yaml `sounds` (files under public/): a bed named music, bed or focus, and a whoosh.
  const sound = (id: string) => { const e = ch.sounds[id]; const file = typeof e === 'string' ? e : e?.file; return file && existsSync(resolve(PUBLIC(), file)) ? resolve(PUBLIC(), file) : undefined; };
  // The video's own soundtrack (the Soundtrack step) first; else a channel bed from channel.yaml sounds.
  const pick = existsSync(f.music) ? readJson(f.music) as {file?: string | null} : undefined;
  if (pick && !pick.file) return {music: undefined, whoosh: sound('whoosh')}; // the owner wants no music: no channel bed either
  const own = pick ? resolve(pick.file!) : undefined;
  if (own && !existsSync(own)) die(`the soundtrack ${own} is missing (music.json): put it back or pick another (vp explainer music ${slug})`);
  return {music: own ?? sound('music') ?? sound('bed') ?? sound('focus'), whoosh: sound('whoosh')};
};
/** Seconds of end card (channel.yaml explainer.endCard), shorter on a video under a minute. */
const endCard = () => endCardSeconds((ch as {explainer?: {endCard?: number}}).explainer?.endCard,
  existsSync(f.times) ? Math.max(0, ...(readJson(f.times) as [string, number, number][]).map(([, , b]) => b)) : 0);

/** The channel's main and guest styles (channel.yaml explainer.style). */
const channelStyle = (ch as {explainer?: {style?: {main?: string; guests: string[]}}}).explainer?.style;
const idOf = (p: string) => { try { return readJson(p).id as string; } catch { return undefined; } };
/** Holds a shot list to everything in SHOT_CHECKS; card and scene lengths count once the shots have times. */
const check = (s: ShotList, o: {timed?: boolean} = {}): CheckResult => checkShots({
  list: s, exists: (rel) => existsSync(join(f.dir, rel)),
  times: new Map(o.timed !== false && existsSync(f.times) ? (readJson(f.times) as [string, number, number][]).map(([id, a, b]) => [id, [a, b] as const]) : []),
  cards: () => loadCards(platformRoot()).cards, styles: () => new Map(loadStyles(platformRoot()).map((x) => [x.id, x.spec])),
  base: idOf(f.style), format: loadFormats(platformRoot()).find((x) => x.id === idOf(f.format))?.spec, guests: channelStyle?.guests,
  kitMissing: () => kitMissing(scenesDir(process.cwd(), ch)), endCard: endCard(),
  ...(o.timed !== false ? {host: readHost(f), hostVoice: existsSync(f.voice) ? hostVoiceProblem(f) : undefined} : {}),
});
const sayAdvice = (advice: string[]) => { for (const x of advice) console.log(`  advice (not a problem; fine when the owner asked for it): ${x}`); };
/** The voice just set the real shot times: a card's length was chosen from an estimate, so say now which no longer fit, not after the build. */
const sayMisfits = (s: ShotList) => {
  const r = check(s), p = [...r.block, ...r.fix].filter((x) => !notMadeYet(x));
  if (p.length) console.log(`with this voice ${p.length} shot problem(s), fix in shots.json before the look (another card or scene, or join shots; keep the words, they are voiced): ${p.join('; ')}`);
  sayAdvice(r.advice);
};
/** What an image or a scene was made from (images/made.json, scenes/made.json), so a later change shows. */
const noteMade = (file: string, name: string, key?: string) => {
  const was = (() => { try { return readJson(file); } catch { return {}; } })();
  if (key) was[name] = key; else delete was[name];
  mkdirSync(dirname(file), {recursive: true});
  writeFileSync(file, JSON.stringify(was, null, 1) + '\n');
};
/** The render check every final build ends with: the upload gate reads its report. */
const renderCheck = () => {
  const r = spawnSync(process.execPath, [join(platformRoot(), 'cli', 'vp.mjs'), 'qa', slug, '--lang', lang], {stdio: 'inherit'});
  if (r.status !== 0) console.log(`the render check found something (vp qa ${slug}): fix it, or tell the owner why it is fine`);
};

switch (sub) {
  case 'status': {
    if (!existsSync(f.dir)) die(`no video ${slug} (${f.dir} does not exist)`);
    const read = (k: RailFile) => { const p = f[k]; return existsSync(p) ? readFileSync(p, 'utf8') : undefined; };
    const hasScenes = (() => { try { return /"remotion"\s*:/.test(readFileSync(join((ch as {explainer?: {scenes?: string}}).explainer?.scenes ?? 'scenes', 'package.json'), 'utf8')); } catch { return false; } })();
    const steps = stepViews(f, existsSync, read, (p) => (existsSync(p) ? statSync(p).mtimeMs : 0), {scenes: hasScenes});
    if (flag('json')) console.log(JSON.stringify(steps, null, 1));
    else for (const s of steps) console.log(`${s.state === 'done' ? '✓' : s.state === 'now' ? '→' : ' '} ${s.name.padEnd(8)} ${s.kind === 'you' ? 'you pick' : 'auto    '} ${s.detail ?? ''}${s.check ? `  look at this: ${s.check}` : ''}`);
    break;
  }
  case 'check': {
    // --drafts: the options of the Shots step before the owner picks one, so every option can be built.
    if (flag('drafts')) {
      const file = join(f.dir, 'shots-drafts.json');
      if (!existsSync(file)) die(`${file} does not exist (the Shots step writes it)`);
      let bad = 0;
      for (const [i, o] of ((readJson(file).options ?? []) as {title?: string; shots?: unknown}[]).entries()) {
        const r = ShotList.safeParse({shots: o.shots});
        const c = r.success ? check(r.data, {timed: false}) : {block: r.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`), fix: [], advice: []};
        const p = [...c.block, ...c.fix].filter((x) => !notMadeYet(x));
        bad += p.length;
        console.log(`option ${i + 1}${o.title ? ` (${o.title})` : ''}: ${p.length ? `${p.length} problem(s)` : 'ok'}`);
        for (const x of p) console.log(`  ${x}`);
        sayAdvice(c.advice);
      }
      process.exit(bad ? 1 : 0);
    }
    const s = shotList(), r = check(s), p = [...r.block, ...r.fix];
    for (const x of p) console.log(`  ${x}`);
    sayAdvice(r.advice);
    console.log(p.length ? `${p.length} problem(s)` : `ok: ${s.shots.length} shots`);
    process.exit(p.some((x) => !/does not exist yet/.test(x)) ? 1 : 0);
  }
  // eslint-disable-next-line no-fallthrough
  case 'keep': {
    try { keepStep(f.checked, pos[1] ?? ''); } catch (e) { die((e as Error).message); }
    console.log(`ok ${pos[1]} stays as it is`);
    break;
  }
  case 'sample': {
    const text = slug;
    if (text.length > 300) die('a sample is at most 300 characters (the whole story is vp explainer voice --confirm)');
    const voices = many('voice'), outs = many('out');
    if (!voices.length || voices.length !== outs.length) die('--voice <ElevenLabs voice id> --out <file.mp3>, once per voice');
    if (!flag('confirm')) die(`${voices.length} sample${voices.length > 1 ? 's' : ''} of ${text.length} characters of paid ElevenLabs voice: add --confirm (in the studio: a pick card with "sample", the owner's click makes them)`);
    withinCaps(voiceCredits(text.length, voiceModel().model) * voices.length, 'audition', text.length * voices.length);
    for (const [i, voice] of voices.entries()) {
      const r = await tts(text, voice, 'audition');
      mkdirSync(dirname(outs[i]), {recursive: true});
      writeFileSync(outs[i], Buffer.from(r.audio_base64, 'base64'));
      console.log(`ok ${outs[i]} (${text.length} characters)`);
    }
    break;
  }
  case 'voice': {
    if (flag('draft')) {
      // The free draft voice (macOS say), for testing a video end to end without credits. Each line is spoken on its
      // own, so every shot starts exactly where its line does. Never published: the gate refuses it (licence: personal,
      // non-commercial use only).
      if (process.platform !== 'darwin') die('the draft voice needs macOS `say`');
      // The script's own language: a Telugu or Hindi script in an English channel gets that language's Mac voice.
      const s = shotList(), said = scriptLanguage(s.shots.map((x) => x.line).join(' ')) ?? lang;
      const v = arg('voice') ?? bestDraftVoice(said), rate = process.env[`DRAFT_RATE_${said.toUpperCase()}`] ?? '160';
      const tmp = join(f.dir, 'voice', '.draft');
      rmSync(tmp, {recursive: true, force: true}); mkdirSync(tmp, {recursive: true});
      const spans: [number, number][] = [], parts: string[] = [];
      let t = 0;
      // The text as shotTimes reads it (one space between words), from a file: a line may start with "-".
      const lines = s.shots.map((x) => x.line.replace(/\s+/g, ' ').trim());
      s.shots.forEach((x, i) => {
        const aiff = join(tmp, `${String(i).padStart(3, '0')}.aiff`), txt = join(tmp, `${String(i).padStart(3, '0')}.txt`);
        writeFileSync(txt, lines[i]);
        const r = spawnSync('say', ['-v', v, '-r', rate, '-o', aiff, '-f', txt], {encoding: 'utf8'});
        if (r.status !== 0) die(`say failed on shot ${x.id}: ${r.stderr || r.error?.message}`);
        const d = Number(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', aiff], {encoding: 'utf8'}).stdout.trim());
        if (!(d > 0)) die(`no audio for shot ${x.id}`);
        spans.push([+t.toFixed(3), +(t + d).toFixed(3)]); parts.push(resolve(aiff)); t += d;
      });
      // A voice that cannot read the script says it in a blur (or not at all): about 15 characters a second is speech.
      const chars = lines.join(' ').length;
      if (chars / t > 40) die(`the draft voice ${v} read ${chars} characters in ${t.toFixed(1)} s: it cannot read this script's language (${said}); install a ${said} voice in System Settings > Accessibility > Spoken Content, or pass --voice <name>`);
      mkdirSync(dirname(f.voice), {recursive: true});
      const list = join(tmp, 'list.txt');
      writeFileSync(list, parts.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n'));
      const enc = spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-ar', '44100', '-ac', '1', '-b:a', '128k', f.voice], {encoding: 'utf8'});
      if (enc.status !== 0) die(`ffmpeg: ${enc.stderr}`);
      const al = spanAlignment(lines, spans);
      const text = s.shots.map((x) => x.line.trim()).join(' ');
      writeFileSync(f.alignment, JSON.stringify(al));
      writeFileSync(f.voiceJson, JSON.stringify({voice: `draft:${v}`, draft: true, chars: text.length, script: narrationKey(text), at: new Date().toISOString()}, null, 1) + '\n');
      const times = (() => { try { return timesOf(al, s.shots); } catch (e) { return die(`${(e as Error).message} (fix shots.json, then: vp explainer voice ${slug} --draft)`); } })();
      writeFileSync(f.times, JSON.stringify(times, null, 1) + '\n');
      rmSync(tmp, {recursive: true, force: true});
      console.log(`ok draft voice (macOS ${v}, free, testing only): ${times.length} shots, ${t.toFixed(1)} s`);
      sayMisfits(s);
      break;
    }
    const voice = arg('voice') ?? (existsSync(f.voiceJson) ? readJson(f.voiceJson).voice : undefined) ?? die('--voice <ElevenLabs voice id> (or voice/voice.json from the Voice pick)');
    if (voice === HOST_VOICE) die(`this video is spoken by its host's recording: vp explainer host ${slug} --take <recording> for a new one, or --off and then pick a voice`);
    const s = shotList();
    const text = s.shots.map((x) => x.line.trim()).join(' ');
    // What is sent: each line with its optional emotion cue ("[curious]") in front. The cue steers the delivery on
    // models with audio tags (Eleven v3/v4); timing still finds the line itself, and the staleness key stays the lines.
    const spoken = s.shots.map((x) => (x.cue ? `${x.cue} ` : '') + x.line.trim()).join(' ');
    if (!flag('confirm')) die(`the whole story is ${spoken.length} characters of paid ElevenLabs voice: add --confirm (the studio does this when you pick the voice)`);
    withinCaps(voiceCredits(spoken.length, voiceModel().model), slug, spoken.length);
    const r = await tts(spoken, voice, 'voice');
    mkdirSync(dirname(f.voice), {recursive: true});
    writeFileSync(f.voice, Buffer.from(r.audio_base64, 'base64'));
    writeFileSync(f.alignment, JSON.stringify(r.alignment));
    writeFileSync(f.voiceJson, JSON.stringify({voice, chars: text.length, script: narrationKey(text), at: new Date().toISOString()}, null, 1) + '\n');
    const times = (() => { try { return timesOf(r.alignment, s.shots); } catch (e) { return die(`${(e as Error).message} (the voice is saved; fix shots.json, then: vp explainer times ${slug})`); } })();
    writeFileSync(f.times, JSON.stringify(times, null, 1) + '\n');
    console.log(`ok ${times.length} shots, ${times.at(-1)![2].toFixed(1)} s of voice (${voiceModel().model})`);
    sayMisfits(s);
    break;
  }
  case 'host': {
    try {
      const only = arg('only')?.split(',').filter(Boolean);
      if (arg('take')) {
        const r = useTake(f, shotList(), arg('take')!, lang);
        console.log(`ok the recording is the narration: ${r.shots} shots, ${r.seconds.toFixed(1)} s`);
        for (const n of r.notes) console.log(`note: ${n}`);
        for (const m of r.missing) console.log(`  shot ${m.id}: only ${Math.round(m.share * 100)}% of its words were heard: "${m.line.slice(0, 60)}"`);
        for (const x of r.extra) console.log(`  ${x.from.toFixed(1)}-${x.to.toFixed(1)} s was said but is not in the script: "${x.text.slice(0, 80)}"`);
      }
      const h = readHost(f);
      if (flag('off')) {
        if (!h) die('this video has no host');
        rmSync(f.host);
        console.log(`${slug}: voice only again. The recording is still in ${f.dir}/host/ and is still the narration until another voice is made`);
        break;
      }
      if (!h) die(`${slug} is voice only. A host needs a recording: vp explainer host ${slug} --take <file>`);
      const layout = arg('layout'), corner = arg('corner');
      if (layout && !(layout in LAYOUTS)) die(`no layout ${layout} (${Object.keys(LAYOUTS).join(', ')})`);
      if (corner && !(CORNERS as readonly string[]).includes(corner)) die(`no corner ${corner} (${CORNERS.join(', ')})`);
      const s = shotList();
      if (only) { const bad = only.filter((id) => !s.shots.some((x) => x.id === id)); if (bad.length) die(`no shot ${bad.join(', ')}`); if (!layout) die('--only goes with --layout'); }
      if (layout && only) for (const id of only) h!.shots[id] = layout as Layout;
      else if (layout) h!.layout = layout as Layout;
      if (corner) h!.corner = corner as typeof CORNERS[number];
      if (layout || corner) writeHost(f, h!);
      console.log(s.shots.map((x) => `  ${x.id.padEnd(8)} ${layoutOf(h!, x.id)}`).join('\n'));
      for (const x of hostProblems(h!, s)) console.log(`  ${x}`);
    } catch (e) { die((e as Error).message); }
    break;
  }
  case 'times': {
    if (flag('estimate')) {
      // No voice yet (it is paid and the owner's call): time each shot from its word count so scenes, checks and previews run.
      const est = estimateTimes(shotList().shots);
      if (existsSync(f.alignment) && !flag('force')) die('this video has a voice: its real timings win (vp explainer times without --estimate; --force to estimate anyway)');
      mkdirSync(dirname(f.times), {recursive: true});
      writeFileSync(f.times, JSON.stringify(est, null, 1) + '\n');
      console.log(`${est.length} shots timed from word counts (${ESTIMATE_WPS} words/s, at least ${ESTIMATE_MIN} s): ${est.at(-1)![2].toFixed(1)} s. Estimates: vp explainer voice replaces them.`);
      break;
    }
    if (!existsSync(f.alignment)) die('no voice yet: vp explainer voice first (or vp explainer times --estimate for timings from word counts)');
    const s = shotList();
    const times = (() => { try { return timesOf(JSON.parse(readFileSync(f.alignment, 'utf8')), s.shots); } catch (e) { return die((e as Error).message); } })();
    writeFileSync(f.times, JSON.stringify(times, null, 1) + '\n');
    console.log(`${times.length} shots timed`);
    sayMisfits(s);
    break;
  }
  case 'image': {
    const out = arg('out') ?? die('--out <path in the video folder, e.g. look/blueprint.png>');
    const prompt = arg('prompt') ?? die('--prompt "<what the picture shows>"');
    paint(out, prompt, many('ref'));
    if (/^images\//.test(out)) noteMade(f.imagesMade, out); // painted from its own words: nothing to compare it with
    break;
  }
  case 'images': {
    const s = shotList();
    const look = existsSync(f.look) ? readJson(f.look) : {};
    const only = arg('only')?.split(',');
    const todo = new Map<string, {prompt: string; refs: string[]; key: string}>();
    const redo = arg('redo');
    if (redo) {
      // One image again, with the owner's note: the old one is kept in images/.old/ (the board shows it as earlier).
      const sh = s.shots.find((x) => x.image === redo || x.reveal?.image === redo) ?? die(`no shot uses ${redo}`);
      if (!sh.picture) die(`shot ${sh.id} has no "picture" to paint from`);
      const note = (arg('note') ?? '').trim();
      const old = join(f.dir, redo);
      let keep = '';
      if (existsSync(old)) {
        keep = join(f.dir, 'images', '.old', `${basename(redo).replace(/\.[^.]+$/, '')}-${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}${redo.match(/\.[^.]+$/)?.[0] ?? '.png'}`);
        mkdirSync(dirname(keep), {recursive: true});
        renameSync(old, keep);
      }
      const style = redo === sh.reveal?.image ? look.reveal ?? look.style : look.style;
      try { paint(redo, `${look.prompt ? `${look.prompt} ` : ''}${sh.picture}${note ? ` The owner's note on the last version, follow it: ${note}` : ''}`, [style, ...(sh.refs ?? [])].filter(Boolean)); }
      catch (e) { if (keep && !existsSync(old)) renameSync(keep, old); die(`✗ ${redo}: ${(e as Error).message} (the old image is back in place)`); }
      noteMade(f.imagesMade, redo, imageKey(sh, redo, look));
      console.log(`ok repainted ${redo}`);
      break;
    }
    for (const sh of s.shots) {
      if (only && !only.includes(sh.id)) continue;
      if (sh.scene && !only) continue; // a scene draws its own picture: paint its backdrop only when asked by shot id
      for (const img of [sh.image, sh.reveal?.image]) {
        if (!img || img === 'grid' || img.startsWith('#') || existsSync(join(f.dir, img)) || todo.has(img)) continue;
        if (!sh.picture) { console.log(`skip ${img}: shot ${sh.id} has no "picture" to paint from`); continue; }
        const style = img === sh.reveal?.image ? look.reveal ?? look.style : look.style;
        todo.set(img, {prompt: `${look.prompt ? `${look.prompt} ` : ''}${sh.picture}`, refs: [style, ...(sh.refs ?? [])].filter(Boolean), key: imageKey(sh, img, look)});
      }
    }
    if (!todo.size) { console.log('every shot image exists'); break; }
    console.log(`${todo.size} image(s) to paint, about 2-3 minutes each`);
    let failed = 0;
    for (const [img, t] of todo) { try { paint(img, t.prompt, t.refs); noteMade(f.imagesMade, img, t.key); } catch (e) { failed++; console.log(`✗ ${img}: ${(e as Error).message}`); } }
    if (failed) die(`${failed} image(s) failed: run again to retry only those`);
    break;
  }
  case 'previews': {
    shotList(); needVoice();
    mkdirSync(f.previews, {recursive: true});
    py(['previews', '--dir', f.dir, '--out-dir', f.previews, '--draft', ...(arg('only') ? ['--only', arg('only')!] : [])]);
    break;
  }
  case 'sheet': {
    shotList(); needVoice();
    mkdirSync(dirname(f.sheet), {recursive: true});
    py(['sheet', '--dir', f.dir, '--out', f.sheet]);
    break;
  }
  case 'build': {
    const s = shotList(); needVoice();
    const r = check(s);
    if (r.block.length) die(`fix the shot list first:\n${r.block.map((x) => `  ${x}`).join('\n')}`);
    for (const x of r.fix) console.log(`  worth fixing: ${x}`);
    sayAdvice(r.advice);
    const out = flag('draft') ? f.draft : f.video;
    mkdirSync(dirname(out), {recursive: true});
    const {music, whoosh} = sounds();
    const cuts = beatCuts(s);
    const t0 = Date.now();
    py(['build', '--dir', f.dir, '--out', out, ...(cuts ? ['--cuts', cuts] : []), '--end-card', String(flag('no-end-card') ? 0 : endCard()), ...(flag('draft') ? ['--draft'] : ['--srt', f.captions]), ...(music ? ['--music', music] : []), ...(whoosh ? ['--whoosh', whoosh] : [])]);
    if (!flag('draft')) console.log(masterInPlace(out, join(platformRoot(), 'cli', 'vp.mjs')));
    appendCostEntry(ledger, {at: new Date().toISOString(), provider: 'render', kind: 'render', slug, lang, scene: flag('draft') ? 'draft' : 'final', seconds: Math.round((Date.now() - t0) / 1000)});
    if (!flag('draft')) py(['sheet', '--dir', f.dir, '--out', f.sheet, '--end-card', String(flag('no-end-card') ? 0 : endCard())]);
    if (!flag('draft')) renderCheck();
    break;
  }
  case 'end-card': {
    shotList(); needVoice();
    if (!existsSync(f.video)) die(`build the video first (${f.video})`);
    if (!endCard()) die('this channel has no end card (channel.yaml explainer.endCard: 0)');
    const {music, whoosh} = sounds();
    const tmp = `${f.video}.with-card.mp4`;
    py(['endcard', '--dir', f.dir, '--in', f.video, '--out', tmp, '--end-card', String(endCard()), ...(music ? ['--music', music] : []), ...(whoosh ? ['--whoosh', whoosh] : [])]);
    renameSync(tmp, f.video);
    console.log(masterInPlace(f.video, join(platformRoot(), 'cli', 'vp.mjs')));
    py(['sheet', '--dir', f.dir, '--out', f.sheet, '--end-card', String(endCard())]);
    renderCheck();
    break;
  }
  case 'shorts': {
    if (!existsSync(f.cuts)) die(`${f.cuts} does not exist yet: Claude picks the cuts (id, from, to, hook, focus)`);
    if (!existsSync(f.video)) die(`build the video first (${f.video})`);
    const cuts: {id: string}[] = readJson(f.cuts).cuts;
    if (arg('only') && !cuts.some((c) => String(c.id) === arg('only'))) die(`no cut ${arg('only')} in ${f.cuts} (cuts: ${cuts.map((c) => c.id).join(', ') || 'none'})`);
    for (const c of cuts) {
      if (arg('only') && String(c.id) !== arg('only')) continue;
      const out = f.short(String(c.id));
      mkdirSync(dirname(out), {recursive: true});
      py(['short', '--dir', f.dir, '--cut', String(c.id), '--long', f.video, '--out', out]);
    }
    break;
  }
  case 'style':
  case 'format': {
    // Every video is a STYLE (templates/styles/<id>: style.json + style.md, and for code-drawn styles a drawing kit and
    // a Remotion project) times a FORMAT (templates/formats/<id>: format.json + format.md). Picking one copies its two
    // files into the video. `format --use comic|painted` (from before styles existed) picks that style.
    const styles = loadStyles(platformRoot()), formats = loadFormats(platformRoot());
    const use = arg('use') && styleIdOf(arg('use')!);
    const kind = sub === 'style' || (use && !formats.some((x) => x.id === use) && styles.some((x) => x.id === use)) ? 'style' : 'format';
    const curOf = (p: string) => { try { return readJson(p).id as string; } catch { return undefined; } };
    if (kind === 'style' && flag('suggest')) {
      // Which style fits this video: the topic (brief.md, the picked topic) and, once there is one, the shot list.
      const picks = (() => { try { return readJson(f.picks) as {topic?: {title?: string}}; } catch { return {}; } })();
      const brief = existsSync(f.brief) ? readFileSync(f.brief, 'utf8') : '';
      const topic = [picks.topic?.title, brief.slice(0, 2000)].filter(Boolean).join('\n') || slug.replace(/-/g, ' ');
      const shots = existsSync(f.shots) ? (readJson(f.shots).shots as {id: string; line: string; intent?: Intent}[]).map((s) => ({id: s.id, line: s.line, intent: s.intent})) : undefined;
      const fmt = (() => { try { return Format.parse(readJson(f.format)); } catch { return formats.find((x) => x.id === 'explainer')?.spec; } })();
      const specs = styles.map((x) => x.spec);
      console.log(`${slug}: ${shots ? `topic and ${shots.length} shots` : 'topic only (no shots.json yet)'}${curOf(f.style) ? `; base style now ${curOf(f.style)}` : ''}\n`);
      if (channelStyle?.main || channelStyle?.guests.length) console.log(`This channel: main style ${channelStyle.main ?? 'not set'}; guests ${channelStyle.guests.join(', ') || 'any'} (channel settings, Style)\n`);
      console.log(suggestionLines(specs, suggestStyles(specs, {topic, shots, format: fmt, current: curOf(f.style) ?? channelStyle?.main, guests: channelStyle?.guests})).join('\n'));
      console.log(`\nPick one: vp explainer style ${slug} --use <id>; a guest is "style": "<id>" on that shot in shots.json.`);
      break;
    }
    if (!use) {
      const list = kind === 'style' ? styles : formats, cur = curOf(kind === 'style' ? f.style : f.format);
      for (const x of list) console.log(`${x.id === cur ? '*' : ' '} ${x.id.padEnd(10)} ${x.spec.title}: ${x.spec.summary}`);
      if (!cur) console.log(`\n(no ${kind} picked for this video: vp explainer ${kind} <slug> --use <id>)`);
      break;
    }
    const entry = (kind === 'style' ? styles : formats).find((x) => x.id === use) ?? die(`no ${kind} ${use} (${kind}s: ${(kind === 'style' ? styles : formats).map((x) => x.id).join(', ')})`);
    if (entry.problems.length) die(entry.problems.join('\n'));
    mkdirSync(f.dir, {recursive: true});
    const json = kind === 'style' ? f.style : f.format, rules = kind === 'style' ? f.styleRules : f.formatRules;
    writeFileSync(json, JSON.stringify(entry.spec, null, 2) + '\n');
    copyFileSync(join(entry.dir, `${kind}.md`), rules);
    const skip = entry.spec.skip;
    console.log(`${slug}: ${kind} ${entry.spec.title}${skip.length ? ` (skips ${skip.join(', ')})` : ''}; rules in ${rules}`);
    if (kind === 'style') {
      if (!(entry.spec as Style).uses.includes('video')) console.log(`note: ${entry.spec.title} is made for ${(entry.spec as Style).uses.join(' and ')} shots, not a whole video. Tell the owner, and offer a base style with this one as a guest (vp explainer style ${slug} --suggest)`);
      // A video picked before styles existed holds the style in format.json: give it the default format instead.
      const old = curOf(f.format);
      if ((!old || styles.some((x) => x.id === old)) && formats.some((x) => x.id === 'explainer')) {
        const ex = formats.find((x) => x.id === 'explainer')!;
        writeFileSync(f.format, JSON.stringify(ex.spec, null, 2) + '\n');
        copyFileSync(join(ex.dir, 'format.md'), f.formatRules);
        console.log(`${slug}: format ${ex.spec.title}; rules in ${f.formatRules}`);
      }
      const st = entry.spec as Style;
      if (st.scenes && existsSync(join(entry.dir, 'kit'))) {
        const proj = scenesDir(process.cwd(), ch);
        // The kit is the platform's: copied in when missing, refreshed with --update. Channel pieces go in their own
        // files. A channel set up before styles existed keeps its kit in src/formats/<id>: refresh it there.
        const legacy = join(proj, 'src', 'formats', use), kit = existsSync(legacy) ? legacy : join(proj, 'src', 'styles', use);
        const freshKit = !existsSync(kit) || flag('update');
        // The project (the style's own when there is none), its packages and Remotion's browser, in one place.
        try { ensureScenes(proj, {platform: platformRoot(), template: join(entry.dir, 'project')}); } catch (e) { die((e as Error).message); }
        if (freshKit) {
          cpSync(join(entry.dir, 'kit'), kit, {recursive: true});
          console.log(`${flag('update') ? 'updated' : 'added'} the ${entry.spec.title} kit in ${relative(process.cwd(), kit)}/`);
        }
        if (kit === legacy) writeFileSync(rules, readFileSync(rules, 'utf8').replaceAll(`styles/${use}`, `formats/${use}`));
      }
    }
    break;
  }
  case 'scenes': {
    // Each shot with a "scene" is rendered by the channel's Remotion project (scenes/, or channel.yaml explainer.scenes)
    // to PNG frames the build plays as that shot's picture. The composition gets {shot, duration, words} as props
    // (words: [word, seconds into the shot]) and should take its length from duration (calculateMetadata).
    const s = shotList(); needVoice();
    const only = arg('only')?.split(',').map((x) => x.trim()).filter(Boolean);
    const todo = s.shots.filter((x) => x.scene && (!only || only.includes(x.id) || only.includes(x.scene!)));
    const since = arg('since') ? Date.parse(arg('since')!) : 0;
    if (Number.isNaN(since)) die(`--since ${arg('since')}: not a time (ISO, e.g. 2026-12-21T04:10:00Z)`);
    if (!todo.length) die(only ? `no shot with a scene matches ${only.join(',')}` : 'no shot has a "scene" yet');
    const proj = scenesDir(process.cwd(), ch);
    if (!existsSync(join(proj, 'package.json'))) die(`no Remotion project at ${proj} (package.json): vp scenes setup makes one, or set explainer.scenes in channel.yaml`);
    const bin = join(proj, 'node_modules', '.bin', process.platform === 'win32' ? 'remotion.cmd' : 'remotion');
    // A channel folder from the store (vp pull) has the scene code but no install: render with the platform's Remotion.
    const platformRuntime = !existsSync(bin) && existsSync(join(proj, 'node_modules', RUNTIME_MARK));
    if (!existsSync(bin) && !platformRuntime) die(`Remotion is not installed in ${proj}: vp scenes setup`);
    if (!browserReady(proj)) console.log("Remotion's browser is not downloaded yet: this first render downloads it (about 460 MB). vp scenes setup does it ahead.");
    const entry = ['src/index.ts', 'src/index.tsx', 'src/index.js'].find((e) => existsSync(join(proj, e))) ?? die(`no src/index.ts in ${proj}`);
    const kitEntry = todo.some((x) => x.library) ? libraryEntry(proj) ?? die(`a shot uses the style library, but the video kit is not installed in ${proj}: vp scenes setup --kit`) : entry;
    // A shot's own photos ("media/<file>" in images or hero) come from the channel's media folder.
    const linked = linkSceneMedia(proj, PUBLIC(), (ch as unknown as {media?: {dir?: string}}).media?.dir ?? 'media');
    if (linked === 'linked' || linked === 'copied') console.log(`channel media ${linked} into ${relative(process.cwd(), join(proj, 'public'))}`);
    const times = new Map((readJson(f.times) as [string, number, number][]).map(([id, a, b]) => [id, [a, b] as const]));
    const words: [string, number][] = [];
    if (existsSync(f.alignment)) {
      const al = readJson(f.alignment) as Alignment;
      let cur = '', t0 = 0;
      al.characters.forEach((c, i) => {
        if (/\s/.test(c)) { if (cur) words.push([cur, t0]); cur = ''; return; }
        if (!cur) t0 = al.character_start_times_seconds[i];
        cur += c;
      });
      if (cur) words.push([cur, t0]);
    }
    for (const sh of todo) {
      const span = times.get(sh.id) ?? die(`shot ${sh.id} has no timing: vp explainer times ${slug}`);
      const duration = Math.round((span[1] - span[0]) * 1000) / 1000;
      const props = {shot: sh.id, duration, words: words.filter(([, t]) => t >= span[0] && t < span[1]).map(([w, t]) => [w, Math.round((t - span[0]) * 1000) / 1000]),
        // A library scene plays at the pace that fills its line (its own length over the shot's) unless the shot sets one.
        ...(sh.library ? {scene: sh.library.scene, props: {...(paceFor(sh.library.scene, duration) ? {pace: paceFor(sh.library.scene, duration)} : {}), ...(sh.library.props ?? {})}} : {})};
      // A library scene renders through the kit's one composition (vp scenes setup --kit); its frames go to scenes/<scene>.
      const comp = sh.library ? 'StyleScene' : sh.scene!, from = sh.library ? kitEntry : entry;
      // Remotion refuses a sequence folder whose name looks like it has an extension (x.rendering): a plain suffix.
      const out = resolve(f.dir, 'scenes', sh.scene!), tmp = `${out}-rendering`;
      // --since <time> (the studio resuming a render a restart stopped): a scene whose frames were finished after that
      // time is kept; the one it was half way through starts over (its -rendering folder is dropped).
      if (since && existsSync(out) && statSync(out).mtimeMs >= since && readdirSync(out).some((x) => x.endsWith('.png'))) { console.log(`== ${sh.scene}: already rendered by this run, kept`); continue; }
      rmSync(tmp, {recursive: true, force: true});
      console.log(`== ${sh.scene}${sh.library ? ` = ${sh.library.scene}` : ''} (shot ${sh.id}, ${duration.toFixed(1)} s)`);
      const r = platformRuntime
        ? await import('./scene-runtime').then(({renderSceneSequence}) => renderSceneSequence({proj, entry: from, comp, outDir: tmp, props})).then(() => ({status: 0}), (e) => { console.error(String(e?.message ?? e)); return {status: 1}; })
        : spawnSync(bin, ['render', from, comp, tmp, '--sequence', '--image-format=png', '--gl=angle', '--concurrency=4', `--props=${JSON.stringify(props)}`], {cwd: proj, stdio: 'inherit'});
      if (r.status !== 0) { rmSync(tmp, {recursive: true, force: true}); die(`Remotion could not render ${sh.scene} (exit ${r.status})`); }
      // Swap in only when the whole render worked: a stopped render keeps the old frames.
      rmSync(out, {recursive: true, force: true});
      renameSync(tmp, out);
      noteMade(f.scenesMade, sh.scene!, sceneKey(sh, idOf(f.style)));
      console.log(`  ${readdirSync(out).filter((x) => x.endsWith('.png')).length} frames -> ${relative(process.cwd(), out)}`);
    }
    console.log(`ok ${todo.length} scene${todo.length > 1 ? 's' : ''} rendered`);
    break;
  }
  case 'audit': {
    // One round of the blind audit: sampled frames and sheets of the final video, then fresh auditors (no other context).
    markSelf();
    if (!existsSync(f.video)) die(`no final video yet (${f.video}): build it first`);
    const s = shotList();
    const round = Number(arg('round') ?? 1);
    if (!Number.isInteger(round) || round < 1 || round > 20) die('--round 1-20');
    const dir = resolve(f.dir, 'audit', `round-${round}`), frames = join(dir, 'frames');
    const panel = Math.min(5, Math.max(1, Number((ch as {standard?: {audit?: {panel?: number}}}).standard?.audit?.panel ?? 3)));
    const seconds = Number(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f.video], {encoding: 'utf8'}).stdout) || 0;
    if (!seconds) die(`could not read the length of ${f.video}`);
    const every = sampleEvery(seconds);
    // Keep the video this round saw (a copy-on-write clone where the disk can), so the loops can be watched side by side.
    mkdirSync(dirname(f.auditVideo(round)), {recursive: true});
    copyFileSync(f.video, f.auditVideo(round), fsConstants.COPYFILE_FICLONE);
    mkdirSync(frames, {recursive: true});
    for (const x of readdirSync(frames)) if (x.endsWith('.png')) rmSync(join(frames, x));
    const ff = (a: string[]) => { const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...a], {stdio: 'inherit'}); if (r.status !== 0) die('ffmpeg failed'); };
    ff(['-i', f.video, '-vf', `fps=1/${every},scale=1280:720`, join(frames, 't%03d.png')]);
    const count = readdirSync(frames).filter((x) => x.endsWith('.png')).length;
    const sheets: string[] = [];
    for (let i = 0; i * 36 < count; i++) {
      const sh = join(dir, `sheet-${i + 1}.png`);
      ff(['-start_number', String(i * 36 + 1), '-i', join(frames, 't%03d.png'), '-frames:v', '1', '-vf', 'scale=320:180,tile=6x6', sh]);
      sheets.push(sh);
    }
    console.log(`${count} frames (one every ${every} s), ${sheets.length} sheets -> ${dir}`);
    const narration = s.shots.map((x) => x.line.trim()).join(' ');
    // The auditors run on Setup's critic agent. On Claude: the model Setup names, with ffmpeg for extra frames.
    const critic = (ch as {explainer?: {critic?: string}}).explainer?.critic, {agent: on, model: criticModel} = parseModelRef(critic);
    const bin = agentBin('claude', resolve('..'));
    const targets = loadFormats(platformRoot()).find((x) => x.id === idOf(f.format))?.spec.audit ?? {};
    const t0 = Date.now();
    const runs = await Promise.all(Array.from({length: panel}, (_, i) => {
      const id = String.fromCharCode(97 + i), scratch = join(dir, `extra-${id}`);
      const brief = auditorBrief({seconds, every, frames, count, sheets, video: on === 'claude' ? f.video : resolve(f.auditVideo(round)), scratch, narration, round, noShell: on !== 'claude', also: Object.keys(targets), earlier: round > 1 ? 'yes' : undefined});
      writeFileSync(join(dir, `brief-${id}.md`), brief);
      console.log(`  auditor ${id}: looking…`);
      if (on !== 'claude') return agentOnce({bin, model: critic, binFor: (x: AgentId) => agentBin(x, resolve('..')), step: `auditor ${id}`, slug, root: process.cwd()}, brief, dir, [dir, resolve(dirname(f.auditVideo(round)))], 20 * 60_000)
        .then((text) => ({id, ok: true, text}), (e: Error) => ({id, ok: false, text: e.message}));
      return new Promise<{id: string; ok: boolean; text: string}>((ok) => {
        const p = spawn(bin, ['-p', brief, '--output-format', 'text', '--allowedTools', 'Read,Glob,Bash(ffmpeg:*),Bash(ffprobe:*)', '--add-dir', dir, ...(criticModel ? ['--model', criticModel] : [])], {cwd: dir, env: claudeEnv(process.env)});
        let out = '', err = '';
        const kill = setTimeout(() => p.kill('SIGTERM'), 20 * 60_000);
        p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (err += d));
        p.on('close', (code) => { clearTimeout(kill); ok({id, ok: code === 0 && !!out.trim(), text: code === 0 ? out.trim() : `${out}\n${err}`.trim()}); });
        p.on('error', (e) => { clearTimeout(kill); ok({id, ok: false, text: e.message}); });
      });
    }));
    const good = runs.filter((r) => r.ok);
    for (const r of runs) {
      if (r.ok) writeFileSync(join(dir, `report-${r.id}.md`), r.text + '\n');
      console.log(`  auditor ${r.id}: ${r.ok ? 'report written' : `failed: ${r.text.slice(0, 200)}`}`);
    }
    if (good.length < Math.min(2, panel)) die(`only ${good.length} of ${panel} auditors answered: nothing to go on`);
    const scores = panelScores(good.map((r) => r.text));
    const summary = {round, overall: Number.isFinite(scores.overall) ? scores.overall : undefined, scores, reports: good.map((r) => `audit/round-${round}/report-${r.id}.md`), at: new Date().toISOString()};
    writeFileSync(join(dir, 'summary.json'), JSON.stringify(summary, null, 1) + '\n');
    // The loop's record (the studio keeps loops and phase; a CLI run without a loop just adds the round).
    const loopF = f.auditLoop;
    const loop: AuditLoop = existsSync(loopF) ? readJson(loopF) : {loops: 0, round, phase: 'done', rounds: [], at: new Date().toISOString()};
    loop.rounds = [...loop.rounds.filter((r) => r.round !== round), summary].sort((a, b) => a.round - b.round);
    writeFileSync(loopF, JSON.stringify(loop, null, 1) + '\n');
    appendCostEntry(ledger, {at: new Date().toISOString(), provider: `${on}-plan`, kind: 'audit', slug, lang, scene: `audit round ${round}`, seconds: Math.round((Date.now() - t0) / 1000), usd: 0});
    console.log(`ok round ${round}: ${good.length} reports, overall ${summary.overall ?? '?'} (median)${Object.entries(scores).filter(([k]) => k !== 'overall').map(([k, v]) => `, ${k} ${v}`).join('')}`);
    if (belowTarget(scores, targets).length) console.log(`below the format's target: ${belowTarget(scores, targets).join(', ')}`);
    break;
  }
  case 'music': {
    // The library: audio files under music/ with music/library.json saying where each came from and its licence.
    const lib = resolve('music'), libF = join(lib, 'library.json');
    type Track = {file: string; title?: string; source?: string; url?: string; licence?: string; credit?: string; mood?: string};
    const known: Track[] = existsSync(libF) ? (readJson(libF).tracks ?? []) : [];
    const meta = (file: string) => known.find((t) => t.file === file) ?? {file};
    const seconds = (p: string) => { const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', p], {encoding: 'utf8'}); return Math.round(Number(r.stdout) || 0); };
    const use = (file: string) => {
      const t = meta(file);
      writeFileSync(f.music, JSON.stringify({file: `music/${file}`, title: t.title ?? basename(file).replace(/\.[^.]+$/, ''), ...(t.source ? {source: t.source} : {}), ...(t.url ? {url: t.url} : {}),
        ...(t.licence ? {licence: t.licence} : {}), ...(t.credit ? {credit: t.credit} : {}), at: new Date().toISOString()}, null, 1) + '\n');
      console.log(`ok the soundtrack is music/${file}${t.credit ? ` (credit in the description: ${t.credit})` : ''}`);
      // Its beat grid, so the build can put cuts on the beat. Never blocks the pick: no grid = cuts stay on the voice.
      try {
        const b = analyseBeats(join(lib, file), (m) => console.log(m));
        const m = readJson(f.music); writeFileSync(f.music, JSON.stringify({...m, beats: b.grid ?? null}, null, 1) + '\n');
        console.log(b.grid ? `ok beat grid: ${b.grid.bpm} BPM, bars of ${b.grid.barBeats}, fit ${b.grid.fitMs} ms: cuts will land on the beat` : 'no steady beat in this track: cuts stay on the voice');
      } catch (e) { console.log(`(beat grid skipped: ${(e as Error).message}; cuts stay on the voice. Retry: vp explainer music ${slug} --use ${file})`); }
    };
    if (arg('make') !== undefined) {
      const brief = arg('make')!.trim();
      if (!brief) die('--make "<what the music should feel like>"');
      const secs = Math.min(600, Math.max(30, Number(arg('seconds') ?? 180)));
      if (!flag('confirm')) die(`a ${secs}-second track from ElevenLabs Music is paid: add --confirm (the studio does this on your click)`);
      withinCaps(musicCredits(secs), slug);
      const key = process.env.ELEVENLABS_API_KEY || die('no ELEVENLABS_API_KEY: add it in the studio (Setup, Keys) or the channel .env');
      const r = await fetch(`${process.env.ELEVENLABS_API_BASE ?? 'https://api.elevenlabs.io'}/v1/music?output_format=mp3_44100_128`, {method: 'POST', headers: {'xi-api-key': key, 'content-type': 'application/json'},
        body: JSON.stringify({prompt: `${brief}. Instrumental background score for a narrated documentary explainer: steady, no vocals, no sudden drops, loops cleanly.`, music_length_ms: secs * 1000, force_instrumental: true})});
      if (r.status === 402) die('ElevenLabs says payment required: music needs a paid plan');
      if (!r.ok) die(`ElevenLabs ${r.status}: ${(await r.text()).slice(0, 300)}`);
      appendCostEntry(ledger, {at: new Date().toISOString(), provider: 'elevenlabs', kind: 'music', slug, lang, seconds: secs, credits: musicCredits(secs), model: 'music_v1'});
      const file = `made/${slug}-${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}.mp3`;
      mkdirSync(join(lib, 'made'), {recursive: true});
      writeFileSync(join(lib, file), Buffer.from(await r.arrayBuffer()));
      const track: Track = {file, title: `Made for ${slug}: ${brief.slice(0, 60)}`, source: 'ElevenLabs Music', licence: 'ElevenLabs paid plan (generated for this channel)', mood: brief.slice(0, 200)};
      writeFileSync(libF, JSON.stringify({tracks: [...known, track]}, null, 1) + '\n');
      use(file);
      break;
    }
    if (arg('use')) {
      const file = arg('use')!.replace(/^music\//, '');
      if (file.includes('..') || !existsSync(join(lib, file))) die(`no music/${file}`);
      use(file);
      break;
    }
    if (flag('none')) {
      writeFileSync(f.music, JSON.stringify({file: null, title: 'No music', at: new Date().toISOString()}, null, 1) + '\n');
      console.log('ok no soundtrack: the build adds no music, not even the channel\'s bed');
      break;
    }
    if (!existsSync(lib)) die('no music/ folder in the channel yet: download tracks into music/ and note each one in music/library.json ({"tracks": [{"file", "title", "source", "url", "licence", "credit"}]})');
    const files = readdirSync(lib, {recursive: true, encoding: 'utf8'}).filter((x) => /\.(mp3|wav|m4a|aac|ogg|flac)$/i.test(x)).sort();
    if (!files.length) die('music/ has no audio files yet');
    const rows = files.map((x) => ({...meta(x), seconds: seconds(join(lib, x))}));
    if (flag('json')) console.log(JSON.stringify(rows, null, 1));
    else for (const t of rows) console.log(`${t.file}  ${Math.floor(t.seconds / 60)}:${String(t.seconds % 60).padStart(2, '0')}  ${t.licence ?? '(licence not noted: ask the owner where it came from)'}${t.credit ? `  credit: ${t.credit}` : ''}${t.mood ? `  · ${t.mood}` : ''}`);
    break;
  }
  default: die(`vp explainer: unknown "${sub}" (vp explainer --help)`);
}

/**
 * Cuts on the beat: when the video's own soundtrack has a beat grid (music.json, made at the pick) and the shot list
 * does not say `beatSnap: false`, each cut moves to the nearest beat within 150 ms (never past a neighbour; the voice is
 * untouched). Writes voice/beat-cuts.json {shotId: start} for the engine and returns its path; else undefined.
 */
function beatCuts(s: {beatSnap?: boolean; shots: {id: string | number}[]}): string | undefined {
  const out = join(f.dir, 'voice', 'beat-cuts.json');
  rmSync(out, {force: true});
  if (s.beatSnap === false || !existsSync(f.music)) return undefined;
  const grid = readJson(f.music).beats as BeatGrid | null | undefined;
  if (!grid?.period || !existsSync(f.times)) return undefined;
  const times = new Map((readJson(f.times) as [string, number, number][]).map((r) => [String(r[0]), r[1]]));
  const ids = s.shots.slice(1).map((x) => String(x.id)).filter((id) => times.has(id));
  const before = ids.map((id) => times.get(id)!);
  const after = snapCuts(before, grid);
  writeFileSync(out, JSON.stringify(Object.fromEntries(ids.map((id, i) => [id, after[i]])), null, 1) + '\n');
  const moved = after.filter((t, i) => t !== before[i]).length;
  console.log(`cuts on the beat: ${Math.round(onBeatShare(after, grid) * 100)}% (${moved} of ${ids.length} moved, at most 150 ms; was ${Math.round(onBeatShare(before, grid) * 100)}%)`);
  return out;
}
function needVoice() { if (!existsSync(f.times)) die(`no voice timing yet (${f.times}): pick the voice first (vp explainer voice)`); const h = hostVoiceProblem(f); if (h) die(h); }
/**
 * The voice model and spoken language. Per video: video.json {"voice": {"model": "eleven_v4", "lang": "te"}} (a
 * Telugu video in an English channel); else --model / --voice-lang; else Multilingual v2, which detects the language
 * itself but does not support every language (Telugu among them). language_code goes only to models that take it.
 */
function voiceModel(): {model: string; lang?: string} {
  const v = (() => { try { return (readJson(join(f.dir, 'video.json')) as {voice?: {model?: string; lang?: string}}).voice ?? {}; } catch { return {}; } })();
  return {model: arg('model') ?? v.model ?? 'eleven_multilingual_v2', lang: arg('voice-lang') ?? v.lang};
}
function cost(kind: 'voice' | 'audition', chars: number, voice: string) {
  appendCostEntry(ledger, {at: new Date().toISOString(), provider: 'elevenlabs', kind, slug: kind === 'voice' ? slug : 'audition', lang, voice, chars, credits: voiceCredits(chars, voiceModel().model), model: voiceModel().model});
}
async function tts(text: string, voice: string, kind: 'voice' | 'audition'): Promise<{audio_base64: string; alignment: Alignment}> {
  const key = process.env.ELEVENLABS_API_KEY || die('no ELEVENLABS_API_KEY: add it in the studio (Setup, Keys) or the channel .env');
  const {model, lang: vlang} = voiceModel();
  const body = model.startsWith('eleven_multilingual_v2') || !vlang ? {text, model_id: model} : {text, model_id: model, language_code: vlang};
  const r = await fetch(`${process.env.ELEVENLABS_API_BASE ?? 'https://api.elevenlabs.io'}/v1/text-to-speech/${encodeURIComponent(voice)}/with-timestamps?output_format=mp3_44100_128`, {
    method: 'POST', headers: {'xi-api-key': key, 'content-type': 'application/json'}, body: JSON.stringify(body)});
  if (r.status === 402) die('ElevenLabs says payment required: library voices need a paid plan (premade voices work on the free plan)');
  if (!r.ok) die(`ElevenLabs ${r.status}: ${(await r.text()).slice(0, 300)}`);
  cost(kind, text.length, voice); // charged now: recorded before anything after it can fail
  return r.json() as never;
}
/**
 * One image on the owner's plan: Codex's built-in image tool (ChatGPT plan, default) or Antigravity's Nano Banana
 * (Google plan) when channel.yaml explainer.images is agy. The prompt goes in on stdin (codex) or -p (agy).
 */
function paint(rel: string, subject: string, refs: string[]) {
  if (!painting) { painting = true; markSelf(); }
  // Absolute: the agent runs in the image's folder, so a relative "videos/<slug>/images/x.png" landed one folder tree too deep.
  const out = resolve(f.dir, rel);
  mkdirSync(dirname(out), {recursive: true});
  const refPaths = refs.map((r) => resolve(f.dir, r)).filter((r) => { if (!existsSync(r)) console.log(`  (reference ${r} missing, skipped)`); return existsSync(r); });
  const gemini = (ch as {explainer?: {images?: string}}).explainer?.images === 'agy';
  const refNote = refPaths.length ? (gemini ? `Use these files as references: ${refPaths.join(', ')}. The first sets the visual STYLE to match exactly; a second sets the exact SHAPE of the main object. ` : 'Attached images are references: the first sets the visual STYLE to match exactly; a second sets the exact SHAPE of the main object. ') : '';
  const prompt = `Use your built-in image generation tool to generate ONE image. ${refNote}${subject} Absolutely no text, letters, numbers, logos or labels. Wide 16:9 landscape. Save the result as ${out} and report the path.`;
  const bin = agentBin(gemini ? 'agy' : 'codex');
  const before = existsSync(out) ? statSync(out).mtimeMs : 0;
  const t0 = Date.now();
  const r = gemini
    ? spawnSync(bin, ['-p', prompt, '--mode', 'accept-edits', '--add-dir', dirname(out), ...refPaths.flatMap((p) => ['--add-dir', dirname(p)])], {cwd: dirname(out), encoding: 'utf8', timeout: 8 * 60_000, maxBuffer: 1 << 26})
    : spawnSync(bin, ['exec', '--skip-git-repo-check', '--sandbox', 'workspace-write', '-c', 'approval_policy="never"', '--add-dir', dirname(out), ...refPaths.flatMap((p) => ['-i', p]), '-'],
      {input: prompt, cwd: dirname(out), encoding: 'utf8', timeout: 8 * 60_000, maxBuffer: 1 << 26});
  const who = gemini ? 'Antigravity and sign in with Google' : 'Codex and sign in with ChatGPT';
  if (r.error) throw new Error(`could not run ${bin}: ${r.error.message} (install ${who})`);
  // An agent that still saved under its own folder: move the new file into place.
  if (!existsSync(out) || statSync(out).mtimeMs <= before) {
    const stray = findNewer(dirname(out), basename(out), t0);
    if (stray) { renameSync(stray, out); console.log(`  (moved ${relative(dirname(out), stray)} into place)`); }
  }
  // agy exits 0 even when the image quota is spent: the file is the only proof.
  if (!existsSync(out) || statSync(out).mtimeMs <= before) {
    const tail = (r.stderr || r.stdout || '').trim().split('\n').slice(-2).join(' ');
    throw new Error(`no image came back (${gemini ? 'agy' : 'codex'} exit ${r.status})${/RESOURCE_EXHAUSTED|429/.test(tail) ? ': the Google image quota is used up for now (it resets in a few hours); switch Images to ChatGPT in Setup' : `: ${tail}`}`);
  }
  appendCostEntry(ledger, {at: new Date().toISOString(), provider: gemini ? 'google-plan' : 'chatgpt-plan', kind: 'image', slug, scene: rel, usd: 0, seconds: Math.round((Date.now() - t0) / 1000), note: gemini ? 'Google plan via Antigravity' : 'ChatGPT plan via Codex'});
  console.log(`✓ ${rel} (${Math.round((Date.now() - t0) / 1000)} s)`);
}
/** A file named `name` somewhere under `dir`, written after `since` (the newest one). */
function findNewer(dir: string, name: string, since: number): string | null {
  let best: {p: string; t: number} | null = null;
  const walk = (d: string, depth: number) => {
    if (depth > 6) return;
    for (const e of readdirSync(d, {withFileTypes: true})) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p, depth + 1);
      else if (e.name === name && dirname(p) !== dir) { const t = statSync(p).mtimeMs; if (t >= since && (!best || t > best.t)) best = {p, t}; }
    }
  };
  try { walk(dir, 0); } catch { /* unreadable: nothing found */ }
  return best ? (best as {p: string}).p : null;
}
/** Python with Pillow: VP_PYTHON, else the private venv `vp explainer setup` makes. */
function enginePython(): string {
  if (process.env.VP_PYTHON) return process.env.VP_PYTHON;
  const v = venvPython(VENV);
  return existsSync(v) ? v : die('the render engine needs Python with Pillow: run vp explainer setup once');
}
/** Pillow loads FriBiDi (Telugu and Hindi letter shapes) by name; Homebrew's folder is not on macOS's own search path. */
function pyEnv() {
  return process.platform === 'darwin' ? {...process.env, DYLD_FALLBACK_LIBRARY_PATH: [process.env.DYLD_FALLBACK_LIBRARY_PATH, '/opt/homebrew/lib', '/usr/local/lib', '/usr/lib'].filter(Boolean).join(':')} : process.env;
}
function py(a: string[]) {
  const r = spawnSync(enginePython(), [ENGINE, ...a], {stdio: 'inherit', env: pyEnv()});
  if (r.status !== 0) die(`render engine stopped (exit ${r.status})`);
}
/** A private venv with Pillow (the render engine's only dependency besides ffmpeg). */
function setup() {
  const v = venvPython(VENV);
  if (!existsSync(v)) {
    const sys = pythonCmd() ?? die('Python 3 not found: install it (python.org or Homebrew), then run this again');
    mkdirSync(dirname(VENV), {recursive: true});
    if (spawnSync(sys, ['-m', 'venv', VENV], {stdio: 'inherit'}).status !== 0) die('could not make the venv');
  }
  if (spawnSync(v, ['-m', 'pip', 'install', '-q', 'pillow>=10'], {stdio: 'inherit'}).status !== 0) die('could not install Pillow');
  const shapes = spawnSync(v, ['-c', 'from PIL import features; print(features.check("raqm"))'], {encoding: 'utf8', env: pyEnv()}).stdout?.includes('True');
  if (!shapes) console.log('note: Telugu and Hindi labels need FriBiDi (Mac: brew install fribidi); other languages are fine without it');
  const ff = spawnSync('ffmpeg', ['-version'], {encoding: 'utf8'});
  console.log(`ok: ${v} with Pillow${ff.status === 0 ? '; ffmpeg found' : '; ffmpeg NOT found: install it (brew install ffmpeg)'}`);
}
