/**
 * vp studio test: does the whole studio still work? Starts a second studio on a copy of this channel, makes one short
 * video per agent through the chat with a stand-in owner (src/studio/selftest.ts) up to the publish card and one Short, and says pass or fail for each.
 *   vp studio test [--engines claude,codex,agy] [--channel <dir>] [--topic "..."] [--minutes 60] [--keep] [--no-harness]
 * Uses your plans (Claude, ChatGPT, Google), never a paid key: the copy has no .env, no voice keys and no YouTube
 * sign-in. The channel, its videos and the running studio are not touched. Results: ~/StudioTests/<time>/.
 */
import {spawn, spawnSync, type ChildProcess} from 'node:child_process';
import {constants, copyFileSync, cpSync, createWriteStream, existsSync, lstatSync, mkdirSync, readFileSync, readlinkSync, realpathSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {createServer} from 'node:net';
import {homedir} from 'node:os';
import {parseEnv} from 'node:util';
import {basename, dirname, isAbsolute, join, relative, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {isMain, isInside} from '../src/host/os';
import {parseModelRef} from '../src/agents/types';
import {explainerFiles} from '../src/explainer/files';
import {loadChannelAt} from '../src/studio/channels';
import {channelFile, KEY_CATALOGUE, readModels, writeModels} from '../src/studio/profile';
import {isChannel, workspaceYaml} from '../src/studio/workspace';
import {judge, play, report, testBrief, testLeads, TEST_NOTES, TEST_STEPS, TEST_TOPIC, type StudioApi, type Verdict} from '../src/studio/selftest';
import {linkModules} from '../src/store/runtime';
import {isCharge} from '../src/studio/run-trace';
import type {VideoView} from '../src/studio/api-types';
import {parseDocument} from 'yaml';
import {probe} from './qa-measure';
import type {QaFinding} from '../src/qa';

/**
 * Copy a channel for a test: no videos, renders, git history, run data or secrets. Copy-on-write where the disk can
 * (macOS), so the scene project's packages cost no space. A link into the channel points into the copy instead, so
 * nothing in the test can write to the real one.
 */
export const copyChannel = (from: string, to: string) => {
  const src = realpathSync(from), ch = loadChannelAt(src);
  const skip = new Set([ch.paths.videos, ch.paths.out, '.git', '.harness', 'ideas.json'].map((p) => resolve(src, p)));
  const links: [string, string][] = [];
  cpSync(src, to, {recursive: true, verbatimSymlinks: true, mode: constants.COPYFILE_FICLONE, filter: (f) => {
    if (skip.has(f) || /^\.env(\..+)?$/.test(basename(f)) && basename(f) !== '.env.example') return false;
    if (!lstatSync(f).isSymbolicLink()) return true;
    const t = readlinkSync(f);
    if (!isAbsolute(t) || !isInside(src, t)) return true;
    links.push([join(to, relative(src, f)), join(to, relative(src, t))]);
    return false;
  }});
  for (const [at, target] of links) symlinkSync(target, at, process.platform === 'win32' ? 'junction' : undefined);
  // Links to the platform the real channel runs on become links to this one: an install in the copy must not reach it.
  for (const nm of [join(to, 'node_modules'), join(to, 'scenes', 'node_modules')]) if (existsSync(nm)) linkModules(nm);
  mkdirSync(join(to, ch.paths.videos), {recursive: true});
  spawnSync('git', ['init', '-q'], {cwd: to});
};

/** The copy's settings for one agent: it does every job of the video, with the harness on (or off), and no idea scout. */
export const setLead = (root: string, lead: string, harness: boolean) => {
  const f = channelFile(root), d = parseDocument(readFileSync(f, 'utf8'));
  d.setIn(['ideas', 'enabled'], false);
  writeFileSync(f, d.toString({flowCollectionPadding: false}));
  const bad = writeModels(root, {...readModels(root), chat: lead, research: lead, story: lead, quick: lead,
    harness: harness ? {lead: true, steps: [...TEST_STEPS], store: 'local'} : null});
  if (bad.length) throw new Error(bad.join('; '));
};

/** The test studio's environment: no paid keys, no YouTube sign-in, no package token (the live studio runs as a service without one), its own cost ledger, not the running studio's service. */
export const testEnv = (dir: string, channel: string, env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv => {
  const out: NodeJS.ProcessEnv = {...env, VP_CONFIG_DIR: join(dir, 'config'), VOICE_LEDGER: join(dir, 'ledger.jsonl')};
  // vp has already read the channel's .env into this process: those names go too.
  const own = existsSync(join(channel, '.env')) ? Object.keys(parseEnv(readFileSync(join(channel, '.env'), 'utf8'))) : [];
  for (const k of Object.keys(out)) if (own.includes(k) || KEY_CATALOGUE.some((x) => x.name === k) || /_API_KEY$|^VP_STUDIO_|^YOUTUBE_|^GITHUB_PACKAGES_TOKEN$|^NODE_AUTH_TOKEN$/.test(k)) delete out[k];
  return out;
};
/** What a paid provider charged, from one ledger. */
export const charges = (ledger: string) => (existsSync(ledger) ? readFileSync(ledger, 'utf8').split('\n') : []).flatMap((l) => {
  try { const e = JSON.parse(l) as {provider: string; kind: string}; return isCharge(e) ? [`${e.provider} ${e.kind}`] : []; } catch { return []; }
});

const freePort = () => new Promise<number>((ok, no) => { const s = createServer(); s.once('error', no); s.listen(0, '127.0.0.1', () => { const p = (s.address() as {port: number}).port; s.close(() => ok(p)); }); });

const client = (port: number, channel: string) => {
  const call = async (method: string, path: string, body?: unknown) => {
    const r = await fetch(`http://127.0.0.1:${port}/api/channels/${channel}/videos${path}`, {method, headers: {'x-vp-studio': '1', 'content-type': 'application/json'}, ...(body ? {body: JSON.stringify(body)} : {})});
    const j = await r.json() as Record<string, unknown>;
    if (!r.ok) throw new Error(`${method} ${path || '/'}: ${String(j.error ?? r.status)}`);
    return j;
  };
  return {
    create: (o: Record<string, unknown>) => call('POST', '', o) as Promise<{slug: string; warning?: string}>,
    video: (slug: string): StudioApi => ({
      view: () => call('GET', `/${slug}`) as unknown as Promise<VideoView>,
      pick: (message, block, option) => call('POST', `/${slug}/pick`, {message, block, option}),
      say: (text) => call('POST', `/${slug}/chat`, {text}),
      images: () => call('GET', `/${slug}/images`) as never,
      approveImages: () => call('POST', `/${slug}/images/approve`, {}),
      stop: () => call('POST', `/${slug}/chat/stop`, {}),
    }),
  };
};

const main = async () => {
  const args = process.argv.slice(2).filter((a, i) => i > 0 || a !== 'test');
  const opt = (n: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
  const die = (m: string): never => { console.error(`vp studio test: ${m}`); process.exit(2); };
  const from = resolve(opt('channel') ?? '.');
  if (!isChannel(from)) die(`${from} is not a channel: run it in a channel folder, or pass --channel <dir>`);
  const minutes = Number(opt('minutes') ?? 60);
  if (!(minutes > 0)) die('--minutes <per video>');
  const leads = testLeads(opt('engines'));
  for (const l of leads) { try { parseModelRef(l.lead); } catch (e) { die((e as Error).message); } }
  const harness = !args.includes('--no-harness');
  const topic = opt('topic') ?? TEST_TOPIC;
  const vp = [new URL('./vp.mjs', import.meta.url), new URL('../../cli/vp.mjs', import.meta.url)].map((u) => fileURLToPath(u)).find((p) => existsSync(p))!;
  const dir = join(opt('out') ? resolve(opt('out')!) : join(homedir(), 'StudioTests'), new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-'));
  if (isInside(realpathSync(from), dir)) die('--out must be outside the channel');
  const ws = join(dir, 'ws'), root = join(ws, 'channel');
  mkdirSync(ws, {recursive: true});
  console.log(`copying ${from} (without its videos and keys)`);
  copyChannel(from, root);
  writeFileSync(join(ws, 'workspace.yaml'), workspaceYaml({version: 1, name: 'Studio test', platform: dirname(dirname(vp)), channels: ['channel'], extensions: []}));
  const ch = loadChannelAt(root), env = testEnv(dir, from), verdicts: Verdict[] = [];
  let studio: ChildProcess | undefined;
  const ended = () => new Promise<void>((ok) => { if (!studio || studio.exitCode !== null || studio.signalCode) ok(); else { studio.once('exit', () => ok()); setTimeout(ok, 10_000).unref(); } });
  const stop = () => { if (studio?.pid) { try { process.kill(process.platform === 'win32' ? studio.pid : -studio.pid, 'SIGTERM'); } catch { /* ended */ } studio = undefined; } };
  for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => { stop(); process.exit(130); });
  const run = (a: string[]) => spawnSync(process.execPath, [vp, ...a], {cwd: root, env, encoding: 'utf8', maxBuffer: 64 << 20});
  try {
    const port = await freePort();
    const log = createWriteStream(join(dir, 'studio.log'));
    studio = spawn(process.execPath, [vp, 'studio', '--workspace', ws, '--port', String(port)], {env, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe']});
    studio.stdout!.pipe(log, {end: false}); studio.stderr!.pipe(log, {end: false});
    const up = Date.now() + 60_000;
    while (!await fetch(`http://127.0.0.1:${port}/`).then((r) => r.ok, () => false)) {
      if (Date.now() > up || studio.exitCode !== null) throw new Error(`the test studio did not start: ${join(dir, 'studio.log')}`);
      await new Promise((r) => setTimeout(r, 300));
    }
    console.log(`test studio: http://localhost:${port} (watch it there)`);
    const api = client(port, 'channel');
    for (const {name, lead} of leads) {
      console.log(`\n${name}`);
      const t0 = Date.now(), slug = `test-${name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`;
      // Voice commands write to VOICE_LEDGER, the explainer's steps to the copied channel's own ledger.
      const ledgers = [env.VOICE_LEDGER!, resolve(root, ch.paths.ledger)], before = ledgers.map((l) => charges(l).length);
      try {
        setLead(root, lead, harness);
        const made = await api.create({text: testBrief(topic), title: `Test ${name}`, slug, instructions: TEST_NOTES, lead});
        if (made.warning) throw new Error(made.warning);
        const played = await play(api.video(made.slug), {maxMs: minutes * 60_000, log: console.log});
        const f = explainerFiles(ch.paths.videos, ch.paths.out, made.slug, ch.baseLanguage), video = join(root, f.video);
        const p = existsSync(video) ? probe(video) : undefined;
        const chk = run(['explainer', 'check', made.slug]);
        let qa: string[] = [];
        if (p) try { qa = (JSON.parse(run(['qa', made.slug, '--json']).stdout).findings as QaFinding[]).filter((x) => x.severity === 'error').map((x) => `${x.check}: ${x.msg}`); } catch { qa = ['vp qa gave no report']; }
        let ownScenes = false;
        try { ownScenes = (JSON.parse(readFileSync(join(root, f.shots), 'utf8')).shots as {scene?: string; library?: unknown}[]).some((x) => x.scene && !x.library); } catch { /* no shot list: the check says so */ }
        verdicts.push(judge(name, played, {
          ownScenes,
          ...(p ? {video: {seconds: p.durationS, width: p.video?.width, height: p.video?.height, audio: !!p.audio}} : {}),
          check: chk.status === 0 ? [] : `${chk.stdout}\n${chk.stderr}`.split('\n').map((l) => l.trim()).filter((l) => l && !/^\d+ problem/.test(l)).slice(0, 8),
          qa: [...new Set(qa)].slice(0, 8), charged: [...new Set(ledgers.flatMap((l, i) => charges(l).slice(before[i])))],
        }, {minutes: (Date.now() - t0) / 60_000, steps: harness ? TEST_STEPS : [], tools: harness}));
        if (p) copyFileSync(video, join(dir, `${slug}.mp4`));
        writeFileSync(join(dir, `${slug}.json`), JSON.stringify(played.view, null, 1));
      } catch (e) {
        verdicts.push({name, ok: false, problems: [(e as Error).message], notes: [], minutes: Math.round((Date.now() - t0) / 6000) / 10, picks: [], harness: []});
      }
      console.log(report(verdicts.slice(-1)));
      writeFileSync(join(dir, 'results.json'), JSON.stringify({at: new Date().toISOString(), topic, harness, channel: basename(from), results: verdicts}, null, 1));
    }
  } finally { const gone = ended(); stop(); await gone; }
  // The copy goes unless asked: the videos, the chats, the log and the results stay.
  if (!args.includes('--keep')) rmSync(ws, {recursive: true, force: true, maxRetries: 5, retryDelay: 500});
  console.log(`\n${report(verdicts)}\n\n${dir}${sep}`);
  process.exit(verdicts.length && verdicts.every((v) => v.ok) ? 0 : 1);
};
if (process.argv[2] === 'test' || isMain(import.meta.url)) await main().catch((e) => { console.error(`vp studio test: ${(e as Error).message}`); process.exit(1); });
