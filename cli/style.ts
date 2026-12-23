/**
 * Example videos → the channel's style guides (run inside a channel folder).
 *   vp style add <youtube-url | file.mp4> [--id name] [--lang en] [--remove-source]   study one video: style/<id>/style.md
 *   vp style youtube                                               the owner's own channel → style/youtube-channel.md
 *   vp style measure <file.mp4> [--id name]                       the deep measures alone, on a local file: style/<id>/
 *   vp style list
 *
 * `add` downloads the video (yt-dlp, 720p at most), makes contact sheets (ffmpeg), takes the transcript from its
 * captions or Whisper on this computer, measures its pace (vp film --clip) and the deep parts a style needs
 * (cli/style-measure.ts: shot lengths, camera moves with speeds, holds, text sizes in px, palette with roles, sound sync
 * points, silences and loudness, candidate signatures as timed recipes, reference frames for the look review; written
 * to measure.json + measure.md, the same sections as the `vp styles new` scaffold), and asks Claude (read-only, the
 * owner's plan) for a style guide. The downloaded video is deleted afterwards: only the notes, sheets and transcript stay.
 * Studying a video is for the owner's own learning; the guide says what to borrow and what never to copy.
 */
import {spawnSync} from 'node:child_process';
import {copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {basename, dirname, extname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadChannel} from './channel';
import {apiFor} from './youtube-session';
import {claudeStatus} from '../src/studio/setup';
import {parseModelRef, type AgentId} from '../src/agents';
import {agentBin, agentStatus} from '../src/agents/setup';
import {claudeOnce, markdownFrom, styleGuidePrompt} from '../src/studio/onboard';
import {cleanTranscript, dictationStatus, transcribe} from '../src/studio/dictation';
import {measureStudy} from './style-measure';
import {studySections} from '../src/styles/scaffold';

const ROOT = process.cwd();
const STYLE = join(ROOT, 'style');
const [cmd, ...rest] = process.argv.slice(2);
const arg = (k: string) => { const i = rest.indexOf(`--${k}`); return i >= 0 ? rest[i + 1] : undefined; };
const die = (m: string): never => { console.error(`vp style: ${m}`); process.exit(1); };
const sh = (bin: string, args: string[], timeout = 15 * 60_000) => spawnSync(bin, args, {encoding: 'utf8', timeout, maxBuffer: 1 << 26});
const slugOf = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'example';

/** The channel's agent for one-off asks (Settings' quick job, else the chat's), for this channel's workspace. */
const claude = () => {
  let value: string | undefined;
  try { const e = (loadChannel() as {explainer?: {quick?: string; chat?: string}}).explainer; value = e?.quick ?? e?.chat; } catch { /* no channel: Claude */ }
  const ref = parseModelRef(value);
  const st = claudeStatus(dirname(ROOT));
  if (ref.agent === 'claude' && (!st.available || !st.signedIn)) die('Claude Code is not signed in on this computer (see Settings)');
  if (ref.agent !== 'claude') { const a = agentStatus(ref.agent, dirname(ROOT)); if (!a.available || a.signedIn === false) die(`${a.label} is not ready on this computer (${a.login}); pick another model in Settings`); }
  return {bin: st.bin ?? 'claude', promptsFlag: st.promptsFlag, binFor: (id: AgentId) => agentBin(id, dirname(ROOT)), ...(value && value !== 'account' ? {model: value} : {})};
};

/** The CLAUDE.md line that points every video at the style guides (added once). */
const pointInstructions = () => {
  const f = join(ROOT, 'CLAUDE.md');
  const text = existsSync(f) ? readFileSync(f, 'utf8') : '';
  if (text.includes('## Style references')) return;
  writeFileSync(f, `${text.trimEnd()}\n\n## Style references\n\nBefore the story and look steps, read the style guides in style/*/style.md (studies of example videos the owner chose, and style/youtube-channel.md for the channel itself). Borrow their approach, never their words, characters or branding.\n`);
};

async function add(src: string) {
  const isUrl = /^https?:\/\//.test(src);
  if (!isUrl && !existsSync(src)) die(`no such file or link: ${src}`);
  mkdirSync(STYLE, {recursive: true});
  let info: {title?: string; channel?: string; uploader?: string; duration?: number; id?: string; webpage_url?: string} = {};
  if (isUrl) {
    const v = sh('yt-dlp', ['--version']);
    if (v.status !== 0) die(`yt-dlp is not installed: ${process.platform === 'darwin' ? 'brew install yt-dlp' : process.platform === 'win32' ? 'winget install yt-dlp' : 'pip install yt-dlp'}`);
    const j = sh('yt-dlp', ['-J', '--no-playlist', src], 120_000);
    if (j.status !== 0) die(`could not read that link: ${(j.stderr || '').trim().split('\n').at(-1)}`);
    info = JSON.parse(j.stdout);
  } else info = {title: basename(src, extname(src))};
  const id = arg('id') ?? slugOf(info.title ?? info.id ?? 'example');
  const dir = join(STYLE, id);
  mkdirSync(dir, {recursive: true});
  console.log(`studying "${info.title}"${info.channel ?? info.uploader ? ` by ${info.channel ?? info.uploader}` : ''} → style/${id}/`);

  // 1. The video (deleted at the end), with captions when the site has them.
  let video = join(dir, 'video.mp4');
  if (isUrl) {
    console.log('downloading (720p at most)…');
    const d = sh('yt-dlp', ['--no-playlist', '-f', 'bv*[height<=720]+ba/b[height<=720]/b', '--merge-output-format', 'mp4', '-o', join(dir, 'video.%(ext)s'), src]);
    if (d.status !== 0) die(`download failed: ${(d.stderr || '').trim().split('\n').at(-1)}`);
    // Captions are a bonus (Whisper is the fallback): one language, and a refusal (rate limit) does not stop the study.
    const l = arg('lang') ?? 'en';
    const subs = sh('yt-dlp', ['--no-playlist', '--skip-download', '--write-subs', '--write-auto-subs', '--sub-langs', `${l},${l}-orig`, '--convert-subs', 'srt', '-o', join(dir, 'video.%(ext)s'), src], 120_000);
    if (subs.status !== 0) console.log('  (no captions from the site: Whisper will listen instead)');
    for (const f of readdirSync(dir)) if (f.endsWith('.vtt')) rmSync(join(dir, f));
    video = readdirSync(dir).map((f) => join(dir, f)).find((f) => /^video\.(mp4|mkv|webm)$/.test(basename(f))) ?? die('download made no video file');
  } else copyFileSync(resolve(src), video);
  const dur = Number(sh('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', video]).stdout.trim()) || info.duration || 0;

  // 2. Contact sheets: up to 72 frames, 12 to a sheet (4 × 3).
  const every = Math.max(2, Math.ceil(dur / 72));
  for (const f of readdirSync(dir)) if (/^sheet-\d+\.jpg$/.test(f)) rmSync(join(dir, f));
  const s = sh('ffmpeg', ['-v', 'error', '-y', '-i', video, '-vf', `fps=1/${every},scale=480:-2,tile=4x3:padding=6:margin=6`, '-q:v', '4', join(dir, 'sheet-%02d.jpg')]);
  if (s.status !== 0) die(`could not make contact sheets: ${(s.stderr || '').trim().split('\n').at(-1)}`);
  const sheets = readdirSync(dir).filter((f) => /^sheet-\d+\.jpg$/.test(f)).sort();
  console.log(`${sheets.length} contact sheets (a frame every ${every} s)`);

  // 3. What is said: the site's captions, else Whisper on this computer.
  const srt = readdirSync(dir).find((f) => f.endsWith('.srt'));
  let transcript = '';
  if (srt) {
    transcript = cleanTranscript(readFileSync(join(dir, srt), 'utf8').split('\n').filter((l) => l && !/^\d+$/.test(l) && !/-->/.test(l)).filter((l, i, a) => l !== a[i - 1]).join(' '));
    rmSync(join(dir, srt));
  } else if (dictationStatus().ready) {
    console.log('transcribing with Whisper…');
    const wav = join(dir, 'audio.wav');
    if (sh('ffmpeg', ['-v', 'error', '-y', '-i', video, '-ar', '16000', '-ac', '1', wav]).status === 0) {
      try { transcript = await transcribe(readFileSync(wav), arg('lang'), false, 30 * 60_000); } catch (e) { console.log(`  (no transcript: ${(e as Error).message})`); }
      rmSync(wav, {force: true});
    }
  } else console.log('  (no captions and Whisper is not set up: the guide goes by the pictures)');
  if (transcript) writeFileSync(join(dir, 'transcript.txt'), transcript + '\n');

  // 4. Pace, measured the same way as our own videos.
  const vp = join(dirname(fileURLToPath(import.meta.url)), 'vp.mjs');
  const m = sh(process.execPath, [vp, 'film', '--clip', video, '--json'], 10 * 60_000);
  let measures: string | undefined;
  let pace: Record<string, number> | undefined;
  try { const j = JSON.parse(m.stdout); pace = Object.fromEntries(Object.entries(j.measures ?? j).filter(([, v]) => typeof v === 'number').map(([k, v]) => [k, Math.round((v as number) * 100) / 100])); measures = Object.entries(pace).map(([k, v]) => `  ${k}: ${v}`).join('\n'); } catch { /* optional */ }
  // pace: the measured numbers, kept so `vp styles new --from-study` can copy them into a platform style's notes.
  writeFileSync(join(dir, 'source.json'), JSON.stringify({title: info.title, channel: info.channel ?? info.uploader, url: info.webpage_url ?? (isUrl ? src : undefined), seconds: Math.round(dur), frameEvery: every, ...(pace && Object.keys(pace).length ? {pace} : {}), studiedAt: new Date().toISOString()}, null, 1) + '\n');

  // 5. The deep measures (shots, camera, palette, text, sound, candidate signatures, reference frames) while the
  // video is still here; a failure leaves the study without them, never stops it.
  let deep: string | undefined;
  try {
    const sec = studySections(measureStudy(video, dir));
    deep = Object.entries(sec).flatMap(([k, ls]) => ls.map((l) => `  ${k}: ${l}`)).join('\n');
  } catch (e) { console.log(`  (no deep measures: ${(e as Error).message})`); }

  // 6. Claude writes the guide; the video goes.
  console.log('Claude is studying the sheets and the transcript…');
  const answer = await claudeOnce({...claude(), step: 'style guide'}, styleGuidePrompt({dir, title: info.title ?? id, url: isUrl ? src : undefined, channel: info.channel ?? info.uploader, seconds: dur,
    sheets: sheets.map((x) => `${x} (frames every ${every} s)`), transcript: !!transcript, measures, deep}), ROOT, [dir]).catch((e) => die((e as Error).message));
  const link = info.webpage_url ?? (isUrl ? src : '');
  writeFileSync(join(dir, 'style.md'), `# Style guide: ${info.title ?? id}\n\n${link ? `${link}\n\n` : ''}${markdownFrom(answer)}\n`);
  rmSync(video, {force: true});
  // An uploaded file (studio upload) goes too: only the notes stay.
  if (!isUrl && rest.includes('--remove-source')) rmSync(resolve(src), {force: true});
  pointInstructions();
  console.log(`✓ style/${id}/style.md`);
}

/** The owner's own channel (needs Settings › Profile): its description and recent titles. */
async function youtube() {
  const api = apiFor(loadChannel(), 'analytics');
  const c = await api.channelDetails();
  mkdirSync(STYLE, {recursive: true});
  const lines = [`# The YouTube channel: ${c.title}`, '', c.description || '(no description)', '', `Subscribers: ${c.subscribers ?? '?'} · videos: ${c.videoCount ?? '?'}`, '', '## Recent videos', '',
    ...c.recent.filter((v) => !/^(Deleted|Private) video$/.test(v.title)).map((v) => `- ${v.title} (${v.publishedAt.slice(0, 10)})${v.description ? `: ${v.description.replace(/\s+/g, ' ').slice(0, 160)}` : ''}`)];
  writeFileSync(join(STYLE, 'youtube-channel.md'), lines.join('\n') + '\n');
  pointInstructions();
  console.log(`✓ style/youtube-channel.md (${c.recent.length} recent videos)`);
}

/** The deep measures alone, on a local file (no download, no Claude): style/<id>/measure.json + measure.md + frames/. */
function measure(src: string) {
  if (!existsSync(src)) die(`no such file: ${src}`);
  const dir = join(STYLE, arg('id') ?? slugOf(basename(src, extname(src))));
  mkdirSync(dir, {recursive: true});
  try { measureStudy(resolve(src), dir); } catch (e) { die((e as Error).message); }
  console.log(`✓ ${dir}/measure.json + measure.md (+ frames/). Next: vp styles new <id> --from-study ${dir} in the platform repo`);
}

if (cmd === 'measure') { const src = rest.find((x, i) => !x.startsWith('--') && rest[i - 1] !== '--id'); measure(src ?? die('usage: vp style measure <file.mp4> [--id name]')); }
else if (cmd === 'add') { const src = rest.find((x, i) => !x.startsWith('--') && !(['--id', '--lang'].includes(rest[i - 1] ?? ''))); await add(src ?? die('usage: vp style add <youtube-url | file.mp4> [--id name]')); }
else if (cmd === 'youtube') await youtube().catch((e) => die((e as Error).message));
else if (cmd === 'list' || !cmd) {
  const ids = existsSync(STYLE) ? readdirSync(STYLE).filter((d) => existsSync(join(STYLE, d, 'style.md'))) : [];
  console.log(ids.length ? ids.map((d) => `style/${d}/style.md`).join('\n') : 'no style guides yet: vp style add <youtube-url>');
} else die('usage: vp style add <youtube-url | file> | measure <file> | youtube | list');
