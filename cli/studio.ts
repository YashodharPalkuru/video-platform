/**
 * The studio app: walk a video from topic to publish pack, review every step and scene, leave comments the skills
 * pick up on their next run. Local only by default (binds 127.0.0.1). The channel repo files are the contract; this
 * server only reads them and writes videos/<slug>/approvals.json and comments.json.
 *   vp studio                         from a workspace folder (workspace.yaml) or a channel repo
 *   vp studio --workspace <dir>       explicit workspace
 *   vp studio --port 4320             default 4318 (STUDIO_PORT)
 *   vp studio --remote                phones/tablets over Tailscale (https, your tailnet login): src/host/remote.ts
 *      [--allow-user <login>]...      tailnet logins allowed besides this computer's owner
 *   vp studio --lan [--new-pairing]   phones on the same Wi-Fi, paired once by QR code (plain http: trusted network)
 */
import {execFileSync, spawn, spawnSync} from 'node:child_process';
import {claudeEnv} from '../src/studio/claude';
import {createReadStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync} from 'node:fs';
import {createServer, IncomingMessage, ServerResponse} from 'node:http';
import {basename, dirname, extname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {abs, isChannel, loadWorkspace, Workspace, WORKSPACE_FILE, workspaceYaml} from '../src/studio/workspace';
import {machineChecks} from '../src/studio/setup';
import {agentChecks} from '../src/agents/setup';
import {keyStatus, readProfile, setChannelKey, writeProfile, KEY_CATALOGUE} from '../src/studio/profile';
import {listSkills, RULE_FILE, ruleFiles} from '../src/studio/rules';
import {Installer} from './studio-install';
import {ChannelAnswers, platformPins, renderChannel, suggestedDir, writeChannel} from '../src/scaffold/channel';
import type {ChannelProfile, IssueReport, NewChannel, RunState, VideoState} from '../src/studio/api-types';
import {syncLead} from '../src/studio/lead';
import {readVideoConf, videoLanguages, writeVideoLanguages} from '../src/studio/video-langs';
import {ShotList, swapPick} from '../src/media/shots';
import {approvalBlock, listVideos, loadChannelAt, safePath, videoState, videoSummary, type StepState} from '../src/studio/state';
import {Comment, newCommentId, readApprovals, readComments, syncSignoffs, writeJson} from '../src/studio/review';
import {stepById} from '../src/studio/steps';
import {Runner} from './studio-run';
import {AutopilotDriver} from './studio-autopilot';
import {StudioChat, type ActResult, type ChatScope} from './studio-chat';
import {issueReport, reportRun, type RepoFacts} from '../src/studio/report';
import {release as osRelease} from 'node:os';
import {dependents} from '../src/studio/flow';
import {describeAction, studioContext, studioPrompt, type ChatAction} from '../src/studio/assistant';
import {AUTOPILOT, stageRuns} from '../src/studio/flow';
import {STAGES, type StageId} from '../src/studio/steps';
import {MODULES} from '../src/modules.gen';
import {extensionProblem, type PanelContext, type StudioExtension} from '../src/studio/extension';
import {pathToFileURL} from 'node:url';
import {isInside, shellLine, terminalCommand} from '../src/host/os';
import {checkAccess, lanAddresses, lanToken, lanTokenFile, pairCookie, pairOk, serveCommand, tailscaleInfo, type RemoteMode, type TailscaleInfo} from '../src/host/remote';
import {renderSVG, renderUnicodeCompact} from 'uqr';

const args = process.argv.slice(2);
const flag = (n: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const DIR = resolve(flag('workspace') ?? '.');
const PORT = Number(flag('port') ?? process.env.STUDIO_PORT ?? 4318);
const has = (n: string) => args.includes(`--${n}`);
const many = (n: string) => args.flatMap((a, i) => (a === `--${n}` && args[i + 1] ? [args[i + 1]] : []));
const WANT: 'local' | 'tailscale' | 'lan' = has('lan') ? 'lan' : has('remote') ? 'tailscale' : 'local';
if (has('lan') && has('remote')) { console.error('vp studio: pick one of --remote (Tailscale) and --lan'); process.exit(2); }
// --lan listens on every interface (the phone must reach it); the other modes stay on loopback.
const HOST = WANT === 'lan' ? '0.0.0.0' : '127.0.0.1';
/** Who may use the server besides this computer (src/host/remote.ts). Set once the port is known. */
let MODE: RemoteMode = {kind: 'local'};
let TS: TailscaleInfo | null = null;
let LISTEN_PORT = PORT;

const git = (cwd: string, ...a: string[]) => { try { return execFileSync('git', a, {cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']}).trim(); } catch { return ''; } };
/** This package's root (works from cli/ in the repo and dist/cli/ in the published package). */
const PKG = [fileURLToPath(new URL('..', import.meta.url)), fileURLToPath(new URL('../..', import.meta.url))].find((d) => existsSync(join(d, 'cli', 'vp.mjs')))!;
const UI = [join(PKG, 'studio-ui', 'dist')].find((d) => existsSync(join(d, 'index.html')));

/** The workspace: workspace.yaml, or a lone channel repo (then the platform is this package). */
const loadWs = (): {dir: string; ws: Workspace; lone: boolean} => {
  const w = loadWorkspace(DIR);
  if (w) return {dir: DIR, ws: w, lone: false};
  if (isChannel(DIR)) return {dir: dirname(DIR), ws: {version: 1, channels: [basename(DIR)], extensions: []}, lone: true};
  // An empty folder: the studio opens on Setup + New channel, and writes workspace.yaml with the first channel.
  return {dir: DIR, ws: {version: 1, channels: [], extensions: []}, lone: false};
};
const loaded = loadWs();
const WS_DIR = loaded.dir;
let WS = loaded.ws;
const PLATFORM = WS.platform ? abs(WS_DIR, WS.platform) : PKG;
const DESIGN = WS.design ? abs(WS_DIR, WS.design) : undefined;
const channels = () => WS.channels.map((c) => ({id: basename(abs(WS_DIR, c)), root: abs(WS_DIR, c)})).filter((c) => existsSync(c.root));
const channelById = (id: string) => {
  const c = channels().find((x) => x.id === id);
  if (!c) throw new HttpError(404, `unknown channel ${id}`);
  return {...c, ch: loadChannelAt(c.root)};
};
const REVIEWER = WS.reviewer ?? (git(WS_DIR, 'config', 'user.name') || 'owner');
/** Mirror approved steps into claims.json `signoff`, the gates `vp check --stage voice|upload` asks for. Only when a claims sheet exists. */
const syncClaimsSignoff = (root: string, ch: ReturnType<typeof loadChannelAt>, vdir: string, slug: string) => {
  const f = join(vdir, 'claims.json');
  if (!existsSync(f)) return;
  const sheet = JSON.parse(readFileSync(f, 'utf8'));
  // Autopilot's approvals are not human sign-offs: `vp check --stage voice|upload` still asks the owner.
  const approved = videoState(root, ch, slug).steps.filter((s) => s.status === 'approved' && s.decision && s.decision.by !== AUTOPILOT).map((s) => ({step: s.id, by: s.decision!.by, at: s.decision!.at}));
  const next = syncSignoffs(sheet.signoff, approved, videoLanguages(ch, readVideoConf(vdir), undefined), ch.baseLanguage);
  if (JSON.stringify(next) === JSON.stringify(sheet.signoff ?? {})) return;
  if (Object.keys(next).length) sheet.signoff = next; else delete sheet.signoff;
  writeJson(f, sheet);
};
/** Built-in extensions plus the workspace's own (workspace.yaml extensions). */
/** Panels registered by platform modules (src/<id>/module.ts `studio`). */
const EXTENSIONS: StudioExtension[] = MODULES.flatMap((m) => (m.studio ? [m.studio] : []));
for (const e of WS.extensions ?? []) {
  try {
    const x = (await import(pathToFileURL(abs(WS_DIR, e)).href)).default;
    const bad = extensionProblem(x);
    if (bad) console.warn(`extension ${e} not loaded: ${bad}`); else EXTENSIONS.push(x);
  } catch (err) { console.warn(`extension ${e} not loaded: ${(err as Error).message}`); }
}
const panelsFor = (ctx: PanelContext, scope: 'video' | 'channel') =>
  EXTENSIONS.flatMap((x) => x.panels.filter((p) => p.scope === scope && (!p.when || p.when(ctx))).map((p) => ({ext: x.id, id: p.id, title: p.title, icon: p.icon, order: p.order ?? 100, ...(p.at ? {at: p.at} : {})})))
    .sort((a, b) => a.order - b.order);
const panelView = async (ctx: PanelContext, ext: string, panel: string) => {
  const x = EXTENSIONS.find((e) => e.id === ext);
  if (!x || !x.panels.some((p) => p.id === panel)) throw new HttpError(404, `no panel ${ext}/${panel}`);
  return x.view(panel, ctx);
};
const runner = new Runner({platform: PLATFORM, design: DESIGN, workspace: WS_DIR});
const installer = new Installer();

class HttpError extends Error { constructor(public code: number, msg: string) { super(msg); } }
const send = (res: ServerResponse, code: number, body: unknown, type = 'application/json') => {
  res.writeHead(code, {'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff'});
  res.end(type === 'application/json' ? JSON.stringify(body) : (body as string));
};
const readBody = async (req: IncomingMessage) => {
  let s = '';
  for await (const c of req) { s += c; if (s.length > 1e6) throw new HttpError(413, 'body too large'); }
  return s ? JSON.parse(s) : {};
};

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.mp4': 'video/mp4', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4',
  '.md': 'text/plain; charset=utf-8', '.srt': 'text/plain; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.json': 'application/json', '.log': 'text/plain; charset=utf-8',
};
/** Files with HTTP Range support (video seeking, audio scrubbing). */
const serveFile = (req: IncomingMessage, res: ServerResponse, file: string) => {
  if (!existsSync(file) || !statSync(file).isFile()) return send(res, 404, {error: 'not found'});
  const size = statSync(file).size;
  const type = MIME[extname(file).toLowerCase()] ?? 'application/octet-stream';
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
  if (m && (m[1] || m[2])) {
    const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
    const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (start >= size || start > end) { res.writeHead(416, {'content-range': `bytes */${size}`}); return res.end(); }
    res.writeHead(206, {'content-type': type, 'content-length': end - start + 1, 'content-range': `bytes ${start}-${end}/${size}`, 'accept-ranges': 'bytes', 'cache-control': 'no-cache'});
    return createReadStream(file, {start, end}).pipe(res);
  }
  res.writeHead(200, {'content-type': type, 'content-length': size, 'accept-ranges': 'bytes', 'cache-control': 'no-cache'});
  createReadStream(file).pipe(res);
};

const videoDir = (root: string, ch: ReturnType<typeof channelById>['ch'], slug: string) => {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) throw new HttpError(400, 'bad slug');
  const d = join(root, ch.paths.videos, slug);
  return d;
};

/** Bring a video lead's notes up to date with its finished runs (src/studio/lead.ts syncLead). */
const syncLeadOf = (root: string, ch: ReturnType<typeof loadChannelAt>, slug: string, runs: RunState[]) => {
  const store = runner.leads(root, ch);
  const s = store.get(slug);
  const next = s && syncLead(s, runs);
  if (next) store.save(next);
  return next ?? s;
};
const fullVideo = (channel: string, root: string, ch: ReturnType<typeof loadChannelAt>, slug: string): VideoState => {
  const runs = runner.runsFor(channel, slug, root);
  return {...videoState(root, ch, slug), root, runs, lead: runner.leadOn(ch) ? syncLeadOf(root, ch, slug, runs) : null, panels: panelsFor({root, channel: ch, channelId: channel, slug, platform: PLATFORM}, 'video'), autopilot: autopilot.get(root, ch, slug), chat: chat.view({channel, root, ch, slug})};
};

/**
 * Record a step or scene decision (approvals.json), mirror owner approvals into claims.json sign-offs, and run vp's
 * own credit-gate approval for steps that have one. Autopilot decides through here too, as by "autopilot": its
 * approvals are never sign-offs and never pass a credit gate (those stay the owner's).
 */
const decide = async (o: {channel: string; root: string; ch: ReturnType<typeof loadChannelAt>; slug: string; kind: string; id: string; status: unknown; note?: unknown; by: string}) => {
  const vdir = videoDir(o.root, o.ch, o.slug);
  const file = join(vdir, 'approvals.json');
  const a = readApprovals(file);
  const v = videoState(o.root, o.ch, o.slug);
  const bucket = o.kind === 'scene' ? a.scenes : o.kind === 'step' ? a.steps : null;
  if (!bucket) throw new HttpError(400, 'kind is step or scene');
  const target = o.kind === 'scene' ? v.scenes.find((s) => s.id === o.id) : v.steps.find((s) => s.id === o.id);
  if (!target) throw new HttpError(404, `no ${o.kind} ${o.id}`);
  const block = o.kind === 'step' && o.status === 'approved' ? approvalBlock(target as StepState) : null;
  if (block) throw new HttpError(409, `Can't approve ${o.id}: ${block}`);
  if (o.status === null) delete bucket[o.id];
  else if (o.status === 'approved' || o.status === 'changes') bucket[o.id] = {status: o.status, at: new Date().toISOString(), by: o.by, fingerprint: target.fingerprint, ...(o.note ? {note: String(o.note).slice(0, 2000)} : {})};
  else throw new HttpError(400, 'status is approved, changes or null');
  mkdirSync(vdir, {recursive: true});
  writeJson(file, a);
  if (o.kind === 'step') syncClaimsSignoff(o.root, o.ch, vdir, o.slug);
  const step = o.kind === 'step' ? stepById(o.id) : undefined;
  return step?.vpApprove && o.status === 'approved' && o.by !== AUTOPILOT ? await runner.vpApprove(o.channel, o.root, o.slug, step.vpApprove) : undefined;
};

/** What is going on in a video right now (Home shows a spinner and this label): Autopilot first, else live runs. */
const liveWork = (channel: string, root: string, ch: ReturnType<typeof loadChannelAt>, slug: string) => {
  const p = autopilot.get(root, ch, slug);
  const runs = runner.runsFor(channel, slug, root).filter((r) => r.status === 'running' || r.status === 'queued');
  if (p?.status === 'running') return {label: `Autopilot: ${runs.map((r) => r.label).join(' · ') || p.message}`, autopilot: true};
  return runs.length ? {label: runs.map((r) => r.label).join(' · '), autopilot: false} : null;
};

/** Who drives a video, for Home: Autopilot's status, and its message when it waits for the owner or is done. */
const pilotOf = (root: string, ch: ReturnType<typeof loadChannelAt>, slug: string) => {
  const p = autopilot.get(root, ch, slug);
  return {pilot: p?.status ?? null, ...(p && (p.status === 'blocked' || p.status === 'done') ? {pilotNote: p.message} : {})};
};

const autopilot = new AutopilotDriver({
  video: (root, ch, slug) => videoState(root, ch, slug),
  runs: (channel, root, slug) => runner.runsFor(channel, slug, root),
  start: (o) => runner.start({...o, reviewer: AUTOPILOT, by: 'autopilot'}),
  stop: (id) => runner.stop(id),
  decide: (o) => decide({...o, kind: 'step', by: AUTOPILOT}),
  channels: () => channels().map((c) => ({id: c.id, root: c.root})),
  lead: {on: (ch, step) => runner.leadOn(ch, step), sync: (root, ch, slug, runs) => { syncLeadOf(root, ch, slug, runs); }},
});

/** The chat's actions, done the way the owner's buttons do them. Approvals are Autopilot-style (no sign-off, no credit gate). */
/** A platform-issue report (src/studio/report.ts) with this computer's facts; also saved under <out>/studio/reports/. */
const makeReport = (channel: string, root: string, ch: ReturnType<typeof loadChannelAt>, slug: string, o: {step?: string; run?: string; summary?: string}): IssueReport => {
  const v = fullVideo(channel, root, ch, slug);
  const repo = (name: string, path: string, version?: string): RepoFacts => ({name, path, branch: git(path, 'branch', '--show-current') || undefined, commit: git(path, 'rev-parse', '--short', 'HEAD') || undefined,
    dirty: git(path, 'status', '--porcelain').split('\n').filter(Boolean).length, ...(version ? {version} : {})});
  const run = o.run ? v.runs.find((r) => r.id === o.run) : undefined;
  const which = reportRun({run, runs: v.runs, step: o.step});
  const r = issueReport({video: {...v, channel}, step: o.step, run: which, runs: v.runs, pilot: v.autopilot, lead: v.lead, summary: o.summary,
    repos: [repo('video-platform', PLATFORM, platformPins(PLATFORM).vp_version), ...(DESIGN ? [repo('design-studio', DESIGN)] : []), repo(`channel ${channel}`, root)],
    env: {node: process.version, os: `${process.platform} ${osRelease()} ${process.arch}`, claude: runner.claudeInfo()?.version, studio: `127.0.0.1:${PORT}`},
    files: [which && runner.logPath(which.id), join(root, ch.paths.out, 'queue', 'autopilot', `${slug}.json`)].filter((f): f is string => !!f && existsSync(f))});
  const dir = join(root, ch.paths.out, 'studio', 'reports');
  mkdirSync(dir, {recursive: true});
  const file = join(dir, `${slug}-${new Date().toISOString().replace(/[:.]/g, '-')}.md`);
  writeFileSync(file, r.text);
  return {...r, file};
};

const chatAct = async (c: {channel: string; root: string; ch: ReturnType<typeof loadChannelAt>; slug: string}, a: ChatAction): Promise<ActResult> => {
  const v = videoState(c.root, c.ch, c.slug);
  const step = 'step' in a && a.step ? v.steps.find((s) => s.id === a.step) : undefined;
  if ('step' in a && a.step && !step) throw new Error(`no step ${a.step}`);
  const run = (id: string, instruction?: string, langs?: string[]) => runner.start({channel: c.channel, root: c.root, slug: c.slug, step: id, langs, extra: {instruction}, reviewer: REVIEWER});
  switch (a.do) {
    case 'run': run(a.step, a.instruction, a.langs); return `Started ${step!.name}`;
    case 'redo': {
      const back = [a.step, ...dependents(a.step)].filter((id) => v.steps.find((s) => s.id === id)?.decision);
      for (const id of back) await decide({...c, kind: 'step', id, status: null, by: REVIEWER});
      run(a.step, a.instruction);
      return `Started ${step!.name} again${back.length ? `; took back ${back.length} approval${back.length > 1 ? 's' : ''} after it` : ''}`;
    }
    case 'approve': await decide({...c, kind: 'step', id: a.step, status: 'approved', note: `Claude chat: ${a.reason}`, by: AUTOPILOT}); return `Approved ${step!.name}`;
    case 'sendBack': await decide({...c, kind: 'step', id: a.step, status: null, by: REVIEWER}); return `Took back ${step!.name}`;
    case 'autopilot':
      if (a.cmd === 'start' && !runner.claudeInfo()?.available) throw new Error('Autopilot needs Claude Code signed in');
      autopilot.command(a.cmd, c.channel, c.root, c.ch, c.slug); return `Autopilot: ${a.cmd}`;
    case 'report': {
      const r = makeReport(c.channel, c.root, c.ch, c.slug, {step: a.step, run: a.run, summary: a.summary});
      return {message: `Report ready: ${r.title}. Copy it into Claude Code in the platform repo.`, report: r.text};
    }
    case 'comment': {
      const file = join(videoDir(c.root, c.ch, c.slug), 'comments.json');
      const cm = readComments(file);
      cm.comments.push(Comment.parse({id: newCommentId(), at: new Date().toISOString(), by: 'claude', text: a.text.slice(0, 4000), status: 'open', ...(a.step ? {step: a.step} : {}), ...(a.scene ? {scene: a.scene} : {})}));
      writeJson(file, cm);
      return `Left a note on ${step?.name ?? (a.scene ? `scene ${a.scene}` : 'the video')}`;
    }
  }
};
const chat: StudioChat = new StudioChat({
  video: (c): VideoState => fullVideo(c.channel, c.root, c.ch, c.slug) as VideoState,
  claude: () => runner.claudeCli(),
  platform: PLATFORM,
  act: chatAct,
});

/**
 * The studio-wide chat (the orchestrator): every video of every channel, in the workspace folder. Its actions name
 * their video and run through the same chatAct, only after the owner's Approve.
 */
const videoRef = (ref?: string) => {
  const m = /^([\w.-]+)\/([a-z0-9][a-z0-9-]*)$/.exec(ref ?? '');
  if (!m) throw new Error('the action names no video ("<channel>/<slug>")');
  const {root, ch} = channelById(m[1]);
  if (!listVideos(root, ch).includes(m[2])) throw new Error(`no video ${ref}`);
  return {channel: m[1], root, ch, slug: m[2]};
};
const allVideos = () => channels().flatMap((c) => {
  try {
    const ch = loadChannelAt(c.root);
    return listVideos(c.root, ch).map((slug) => { const v = fullVideo(c.id, c.root, ch, slug); return {channel: c.id, channelName: ch.name, v, lead: v.lead}; });
  } catch { return []; }
});
const studioScope = (): ChatScope => ({
  key: '_studio', dir: join(WS_DIR, '.vp-studio', 'chat'), name: '_studio', cwd: WS_DIR,
  addDirs: [PLATFORM, ...channels().map((c) => c.root)].filter((d) => existsSync(d) && !isInside(WS_DIR, d)),
  context: (now, tz) => studioContext(allVideos(), now, tz),
  prompt: (i) => studioPrompt(i),
  label: (a) => {
    let name = (id: string) => id, title = a.video ?? '?';
    try { const r = videoRef(a.video); const v = videoState(r.root, r.ch, r.slug); title = v.title; name = (id) => v.steps.find((x) => x.id === id)?.name ?? id; } catch { /* shown as is */ }
    return `${title}: ${describeAction(a, name)}`;
  },
  act: (a) => chatAct(videoRef(a.video), a),
});

/** The browser's IANA time zone (the owner's), when it is one this Node knows. */
const validTz = (tz: unknown) => { if (typeof tz !== 'string' || tz.length > 64) return undefined; try { new Intl.DateTimeFormat('en', {timeZone: tz}); return tz; } catch { return undefined; } };
type Client = {remote: boolean; who?: string};
const route = async (req: IncomingMessage, res: ServerResponse, client: Client) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const p = url.pathname;
  const parts = p.split('/').filter(Boolean).map(decodeURIComponent);

  // Writes need our header: a page on another site can't set it without a CORS preflight, which we never answer.
  if (req.method !== 'GET' && req.method !== 'HEAD' && req.headers['x-vp-studio'] !== '1') throw new HttpError(403, 'missing x-vp-studio header');

  if (parts[0] !== 'api') {
    if (!UI) return send(res, 200, `<!doctype html><meta charset=utf-8><title>vp studio</title><p>The studio UI is not built. In the video-platform repo: <code>npm run studio:build</code>.</p>`, 'text/html; charset=utf-8');
    const f = resolve(UI, '.' + (p === '/' ? '/index.html' : p));
    if (isInside(UI, f) && existsSync(f) && statSync(f).isFile()) return serveFile(req, res, f);
    return serveFile(req, res, join(UI, 'index.html')); // client-side routes
  }

  // /api/workspace
  if (parts[1] === 'workspace' && req.method === 'GET') {
    const repo = (kind: string, d?: string) => d && {kind, path: d, name: basename(d), exists: existsSync(d), branch: git(d, 'branch', '--show-current'), changed: git(d, 'status', '--porcelain').split('\n').filter(Boolean).length};
    return send(res, 200, {
      dir: WS_DIR, reviewer: REVIEWER,
      repos: [repo('platform', PLATFORM), repo('design', DESIGN), ...channels().map((c) => repo('channel', c.root))].filter(Boolean),
      channels: channels().map((c) => {
        try {
          const ch = loadChannelAt(c.root);
          return {id: c.id, name: ch.name, handle: ch.handle, languages: ch.languages, baseLanguage: ch.baseLanguage, videos: listVideos(c.root, ch).map((v) => ({...videoSummary(c.root, ch, v), live: liveWork(c.id, c.root, ch, v), ...pilotOf(c.root, ch, v)})),
            panels: panelsFor({root: c.root, channel: ch, channelId: c.id, platform: PLATFORM}, 'channel')};
        } catch (e) { return {id: c.id, name: c.id, error: (e as Error).message, videos: []}; }
      }),
      claude: runner.claudeInfo(),
      extensions: EXTENSIONS.map((x) => ({id: x.id, description: x.description})),
      client: {remote: !!client.remote, who: client.who, os: process.platform},
    });
  }

  // POST /api/open-session {session, where: desktop|terminal, channel?}: open a saved Claude session (lead, run, chat)
  // on this computer. Desktop can't fork (claude --desktop takes no other flags), so it refuses while a run uses it.
  if (parts[1] === 'open-session' && req.method === 'POST') {
    const b = await readBody(req);
    const session = String(b.session ?? '');
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(session)) throw new HttpError(400, 'bad session id');
    const cwd = b.channel ? channelById(String(b.channel)).root : WS_DIR;
    const cl = runner.claudeCli();
    if (!cl) throw new HttpError(409, 'Claude Code is not signed in: see Setup');
    if (b.where === 'desktop') {
      const busy = channels().some((c) => { try { const ch = loadChannelAt(c.root); return listVideos(c.root, ch).some((slug) => {
        const lead = runner.leads(c.root, ch).get(slug);
        return runner.runsFor(c.id, slug, c.root).some((r) => (r.status === 'running' || r.status === 'queued') && (r.session === session || (lead?.session === session && /^Lead /.test(r.label))));
      }); } catch { return false; } }) || chat.busyWith(session);
      if (busy) throw new HttpError(409, 'A run is using this session right now. Pause Autopilot (or wait for the run), then open it in Claude Desktop.');
      const child = spawn(cl.bin, ['--desktop', '--resume', session], {cwd, env: claudeEnv(process.env), detached: true, stdio: 'ignore'});
      child.on('error', () => {}); child.unref();
      return send(res, 200, {ok: true, message: 'Opening in Claude Desktop'});
    }
    if (b.where === 'terminal') {
      // macOS Terminal.app, Windows PowerShell window; Linux: no known terminal, so the command to copy.
      const t = terminalCommand(cwd, cl.bin, ['--resume', session, '--fork-session']);
      if (!t) throw new HttpError(400, `Opening a terminal works on macOS and Windows: run this instead: ${shellLine(cwd, cl.bin, ['--resume', session, '--fork-session'])}`);
      const child = spawn(t[0], t[1], {detached: true, stdio: 'ignore', windowsHide: false});
      child.on('error', () => {}); child.unref();
      return send(res, 200, {ok: true, message: `Opening a terminal${client.remote ? ' on the studio computer' : ''} (a copy of the session)`});
    }
    throw new HttpError(400, 'where is desktop or terminal');
  }

  // /api/studio/chat: the studio-wide chat (orchestrator) over every video. Same contract as a video's chat.
  if (parts[1] === 'studio' && parts[2] === 'chat') {
    const sc = studioScope();
    if (!parts[3] && req.method === 'GET') return send(res, 200, chat.viewIn(sc));
    if (parts[3] === 'stop' && req.method === 'POST') return send(res, 200, {ok: chat.stopIn(sc)});
    if (parts[3] === 'act' && req.method === 'POST') {
      const b = await readBody(req);
      try { return send(res, 200, await chat.decideIn(sc, String(b.message), Number(b.index), b.approve === true)); }
      catch (e) { throw new HttpError(409, (e as Error).message); }
    }
    if (!parts[3] && req.method === 'POST') {
      const b = await readBody(req);
      const text = String(b.text ?? '').trim();
      if (!text) throw new HttpError(400, 'text is required');
      try { return send(res, 200, chat.askIn(sc, text, undefined, validTz(b.tz))); } catch (e) { throw new HttpError(409, (e as Error).message); }
    }
  }

  // /api/remote: how phones and tablets reach this studio. The pairing link (a secret) only goes to this computer.
  if (parts[1] === 'remote' && req.method === 'GET') return send(res, 200, remoteView(client.remote));

  // /api/setup: is this computer ready (Claude signed in, Node, git, ffmpeg, packages token)? ?fresh=1 re-checks Claude.
  if (parts[1] === 'setup' && req.method === 'GET') {
    const claude = url.searchParams.get('fresh') ? runner.recheck() : runner.claudeStatus();
    const others = (['codex', 'agy', 'gemini'] as const).map((id) => runner.agentInfo(id));
    return send(res, 200, {checks: [...machineChecks(claude), ...agentChecks(others)], workspace: WS_DIR, platformVersion: platformPins(PLATFORM).vp_version, channelsDir: WS_DIR});
  }
  // /api/skills?channel=<id>: platform skills (read-only) and the channel playbook file that adjusts each.
  if (parts[1] === 'skills' && req.method === 'GET') {
    const id = url.searchParams.get('channel');
    return send(res, 200, {skills: listSkills(PLATFORM, id ? channelById(id).root : undefined)});
  }
  // POST /api/channels: new channel repo from the platform template, added to workspace.yaml.
  if (parts[1] === 'channels' && !parts[2] && req.method === 'POST') {
    const b = (await readBody(req)) as NewChannel;
    const a = ChannelAnswers.safeParse(Object.fromEntries(Object.entries({...b, folder: undefined, country: b.country?.toUpperCase()}).filter(([, v]) => v !== undefined && v !== '')));
    if (!a.success) throw new HttpError(400, a.error.issues.map((i) => `${i.path.join('.') || 'answers'}: ${i.message}`).join('; '));
    const folder = (b.folder?.trim() || suggestedDir(a.data)).replace(/[^\w.-]/g, '-');
    if (!/^[\w][\w.-]*$/.test(folder)) throw new HttpError(400, 'folder: letters, digits, dot, dash');
    const dir = join(WS_DIR, folder);
    if (channels().some((c) => c.root === dir)) throw new HttpError(409, `${folder} is already a channel here`);
    try { writeChannel(dir, renderChannel(a.data, PLATFORM)); } catch (e) { throw new HttpError(409, (e as Error).message); }
    const g = (...x: string[]) => spawnSync('git', x, {cwd: dir, stdio: 'ignore'}).status === 0;
    const git = g('init', '-q') && g('add', '-A') && g('commit', '-q', '-m', `New channel: ${a.data.name} (video-platform ${platformPins(PLATFORM).vp_version})`);
    WS = {...WS, channels: [...WS.channels, folder]};
    if (!loaded.lone) writeFileSync(join(WS_DIR, WORKSPACE_FILE), workspaceYaml(WS));
    return send(res, 200, {ok: true, id: basename(dir), dir, git});
  }

  // /api/channels/:ch/...
  if (parts[1] === 'channels' && parts[2]) {
    const {root, ch} = channelById(parts[2]);
    // Channel profile screen: editable channel.yaml fields, key status (never values), rule files, install state.
    if (parts[3] === 'settings' && req.method === 'GET') {
      const profile = readProfile(root);
      return send(res, 200, {id: parts[2], root, profile, keys: keyStatus(root, profile), installed: existsSync(join(root, 'node_modules')),
        git: existsSync(join(root, '.git')), rules: ruleFiles(root), install: installer.get(root)});
    }
    if (parts[3] === 'profile' && req.method === 'PUT') {
      const problems = writeProfile(root, (await readBody(req)) as ChannelProfile);
      if (problems.length) throw new HttpError(400, problems.join('; '));
      return send(res, 200, {ok: true, profile: readProfile(root)});
    }
    if (parts[3] === 'keys' && parts[4] && req.method === 'PUT') {
      if (!KEY_CATALOGUE.some((k) => k.name === parts[4])) throw new HttpError(400, `unknown key ${parts[4]}`);
      const b = await readBody(req);
      setChannelKey(root, parts[4], String(b.value ?? '').slice(0, 500));
      return send(res, 200, {ok: true, keys: keyStatus(root, readProfile(root))});
    }
    if (parts[3] === 'install' && req.method === 'POST') return send(res, 200, installer.start(root));
    if (parts[3] === 'install' && req.method === 'GET') return send(res, 200, installer.get(root) ?? null);
    if (parts[3] === 'rules' && req.method === 'PUT') {
      const path = url.searchParams.get('path') ?? '';
      if (!RULE_FILE.test(path)) throw new HttpError(403, 'only CLAUDE.md, playbook/*.md and lessons/*.md can be edited here');
      const b = await readBody(req);
      const text = String(b.text ?? '');
      if (text.length > 200_000) throw new HttpError(413, 'file too large');
      mkdirSync(dirname(join(root, path)), {recursive: true});
      writeFileSync(join(root, path), text.endsWith('\n') ? text : text + '\n');
      return send(res, 200, {ok: true});
    }
    if (parts[3] === 'file' && req.method === 'GET') {
      const f = safePath(root, url.searchParams.get('path') ?? '');
      if (!f) throw new HttpError(403, 'path outside the channel or hidden');
      return serveFile(req, res, f);
    }
    if (parts[3] === 'panels' && parts[4] && parts[5] && req.method === 'GET') {
      return send(res, 200, await panelView({root, channel: ch, channelId: parts[2], platform: PLATFORM}, parts[4], parts[5]));
    }
    // New video: a folder with a starter brief.md; the Topic step (Claude) fills in the rest.
    if (parts[3] === 'videos' && !parts[4] && req.method === 'POST') {
      const b = await readBody(req);
      const title = String(b.title ?? '').trim().slice(0, 200);
      const slug = String(b.slug ?? '').trim() || title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
      if (!title || !/^[a-z0-9][a-z0-9-]*$/.test(slug)) throw new HttpError(400, 'give a title (and optionally a slug: lowercase letters, digits, dashes)');
      const vdir = videoDir(root, ch, slug);
      if (existsSync(vdir)) throw new HttpError(409, `videos/${slug} already exists`);
      mkdirSync(vdir, {recursive: true});
      const idea = String(b.idea ?? '').trim().slice(0, 4000);
      // Languages this video is made in: the base language alone unless the owner picks more (they can add later). A one-language channel needs no choice.
      if (ch.languages.length > 1) writeVideoLanguages(vdir, ch, Array.isArray(b.languages) ? b.languages.map(String) : []);
      writeFileSync(join(vdir, 'brief.md'), `# ${title}\n\n${idea ? `Idea from the owner: ${idea}\n\n` : ''}_Starter brief written by vp studio. Run the Topic step to turn it into a full brief._\n`);
      // Autopilot is the default way a video moves: it starts now unless the channel turned that off or Claude is missing.
      const auto = b.autopilot !== false && ch.autopilot.startOnNewVideo && runner.claudeInfo()?.available;
      if (auto) autopilot.command('start', parts[2], root, ch, slug);
      return send(res, 200, {ok: true, slug, autopilot: !!auto});
    }
    if (parts[3] === 'videos' && parts[4]) {
      const slug = parts[4];
      const vdir = videoDir(root, ch, slug);
      if (!parts[5] && req.method === 'GET') {
        if (!existsSync(vdir)) throw new HttpError(404, `no video ${slug}`);
        return send(res, 200, fullVideo(parts[2], root, ch, slug));
      }
      if (parts[5] === 'panels' && parts[6] && parts[7] && req.method === 'GET') {
        return send(res, 200, await panelView({root, channel: ch, channelId: parts[2], slug, platform: PLATFORM}, parts[6], parts[7]));
      }
      // Languages of this video: the owner adds (or drops) them any time; Autopilot then makes what is missing.
      if (parts[5] === 'languages' && req.method === 'POST') {
        if (!existsSync(vdir)) throw new HttpError(404, `no video ${slug}`);
        const b = await readBody(req);
        if (!Array.isArray(b.languages)) throw new HttpError(400, 'send {languages: ["en", ...]}');
        const bad = b.languages.map(String).filter((l: string) => !ch.languages.includes(l));
        if (bad.length) throw new HttpError(400, `${bad.join(', ')} not in this channel's languages (${ch.languages.join(', ')})`);
        const languages = writeVideoLanguages(vdir, ch, b.languages.map(String));
        return send(res, 200, {ok: true, languages, video: fullVideo(parts[2], root, ch, slug)});
      }
      if (parts[5] === 'decision' && req.method === 'POST') {
        const b = await readBody(req);
        const gate = await decide({channel: parts[2], root, ch, slug, kind: b.kind, id: String(b.id), status: b.status, note: b.note, by: REVIEWER});
        return send(res, 200, {ok: true, gate, video: fullVideo(parts[2], root, ch, slug)});
      }
      // Shots tab: use another candidate for a scene (shots.json pick + that scene's storyboard props).
      if (parts[5] === 'shots' && req.method === 'POST') {
        const b = await readBody(req);
        const vdir = join(root, ch.paths.videos, slug);
        const listFile = join(vdir, 'media', 'shots.json'), sbFile = join(vdir, 'storyboard.json');
        const list = ShotList.safeParse(existsSync(listFile) ? JSON.parse(readFileSync(listFile, 'utf8')) : null);
        if (!list.success) throw new HttpError(409, 'no readable media/shots.json');
        const sb = existsSync(sbFile) ? JSON.parse(readFileSync(sbFile, 'utf8')) : null;
        const r = swapPick(list.data, sb, String(b.scene ?? ''), String(b.file ?? ''));
        if ('error' in r) throw new HttpError(400, r.error);
        writeJson(listFile, r.list);
        if (r.sb && r.replaced) writeJson(sbFile, r.sb);
        return send(res, 200, {ok: true, replaced: r.replaced, video: fullVideo(parts[2], root, ch, slug)});
      }
      if (parts[5] === 'comments' && req.method === 'POST' && !parts[6]) {
        const b = await readBody(req);
        const file = join(vdir, 'comments.json');
        const c = readComments(file);
        const text = String(b.text ?? '').trim();
        if (!text) throw new HttpError(400, 'empty comment');
        const item = Comment.parse({id: newCommentId(), at: new Date().toISOString(), by: REVIEWER, text: text.slice(0, 4000), status: 'open',
          ...(b.step ? {step: String(b.step)} : {}), ...(b.scene ? {scene: String(b.scene)} : {}), ...(b.lang ? {lang: String(b.lang)} : {}),
          ...(typeof b.time === 'number' ? {time: +b.time.toFixed(2)} : {}), ...(b.file ? {file: String(b.file)} : {})});
        c.comments.push(item);
        mkdirSync(vdir, {recursive: true});
        writeJson(file, c);
        return send(res, 200, {ok: true, comment: item});
      }
      if (parts[5] === 'comments' && parts[6] && req.method === 'PATCH') {
        const b = await readBody(req);
        const file = join(vdir, 'comments.json');
        const c = readComments(file);
        const item = c.comments.find((x) => x.id === parts[6]);
        if (!item) throw new HttpError(404, 'no such comment');
        if (!['open', 'addressed', 'resolved'].includes(b.status)) throw new HttpError(400, 'status is open, addressed or resolved');
        item.status = b.status;
        writeJson(file, c);
        return send(res, 200, {ok: true, comment: item});
      }
      // Run stage: start every step of a stage that can run now (dependencies respected; slots decide what runs at once).
      if (parts[5] === 'stage' && parts[6] && req.method === 'POST') {
        if (!STAGES.some((x) => x.id === parts[6])) throw new HttpError(404, `no stage ${parts[6]}`);
        const v = {...videoState(root, ch, slug), runs: runner.runsFor(parts[2], slug, root), panels: []};
        const started = [];
        for (const a of stageRuns(v as any, v.runs, parts[6] as StageId)) {
          if (a.kind !== 'run') continue;
          try { started.push(runner.start({channel: parts[2], root, slug, step: a.step, langs: a.langs, reviewer: REVIEWER})); } catch { /* already running */ }
        }
        return send(res, 200, {ok: true, started: started.length, video: fullVideo(parts[2], root, ch, slug)});
      }
      // Autopilot: start (continue from the first step not approved) | pause | resume | stop | restart (start over from Topic). Its state lives in <out>/queue/autopilot/<slug>.json, so a reload or restart picks it up.
      if (parts[5] === 'autopilot' && parts[6] && req.method === 'POST') {
        const cmd = parts[6];
        if (!['start', 'pause', 'resume', 'stop', 'restart'].includes(cmd)) throw new HttpError(404, 'start, pause, resume, stop or restart');
        if ((cmd === 'start' || cmd === 'restart') && !runner.claudeInfo()?.available) throw new HttpError(409, 'Autopilot needs Claude Code signed in: see Setup');
        autopilot.command(cmd as 'start', parts[2], root, ch, slug);
        return send(res, 200, {ok: true, video: fullVideo(parts[2], root, ch, slug)});
      }
      // Platform-issue report: GET ?step=&run= -> {title, text, file} (also saved under <out>/studio/reports/).
      if (parts[5] === 'report' && req.method === 'GET') return send(res, 200, makeReport(parts[2], root, ch, slug, {step: url.searchParams.get('step') ?? undefined, run: url.searchParams.get('run') ?? undefined}));
      // Claude chat: GET the conversation, POST {text, about} to ask. The answer lands in the same file; the page polls.
      if (parts[5] === 'chat' && req.method === 'GET') return send(res, 200, chat.view({channel: parts[2], root, ch, slug}));
      if (parts[5] === 'chat' && parts[6] === 'stop' && req.method === 'POST') return send(res, 200, {ok: chat.stop({channel: parts[2], root, ch, slug})});
      if (parts[5] === 'chat' && parts[6] === 'act' && req.method === 'POST') {
        const b = await readBody(req);
        try { return send(res, 200, await chat.decide({channel: parts[2], root, ch, slug}, String(b.message), Number(b.index), b.approve === true)); }
        catch (e) { throw new HttpError(409, (e as Error).message); }
      }
      if (parts[5] === 'chat' && !parts[6] && req.method === 'POST') {
        const b = await readBody(req);
        const text = String(b.text ?? '').trim();
        if (!text) throw new HttpError(400, 'empty message');
        try { return send(res, 200, chat.ask({channel: parts[2], root, ch, slug}, text, b.about ? String(b.about).slice(0, 200) : undefined, validTz(b.tz))); }
        catch (e) { throw new HttpError(409, (e as Error).message); }
      }
      if (parts[5] === 'runs' && req.method === 'POST') {
        const b = await readBody(req);
        // An extension action runs only the vp args its own panel declares (looked up here, never taken from the request).
        let action: {label: string; vp: string[]} | undefined;
        if (b.action) {
          const view = await panelView({root, channel: ch, channelId: parts[2], slug, platform: PLATFORM}, String(b.action.ext), String(b.action.panel));
          const a = view.sections.flatMap((s) => (s.kind === 'actions' ? s.items : [])).find((x) => x.id === b.action.id);
          if (!a) throw new HttpError(404, 'no such action');
          if (a.disabled) throw new HttpError(409, a.disabled);
          action = {label: a.label, vp: a.vp};
        }
        try {
          const run = runner.start({channel: parts[2], root, slug, step: b.step ? String(b.step) : undefined, action, langs: Array.isArray(b.langs) ? b.langs.map(String) : undefined,
            extra: {instruction: typeof b.extra?.instruction === 'string' ? b.extra.instruction : undefined, fresh: !!b.extra?.fresh, final: !!b.extra?.final}, reviewer: REVIEWER});
          return send(res, 200, {ok: true, run});
        } catch (e) { throw new HttpError(409, (e as Error).message); }
      }
    }
  }

  // /api/runs/:id (status + log; the app polls while a run is live), /api/runs/:id/stop
  if (parts[1] === 'runs' && parts[2]) {
    if (!parts[3] && req.method === 'GET') { const r = runner.get(parts[2]); if (!r) throw new HttpError(404, 'no such run'); return send(res, 200, r); }
    if (parts[3] === 'stop' && req.method === 'POST') return send(res, 200, {ok: runner.stop(parts[2])});
  }
  throw new HttpError(404, 'not found');
};

/** What Setup > Phones and tablets shows. `remote`: asked from a phone, so no pairing secret in the answer. */
const remoteView = (remote: boolean) => {
  const qr = (u: string) => renderSVG(u, {border: 2, pixelSize: 6});
  if (MODE.kind === 'tailscale') {
    const url = TS?.served ?? `https://${MODE.host}`;
    return {mode: 'tailscale', url, served: !!TS?.served, command: TS?.served ? undefined : serveCommand(LISTEN_PORT), users: MODE.users, qr: qr(url)};
  }
  if (MODE.kind === 'lan') {
    const urls = lanAddresses().map((a) => `http://${a}:${LISTEN_PORT}`);
    if (remote) return {mode: 'lan', urls};
    const pair = urls[0] && `${urls[0]}/pair?code=${MODE.token}`;
    return {mode: 'lan', urls, pair, qr: pair ? qr(pair) : undefined};
  }
  return {mode: 'local', commands: {remote: 'vp studio --remote', lan: 'vp studio --lan'}};
};

const server = createServer(async (req, res) => {
  try {
    // Who is asking: this computer (Host localhost/127.0.0.1, which also stops DNS rebinding), a tailnet login via
    // tailscale serve (--remote), or a paired Wi-Fi device (--lan). See src/host/remote.ts.
    const tsLogin = req.headers['tailscale-user-login'];
    const access = checkAccess({host: req.headers.host, remoteAddress: req.socket.remoteAddress, tsLogin: typeof tsLogin === 'string' ? tsLogin : undefined, cookie: req.headers.cookie}, MODE);
    // Pairing a Wi-Fi device: /pair?code=<secret from the QR code> sets the cookie, then opens the studio.
    if (!access.ok && MODE.kind === 'lan' && req.method === 'GET' && (req.url ?? '').startsWith('/pair?')) {
      const code = new URL(req.url ?? '/', 'http://x').searchParams.get('code');
      if (!pairOk(code, MODE)) return send(res, 403, '<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width"><title>Not paired</title><p>This pairing code is not valid any more. Scan the QR code again on the studio computer (Setup, Phones and tablets).</p>', 'text/html; charset=utf-8');
      res.writeHead(302, {'set-cookie': pairCookie(MODE.token), location: '/', 'cache-control': 'no-store'});
      return res.end();
    }
    if (!access.ok) {
      if (access.code === 401 && (req.headers.accept ?? '').includes('text/html')) return send(res, 401, `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width"><title>Pair this device</title><p>${access.error}.</p>`, 'text/html; charset=utf-8');
      return send(res, access.code, {error: access.error});
    }
    await route(req, res, {remote: access.remote, who: access.remote ? access.who : undefined});
  } catch (e) {
    const code = e instanceof HttpError ? e.code : 500;
    if (!res.headersSent) send(res, code, {error: (e as Error).message});
  }
});
/** Busy port (another studio, e.g. one per workspace): take the next free one unless --port was given. */
server.on('listening', () => {
  const port = (server.address() as {port: number}).port;
  LISTEN_PORT = port;
  console.log(`vp studio: http://localhost:${port}`);
  setupRemote(port);
  console.log(`  workspace ${WS_DIR}`);
  for (const c of channels()) console.log(`  channel   ${c.id}`);
  if (!channels().length) console.log('  no channel yet: open the link to set one up');
  if (!UI) console.log('  (UI not built: npm run studio:build in video-platform)');
});
/** --remote / --lan: decide who else may connect, and print how (with a QR code the phone's camera opens). */
const setupRemote = (port: number) => {
  const showQr = (u: string) => console.log(renderUnicodeCompact(u, {border: 1}).split('\n').map((l) => `    ${l}`).join('\n'));
  if (WANT === 'tailscale') {
    TS = flag('ts-host') ? {bin: 'tailscale', host: String(flag('ts-host')).toLowerCase(), owner: undefined, online: true} : tailscaleInfo(port);
    const users = [...many('allow-user'), ...(TS?.owner ? [TS.owner] : [])];
    if (!TS) { console.log('  --remote: Tailscale not found or not signed in. Install it on this computer and your phone, sign in to both, then restart.'); return; }
    if (!users.length) { console.log('  --remote: could not read your tailnet login: pass --allow-user <your login>'); return; }
    MODE = {kind: 'tailscale', host: TS.host, users};
    const url = TS.served ?? `https://${TS.host}`;
    console.log(`  phones    ${url}  (tailnet logins: ${users.join(', ')})`);
    if (!TS.served) console.log(`            not published yet: run once on this computer: ${serveCommand(port)}`);
    else showQr(url);
  }
  if (WANT === 'lan') {
    MODE = {kind: 'lan', token: lanToken(lanTokenFile(WS_DIR), has('new-pairing'))};
    const ips = lanAddresses();
    if (!ips.length) { console.log('  --lan: no Wi-Fi/Ethernet address found'); return; }
    console.log(`  Wi-Fi     http://${ips[0]}:${port}  (plain http: use on a network you trust; Tailscale (--remote) is safer)`);
    console.log('            pair a phone: scan this code (or open Setup > Phones and tablets on this computer)');
    showQr(`http://${ips[0]}:${port}/pair?code=${MODE.token}`);
  }
};
const listen = (port: number, tries: number) => {
  server.once('error', (e: NodeJS.ErrnoException) => {
    if (e.code === 'EADDRINUSE' && tries > 0) { console.log(`port ${port} is busy, trying ${port + 1}`); listen(port + 1, tries - 1); return; }
    console.error(e.message); process.exit(1);
  });
  server.listen(port, HOST);
};
listen(PORT, flag('port') ? 0 : 10);
// Ctrl-C / kill: running queues stop their jobs on the same signal (src/queue/runner.ts), then the studio exits.
// Without this the open server kept the process alive. Autopilot resumes on the next start; stopped steps run again.
for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => { console.log(`vp studio: ${sig}, stopping`); server.close(); setTimeout(() => process.exit(0), 1500); });
