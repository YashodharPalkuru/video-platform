/**
 * The studio app, chat-first: each video is one conversation with Claude, which does the work with the vp tools and
 * stops for the owner's pick at taste steps. The owner's clicks do what Claude may not: the paid voice, uploads.
 * Local only by default (binds 127.0.0.1). The channel repo files are the contract.
 *   vp studio                         from a workspace folder (workspace.yaml) or a channel repo
 *   vp studio --workspace <dir>       explicit workspace
 *   vp studio --port 4320             default 4318 (STUDIO_PORT)
 *   vp studio --remote                phones/tablets over Tailscale (https, your tailnet login): src/host/remote.ts
 *      [--allow-user <login>]...      tailnet logins allowed besides this computer's owner
 *   vp studio --lan [--new-pairing]   phones on the same Wi-Fi, paired once by QR code (plain http: trusted network)
 *   vp studio service install|status|start|stop|uninstall   run it as a background service (src/studio/service.ts)
 *   vp studio test [--engines claude,codex,agy]           one short test video per agent on a copy of this channel (cli/studio-test.ts)
 *   vp studio deploy [--wait <min>] [--restart]           update this copy and restart, after the studio's jobs finish (src/studio/deploy.ts)
 */
import {spawnSync} from 'node:child_process';
import {agentsRunning, fromAgent, processOnPort} from '../src/agents/lineage';
import {musicCredits, paidProblems, voiceCredits} from '../src/ledger/paid';
import {AI_PROVIDERS, aiKeyStatus, applyAiKeys, removeAiKey, setAiKey, type AiProvider} from '../src/studio/aikeys';
import {chmodSync, createReadStream, createWriteStream, existsSync, readdirSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {createServer, IncomingMessage, ServerResponse} from 'node:http';
import {basename, dirname, extname, isAbsolute, join, relative, resolve} from 'node:path';
import {hostOs} from '../src/host/os';
import {fileURLToPath} from 'node:url';
import {abs, isChannel, loadWorkspace, Workspace, WORKSPACE_FILE, workspaceYaml} from '../src/studio/workspace';
import {hasQueued, QUEUED_LABEL, queuedArgs} from '../src/explainer/harness-step';
import {claudeBin, claudeStatus, machineChecks, scenesChecks, type ClaudeStatus} from '../src/studio/setup';
import {kitMissing, scenesDir, scenesState} from '../src/scaffold/scenes';
import {agentBin, agentChecks, agentStatus} from '../src/agents/setup';
import {parseModelRef, type AgentId} from '../src/agents';
import {keyStatus, readModels, readProfile, setChannelKey, writeModels, writeProfile, KEY_CATALOGUE} from '../src/studio/profile';
import {ChannelAnswers, platformPins, renderChannel, suggestedDir, writeChannel} from '../src/scaffold/channel';
import type {ImagesBoard, BoardLayer, BoardShot} from '../src/studio/api-types';
import type {ChannelProfile, ChatBlock, Models, NewChannel, PickOption, TemplateSummary, VideoSummary, VideoView, StepDetail, RunTool} from '../src/studio/api-types';
import {listVideos, loadChannelAt, safePath, videoTitle} from '../src/studio/channels';
import {namePrompt, readName, slugify, SLUG_RE, uniqueSlug} from '../src/studio/naming';
import {createSeries, episodesOf, listSeries, nextEpisode, readSeries, readDone, readDropped, readVideoSeries, setDone, setDropped, setVideoSeries} from '../src/series/series';
import {explainerFiles} from '../src/explainer/files';
import {FileMemo} from '../src/studio/file-memo';
import type {RailFile} from '../src/explainer/freshness';
import {explainerGate} from '../src/explainer/gate';
import {keepStep} from '../src/explainer/keep';
import {type StepView, withRunning, CHAT_STEPS, chatStepOf, downstreamOf, holdAt, railLine, STEP_FROM, stepViews} from '../src/explainer/progress';
import {auditLine, type AuditLoop} from '../src/explainer/audit';
import {pickMessage} from '../src/studio/director';
import {writeJson} from '../src/studio/json';
import {channelAnalytics} from '../src/studio/analytics';
import {StudioChat, type Ctx} from './studio-chat';
import {archiveNote, drives, freeSpace, planArchive} from '../src/archive/archive';
import {changeForVideo, copyPreviews, draftFromExamplePrompt, draftFromVideoPrompt, talkPrompt, templateFrom, type TalkMsg, listTemplates, TEMPLATE_FILE, markdownOnly, readTemplate, saveTemplate, templateFile, templateId, useTemplate, videoMaterial, videoTemplate} from '../src/templates/templates';
import {choiceProblems, choicesFrom, choiceTitles, decides, readChoices, stylesFor, type Choices} from '../src/templates/choices';
import {previewFile, VOICE_ID} from '../src/engine/voice-library';
import {formatCards, libraryVoices, platformLibrary} from '../src/library/library';
import {bibleFile} from '../src/series/series';
import {readConfig as readStudioConfig, setArchive} from '../src/studio/workspaces';
import {Tools, type Resumed} from './studio-tools';
import {StoreSync} from '../src/studio/storesync';
import {importChannel} from '../src/store/import';
import {keys} from '../src/store/model';
import {openLocalStore} from '../src/store/local';
import {readRecord, studioUrl} from '../src/youtube/record';
import {authorizeUrl, clientFile, exchangeCode, loadClient, loadToken, pkce, revoke, saveToken, SCOPES} from '../src/youtube/auth';
import {YouTubeApi} from '../src/youtube/api';
import {dictationStatus, transcribe} from '../src/studio/dictation';
import {channelDraftPrompt, channelMaterial, claudeOnce, instructionsPrompt, jsonFrom, markdownFrom, toDraft} from '../src/studio/onboard';
import {randomBytes} from 'node:crypto';
import {accountFor} from './youtube-session';
import {youtubeRoutes} from './studio-youtube';
import {ideasRoutes} from './studio-ideas';
import {addChoice, choiceOf, syncChoices} from '../src/taste/choices';
import {inboxRoutes} from './studio-inbox';
import {benchRoutes} from './studio-bench';
import {markStarted} from '../src/ideas/ideas';
import {readIdeas, writeIdeas} from '../src/ideas/store';
import {scout as scoutIdeas} from '../src/ideas/scout';
import {checkAccess, lanAddresses, lanToken, lanTokenFile, pairCookie, pairOk, serveCommand, tailscaleInfo, type RemoteMode, type TailscaleInfo} from '../src/host/remote';
import {isInside} from '../src/host/os';
import {auditStyles, loadStylesLenient} from '../src/styles/library';
import {topFixes, type StyleAudit} from '../src/styles/audit';
import {suggestStyles, topicGuests} from '../src/styles/suggest';
import {styleIdOf} from '../src/styles/aliases';
import {applyShotStyles, shotStylesMessage, shotStylesView, type ShotStyleChanges} from '../src/studio/shot-styles';
import type {Style} from '../src/styles/spec';
import {renderSVG, renderUnicodeCompact} from 'uqr';
import type {Channel} from '../src/schema/channel';
import {MODULES} from '../src/modules.gen';
import {extensionProblem, type PanelContext, type StudioExtension} from '../src/studio/extension';
import {pathToFileURL} from 'node:url';
import {spawn} from 'node:child_process';
import {RESTART_CODE, SERVICE_ENV, serviceState} from '../src/studio/service';
import {LAUNCHER_ENV, PROXY_ENV, PUBLIC_PORT_ENV} from './studio-launcher';

const args = process.argv.slice(2);
if (args[0] === 'test') { await import('./studio-test'); await new Promise(() => {}); }
// vp studio launcher | service ...: the launcher page and the background service, without starting this studio.
if (args[0] === 'launcher' || args[0] === 'service' || args[0] === 'deploy') { await import('./studio-service-cli'); await new Promise(() => {}); }
const flag = (n: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const DIR = resolve(flag('workspace') ?? '.');
const PORT = Number(flag('port') ?? process.env.STUDIO_PORT ?? 4318);
const has = (n: string) => args.includes(`--${n}`);
const many = (n: string) => args.flatMap((a, i) => (a === `--${n}` && args[i + 1] ? [args[i + 1]] : []));
const WANT: 'local' | 'tailscale' | 'lan' = has('lan') ? 'lan' : has('remote') ? 'tailscale' : 'local';
if (has('lan') && has('remote')) { console.error('vp studio: pick one of --remote (Tailscale) and --lan'); process.exit(2); }
// Behind the launcher (cli/studio-launcher.ts), which holds the public address: this computer only, and the visitor's
// address comes in x-vp-peer, trusted only with the launcher's secret.
const PROXY = process.env[PROXY_ENV];
delete process.env[PROXY_ENV]; // the studio's own: never handed to the agents and jobs it starts
const HOST = WANT === 'lan' && !PROXY ? '0.0.0.0' : '127.0.0.1';
let MODE: RemoteMode = {kind: 'local'};
let TS: TailscaleInfo | null = null;
let LISTEN_PORT = PORT;

/** This package's root (works from cli/ in the repo and dist/cli/ in the published package). */
const PKG = [fileURLToPath(new URL('..', import.meta.url)), fileURLToPath(new URL('../..', import.meta.url))].find((d) => existsSync(join(d, 'cli', 'vp.mjs')))!;
const UI = [join(PKG, 'studio-ui', 'dist')].find((d) => existsSync(join(d, 'index.html')));
/** The page's script name (hashed per build): a page left open over an update sees that it is an old one. */
const uiBuild = () => { try { return readFileSync(join(UI!, 'index.html'), 'utf8').match(/assets\/(index-[\w-]+\.js)/)?.[1]; } catch { return undefined; } };

const loadWs = (): {dir: string; ws: Workspace; lone: boolean} => {
  const w = loadWorkspace(DIR);
  if (w) return {dir: DIR, ws: w, lone: false};
  // Started on a channel repo whose parent folder is a workspace listing it (New channel makes one): use that workspace.
  const up = isChannel(DIR) ? loadWorkspace(dirname(DIR)) : null;
  if (up && up.channels.some((c) => abs(dirname(DIR), c) === DIR)) return {dir: dirname(DIR), ws: up, lone: false};
  if (isChannel(DIR)) return {dir: dirname(DIR), ws: {version: 1, channels: [basename(DIR)], extensions: []}, lone: true};
  return {dir: DIR, ws: {version: 1, channels: [], extensions: []}, lone: false};
};
const loaded = loadWs();
const WS_DIR = loaded.dir;
// Plan or API key per AI company (Setup › Models and accounts): every tool the studio starts inherits the choice.
applyAiKeys(WS_DIR);
let WS = loaded.ws;
const PLATFORM = WS.platform ? abs(WS_DIR, WS.platform) : PKG;
// workspace.yaml `store: true`: channels are the store's cache folders, kept in step with the store (src/studio/storesync.ts).
const SYNC = WS.store ? new StoreSync({stores: openLocalStore(), busy: (ch, slug) => storeBusy(ch, slug)}) : undefined;
/** A job or a Claude answer is still writing this video (set once tools and chat exist). */
let storeBusy: (ch: string, slug: string) => boolean = () => false;
const channelRoot = (c: string) => (SYNC ? SYNC.root(basename(abs(WS_DIR, c))) : abs(WS_DIR, c));
if (SYNC) {
  console.log(`vp studio: channels from the store (${SYNC.cache}, holder ${SYNC.holder})`);
  await SYNC.prepare(WS.channels.map((c) => basename(abs(WS_DIR, c))));
  SYNC.start();
}
const channels = () => WS.channels.map((c) => ({id: basename(abs(WS_DIR, c)), root: channelRoot(c)})).filter((c) => existsSync(c.root));
class HttpError extends Error { constructor(public code: number, msg: string) { super(msg); } }
const channelById = (id: string) => {
  const c = channels().find((x) => x.id === id);
  if (!c) throw new HttpError(404, `unknown channel ${id}`);
  return {...c, ch: loadChannelAt(c.root)};
};

/** Module panels (src/<id>/panel.ts via module.ts `studio`) plus the workspace's own (workspace.yaml extensions). */
const EXTENSIONS: StudioExtension[] = MODULES.flatMap((m) => (m.studio ? [m.studio] : []));
for (const e of WS.extensions ?? []) {
  try {
    const x = (await import(pathToFileURL(abs(WS_DIR, e)).href)).default;
    const bad = extensionProblem(x);
    if (bad) console.warn(`extension ${e} not loaded: ${bad}`); else EXTENSIONS.push(x);
  } catch (err) { console.warn(`extension ${e} not loaded: ${(err as Error).message}`); }
}
/** Video panels that make sense for an explainer (the storyboard pipeline's queue, icon and scene-Shorts panels do not). */
const EXPLAINER_PANELS = new Set(['youtube/publish', 'costs/video-costs', 'qa/qa']);
/** A video made in this studio, even before it has a shot list (the storyboard pipeline's videos have storyboard.json). */
const studioVideo = (ctx: PanelContext) => !existsSync(join(ctx.root, ctx.channel.paths.videos, ctx.slug!, 'storyboard.json'));
const panelsFor = (ctx: PanelContext, scope: 'video' | 'channel') =>
  EXTENSIONS.flatMap((x) => x.panels.filter((p) => { try { return p.scope === scope && (!p.when || p.when(ctx)) && (scope === 'channel' || !ctx.slug || !studioVideo(ctx) || EXPLAINER_PANELS.has(`${x.id}/${p.id}`)); } catch { return false; } })
    .map((p) => ({ext: x.id, id: p.id, title: p.title, order: p.order ?? 100}))).sort((a, b) => a.order - b.order);
const panelView = async (ctx: PanelContext, ext: string, panel: string) => {
  const x = EXTENSIONS.find((e) => e.id === ext);
  if (!x || !x.panels.some((p) => p.id === panel)) throw new HttpError(404, `no panel ${ext}/${panel}`);
  if (ctx.slug && !panelsFor(ctx, 'video').some((p) => p.ext === ext && p.id === panel)) throw new HttpError(404, `panel ${ext}/${panel} is not for this video`);
  return x.view(panel, ctx);
};
/** Uploads need this computer connected to YouTube: say so up front instead of failing inside the upload job. */
const needYoutube = (ch: Parameters<typeof accountFor>[0]) => {
  const client = (() => { try { loadClient(); return true; } catch { return false; } })();
  const tok = (() => { try { return loadToken(accountFor(ch)); } catch { return null; } })();
  if (!client || !tok) throw new HttpError(409, 'YouTube is not connected yet. Open Setup › YouTube, connect your channel once, then press Upload again.');
};
/** A panel button runs only the vp args its own panel declares (looked up here, never taken from the request). */
const panelAction = async (ctx: PanelContext, b: {ext?: unknown; panel?: unknown; id?: unknown}) => {
  const view = await panelView(ctx, String(b.ext), String(b.panel));
  const a = view.sections.flatMap((x) => (x.kind === 'actions' ? x.items : [])).find((x) => x.id === b.id);
  if (!a) throw new HttpError(404, 'no such action');
  if (a.disabled) throw new HttpError(409, a.disabled);
  if (a.vp.includes('--upload')) needYoutube(ctx.channel);
  return {label: a.label, args: a.vp.map((x) => x.replaceAll('{slug}', ctx.slug ?? ''))};
};

/**
 * YouTube sign-in that works from a phone too. The redirect is the studio's own loopback address (a Desktop OAuth client
 * allows any 127.0.0.1 port): on the studio computer Google lands on /youtube/callback; on a phone that address fails to
 * load, and the owner pastes it into Setup. Either way the code is exchanged here, with the PKCE verifier kept in memory.
 */
const ytLogins = new Map<string, {verifier: string; redirectUri: string; channel: string; at: number}>();
const startYoutubeLogin = (channel: string) => {
  const c = loadClient();
  const {verifier, challenge} = pkce();
  const state = randomBytes(16).toString('base64url');
  const redirectUri = `http://127.0.0.1:${LISTEN_PORT}/youtube/callback`;
  for (const [k, v] of ytLogins) if (Date.now() - v.at > 15 * 60_000) ytLogins.delete(k);
  ytLogins.set(state, {verifier, redirectUri, channel, at: Date.now()});
  return authorizeUrl(c, {redirectUri, scopes: [...SCOPES.publish, ...SCOPES.analytics], state, challenge});
};
const finishYoutubeLogin = async (pasted: string) => {
  let u: URL;
  try { u = new URL(pasted.trim()); } catch { throw new HttpError(400, 'paste the whole address from the page Google opened (it starts with http://127.0.0.1)'); }
  const state = u.searchParams.get('state') ?? '';
  const s = ytLogins.get(state);
  if (!s || Date.now() - s.at > 15 * 60_000) throw new HttpError(400, 'this sign-in is old or from another start: press Sign in to YouTube again');
  if (u.searchParams.get('error')) throw new HttpError(400, `Google said: ${u.searchParams.get('error')}`);
  const code = u.searchParams.get('code');
  if (!code) throw new HttpError(400, 'that address has no sign-in code');
  ytLogins.delete(state);
  const {ch} = channelById(s.channel);
  const t = await exchangeCode(fetch, loadClient(), code, s.verifier, s.redirectUri);
  const me = await new YouTubeApi(fetch, async () => t.accessToken).myChannel();
  if (ch.youtube.channelId && me.id !== ch.youtube.channelId) {
    await revoke(fetch, t).catch(() => {});
    throw new HttpError(409, `that Google account's channel is "${me.title}", not the one in channel.yaml (${ch.youtube.channelId}). Nothing saved.`);
  }
  saveToken(accountFor(ch), {...t, channelId: me.id, channelTitle: me.title});
  return {channelTitle: me.title, channelId: me.id};
};

let claude: ClaudeStatus | undefined;
const claudeNow = (fresh = false) => (claude && !fresh ? claude : (claude = claudeStatus(WS_DIR)));
const VP = `node "${join(PLATFORM, 'cli', 'vp.mjs')}" --channel .`;
const chat = new StudioChat({
  agent: (id) => {
    if (id === 'claude') { const st = claudeNow(); return st.available && st.signedIn ? {bin: st.bin ?? claudeBin(WS_DIR), promptsFlag: st.promptsFlag} : null; }
    return agentReady(id).ok ? {bin: agentBin(id, WS_DIR)} : null;
  },
  lead: (c) => readModels(c.root).chat,
  platform: PLATFORM, vp: VP,
  rail: (c) => { try { return railLine(railOf(c.root, c.ch, c.slug)); } catch { return undefined; } },
  run: (c, tool, only, note) => tools.start({...c, label: runsOf(c.slug, only, note)[tool].label, args: runsOf(c.slug, only, note)[tool].args}).id,
  queued: (c) => {
    let trace: string;
    try { trace = readFileSync(join(c.root, '.harness', 'runs', `lead-${c.slug}`, 'trace.jsonl'), 'utf8'); } catch { return undefined; }
    const last = tools.list(c.root, c.ch, c.slug).find((j) => j.label === QUEUED_LABEL);
    return hasQueued(trace, last?.startedAt) ? tools.start({...c, label: QUEUED_LABEL, args: queuedArgs(c.slug)}).id : undefined;
  },
  steps: (c) => { try { return railOf(c.root, c.ch, c.slug).map((s) => ({id: s.id, name: s.name, state: s.stale ? 'stale' : s.state})); } catch { return undefined; } },
  onStart: (c) => { void SYNC?.open(c.channel, c.slug); },
  onEnd: (c) => { void SYNC?.save(c.channel, c.slug, 'claude'); },
});
/** A lead value as Setup writes it (no leading dash: it becomes a --model argument). */
const LEAD_RE = /^((claude|codex|agy|gemini):)?\w[\w.\-[\]]*$/;
/** Is this agent installed and signed in? Checked at most once a minute (the check runs the CLI). */
const agentSeen = new Map<AgentId, {at: number; ok: boolean; label: string; login: string}>();
const agentReady = (id: AgentId) => {
  if (id === 'claude') { const st = claudeNow(); return {ok: !!(st.available && st.signedIn), label: 'Claude', login: 'Setup › Models and accounts › Sign in to Claude'}; }
  const was = agentSeen.get(id);
  if (was && Date.now() - was.at < 60_000) return was;
  const st = agentStatus(id, WS_DIR);
  const now = {at: Date.now(), ok: st.available && st.signedIn !== false, label: st.label, login: st.available ? st.login : `install ${st.label}`};
  agentSeen.set(id, now);
  return now;
};
/** The agent for a job's model value, ready to run, or a 409 the owner can act on. */
const runnerFor = (value: string) => {
  const ref = parseModelRef(value);
  const r = agentReady(ref.agent);
  if (!r.ok) throw new HttpError(409, `${r.label} is not ready on this computer (${r.login}), or pick another model in Setup`);
  const cl = claudeNow();
  const model = ref.agent === 'claude' ? process.env.STUDIO_CLAUDE_MODEL || ref.model : value;
  return {bin: cl.bin ?? claudeBin(WS_DIR), promptsFlag: cl.promptsFlag, binFor: (id: AgentId) => agentBin(id, WS_DIR), ...(model ? {model} : {})};
};
/** The agent for one-off asks (new channel, instructions, names, idea talk): Setup's quick job, else the chat's; read-only. */
const claudeRun = (root?: string) => {
  // An ask that belongs to no channel yet (a new channel, a template by talking) follows the first channel's Setup.
  const at = root ?? channels()[0]?.root;
  const m = at ? (() => { try { return readModels(at); } catch { return undefined; } })() : undefined;
  return runnerFor(m ? m.quick ?? m.chat : 'account');
};
/** Puts `body` under "## How this channel explains" in a CLAUDE.md, replacing what was there. */
const withSection = (md: string, body: string, heading = '## How this channel explains') => {
  body = body.replace(/^#{1,2} /gm, '### ');  // its own headings sit one level under the section
  const i = md.indexOf(heading);
  if (i < 0) return `${md.trimEnd()}\n\n${heading}\n\n${body.trim()}\n`;
  const rest = md.slice(i + heading.length);
  const next = rest.search(/\n## /);
  return `${md.slice(0, i)}${heading}\n\n${body.trim()}\n${next >= 0 ? rest.slice(next) : ''}`;
};
/** The channel has a Remotion project for 3D shots (scenes/, or channel.yaml explainer.scenes): only then the 3D step shows. */
const hasScenes = (root: string, ch: Channel) => {
  try { return /"remotion"\s*:/.test(readFileSync(join(root, (ch as {explainer?: {scenes?: string}}).explainer?.scenes ?? 'scenes', 'package.json'), 'utf8')); } catch { return false; }
};
/**
 * What Claude and the chat note see of a job: its last lines, and for a failure also the first error line and the two
 * after it (a stack or Remotion's message sits above the tail, so "exit 1" alone was all that showed).
 */
const jobTail = (j: {status: string; log: string[]}) => {
  // eslint-disable-next-line no-control-regex
  const log = j.log.map((l) => l.replace(/\x1b\[[0-9;]*m/g, ''));
  const last = log.slice(-4);
  if (j.status !== 'failed') return last.join('\n');
  const i = log.findIndex((l) => /\b(Error|error|ERROR)\b[:!]|Traceback|✗/.test(l));
  const first = i >= 0 && i < log.length - 4 ? log.slice(i, Math.min(i + 3, log.length - 4)) : [];
  return [...first, ...(first.length ? ['…'] : []), ...last].join('\n');
};
/**
 * The audit loop: an audit round ends -> Claude fixes what the auditors agree on and rebuilds (a run block); that build
 * ends -> the next round starts by itself, until the owner's number of loops (plus one last round that only scores).
 * Returns true when it handled the job.
 */
const auditStep = (c: Ctx, j: {id: string; label: string; status: string; log: string[]; code?: number | null}): boolean => {
  const f = files(c.root, c.ch, c.slug), lf = at(c.root, f.auditLoop);
  const l = readJson(lf) as AuditLoop | undefined;
  if (!l || l.phase === 'done' || l.phase === 'stopped') return false;
  const tail = jobTail(j);
  if (/^Audit round \d+$/.test(j.label)) {
    if (j.status !== 'done') {
      writeJson(lf, {...readJson(lf), phase: 'stopped'});
      if (j.status === 'stopped') { chat.note(c, `You stopped the audit loop at round ${l.round}.`); return true; }
      chat.queue(c, `The studio's job failed: ${j.label} (exit ${j.code}).\n${tail}\nThe audit loop stopped. In one or two sentences, say what went wrong and what the owner can do. Wait for them.`);
      return true;
    }
    const cur = readJson(lf) as AuditLoop;
    const r = cur.rounds.find((x) => x.round === l.round);
    const trend = cur.rounds.map((x) => x.overall ?? '?').join(' → ');
    if (l.round > l.loops) {
      const picksF = at(c.root, f.picks), picks = readJson(picksF) ?? {};
      picks.audit = {title: `${l.loops} audit loop${l.loops > 1 ? 's' : ''}: ${trend}`, at: new Date().toISOString()};
      writeJson(picksF, picks);
      writeJson(lf, {...cur, phase: 'done'});
      chat.queue(c, `The studio finished: ${j.label}, the last one (it only scores the final video).\n${tail}\nThe audit loop is done. Overall scores by round (median of the panel): ${trend}. Reports: videos/${c.slug}/audit/round-N/. Show the owner the final video (a show block), the scores per round in a short table, what changed in each loop, and anything the auditors still name that you did not fix and why. The fixes made a new build, so end with a review pick ("approve as is" with "approve": true, and any fix you would still make); Publish comes after it.`);
      return true;
    }
    writeJson(lf, {...cur, phase: 'fixing'});
    chat.queue(c, `The studio finished: ${j.label} (loop ${l.round} of ${l.loops}).\n${tail}\nRead every report in videos/${c.slug}/audit/round-${l.round}/ (report-a.md …; summary.json has the panel's medians${r?.overall !== undefined ? `, overall ${r.overall}` : ''}). Fix what at least two auditors name, high severity first; something only one names, fix only if you agree on looking at the frames. Do not ask the owner: this loop is theirs already. Write what you change and what you leave (and why) to videos/${c.slug}/audit/round-${l.round}/fixes.md (a short list), make the changes (shots.json, images with a run block for images if needed), then end with a run block {"tool": "build"}. The next audit round starts by itself when the build ends.`);
    return true;
  }
  if (j.label === 'Build the video' && l.phase === 'fixing') {
    if (j.status !== 'done') return false;
    const next = l.round + 1;
    writeJson(lf, {...l, round: next, phase: 'auditing'});
    const job = tools.start({...c, label: `Audit round ${next}`, args: ['explainer', 'audit', c.slug, '--round', String(next)]});
    chat.note(c, `The fixed video is built. ${next > l.loops ? 'Last audit round: it scores the final video' : `Audit loop ${next} of ${l.loops}`}: the auditors are looking (job ${job.id}).`, job.id);
    return true;
  }
  return false;
};

/** When a tool the owner started finishes, Claude hears about it and carries on (voice made → images, upload done → Shorts). */
const tools = new Tools({platform: PLATFORM, onDone: (j, root, ch) => {
  const id = channels().find((c) => c.root === root)?.id;
  if (id && SYNC) void SYNC.save(id, j.slug === CHANNEL_JOBS ? undefined : j.slug, 'tool');
  if (!id || j.slug === CHANNEL_JOBS) return;
  const c: Ctx = {channel: id, root, ch, slug: j.slug};
  if (auditStep(c, j)) return;
  // A repainted image: the stills of the shots that use it are made again for the board.
  if (j.status === 'done' && j.label.startsWith('Repaint ')) {
    const img = j.label.slice(8);
    const ids = (readJson(at(root, files(root, ch, j.slug).shots))?.shots ?? []).filter((s: {image?: string; reveal?: {image: string}}) => s.image === img || s.reveal?.image === img).map((s: {id: string}) => s.id);
    try { if (ids.length) previewsFor(c, ids); } catch { /* the board shows the old still */ }
  }
  // Painted: stills for the board, then the owner reviews before anything is built.
  if (j.status === 'done' && /^(Paint (the images|images )|Render (3D )?scenes)/.test(j.label)) { try { previewsFor(c); } catch { /* none */ } }
  const tail = jobTail(j);
  const msg = j.status === 'done' ? `The studio finished: ${j.label}.\n${tail}` : j.status === 'stopped' ? `You stopped: ${j.label}.` : `The studio's job failed: ${j.label} (exit ${j.code}).\n${tail}`;
  // Only steps of the video's own flow wake Claude; a panel's check or dry run, or a job you stopped, just leaves a note.
  const quiet = QUIET.delete(j.id) || j.status === 'stopped';
  const job = j.status === 'done' ? undefined : j.id;
  if (quiet) { chat.note(c, msg, job); return; }
  try {
    // A failed step holds the flow: the next step (look, images) needs what this one should have made.
    const next = j.status === 'done' && /^(Full|Draft) voice$/.test(j.label)
      ? 'Let the owner hear it before anything else: a show block with voice/voice.mp3 (kind audio), then a pick: keep this voice and go on to the look, or try another voice. Wait for their pick.'
      : j.status === 'done' && j.label === 'Make music'
      ? 'Let the owner hear it: a show block with the new track (music.json file, as ../../<file>, kind audio), then a pick: keep it, or another track. Wait for their pick.'
      : j.status === 'done' && /^Set up the .* (format|style)$/.test(j.label)
      ? 'Read the video\'s style.md and format.md now and follow them from here on (they win over the general steps where they differ). Then carry on with the next step on the rail.'
      : j.status === 'done' && j.label === 'Preview the opening'
      ? 'Look at it yourself first (a few frames: do they match the words, can a phone read them, does something move) and fix what is clearly wrong. Then let the owner see it: a show block with the draft (../../out/<slug>/<lang>/<slug>-<lang>-opening.mp4, kind video), then a pick (step "opening"): go on with the rest (recommended when it is good), or what to change (the look, the pace, the first words). Wait for their pick.'
      : j.status === 'done' && /^Paint (the images|images )/.test(j.label)
      ? 'Look at the new images yourself first; repaint any that is clearly wrong (move it into images/.old/, then a run block images with only that shot). Then say in one or two lines that the images are ready on the Images board (the Images step in the rail: every shot in order with its layers) and wait: the owner approves them there, or asks for changes. Do not build before they approve.'
      : j.status === 'done' && /^Render (3D )?scenes/.test(j.label)
      ? 'Let the owner see each rendered scene before the build: a show block with a frame from the middle of each (videos/<slug>/scenes/<id>/, kind image; the Images board also shows them in place), then a pick (step "scenes"): keep them, or what to change. Wait for their pick.'
      : j.status === 'done' ? 'Carry on.'
      : 'Stop here: do not start the next step and do not work around it. In one or two sentences, say what went wrong and what the owner can do (fix the cause, then press Retry on this message). Wait for them.';
    // While Claude answers, the report waits in the queue and goes when the answer ends.
    const s = chat.queue(c, `${msg}\n${next}`);
    const mine = job && [...s.messages].reverse().find((m) => m.role === 'you' && m.text.startsWith(msg));
    if (mine) chat.patch(c, mine.id, (m) => { m.job = job; });
  } catch { chat.note(c, msg, job); }
}});

const send = (res: ServerResponse, code: number, body: unknown, type = 'application/json') => {
  res.writeHead(code, {'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff'});
  res.end(type === 'application/json' ? JSON.stringify(body) : (body as string));
};
const readBody = async (req: IncomingMessage) => {
  let s = '';
  for await (const c of req) { s += c; if (s.length > 1e6) throw new HttpError(413, 'body too large'); }
  if (!s) return {};
  let v: unknown;
  try { v = JSON.parse(s); } catch { throw new HttpError(400, 'the request body is not valid JSON'); }
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new HttpError(400, 'the request body must be a JSON object');
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return v as any;
};
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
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

const SLUG = /^[a-z0-9][a-z0-9-]*$/;
/** A template names only what the libraries have: a wrong name is caught when it is saved, not when a video starts. */
const checkChoices = (text: string) => { const bad = choiceProblems(readChoices(text), platformLibrary(PLATFORM)); if (bad.length) throw new HttpError(400, bad.join('; ')); };
/** A template without pictures of its own shows its style's poster. */
const withPoster = <T extends TemplateSummary>(t: T): T => {
  const file = t.previews.length || !t.choices.style ? undefined : styleSpecs().get(styleIdOf(t.choices.style))?.preview?.poster;
  return file ? {...t, poster: {style: styleIdOf(t.choices.style!), file}} : t;
};
/** A video's copy of its template, if it has one. */
const templateText = (vdir: string) => { try { return readFileSync(join(vdir, TEMPLATE_FILE), 'utf8'); } catch { return undefined; } };
/** Sets up what a video's template decides (format, style, no music), in one job so they never race. */
const applyTemplate = (c: Ctx) => tools.start({...c, label: "Set up the template's format and style", args: ['explainer', 'template', c.slug, '--apply']});
const styleSpecs = () => new Map(loadStylesLenient(PLATFORM).styles.filter((x) => !x.problems.length).map((x) => [x.id, x.spec]));
/** The Shots step's style picks for a video; `changes` shows what they would do before anything is written. */
const shotStyles = (c: Ctx, changes?: ShotStyleChanges) => {
  const f = files(c.root, c.ch, c.slug), list = readJson(at(c.root, f.shots));
  if (!Array.isArray(list?.shots) || !list.shots.length) throw new HttpError(409, 'this video has no shot list yet');
  const styles = styleSpecs();
  // A video from before styles existed names its style in format.json.
  const old = readJson(at(c.root, f.format))?.id as string | undefined;
  const base = (readJson(at(c.root, f.style))?.id as string | undefined) ?? (old && styles.has(styleIdOf(old)) ? old : undefined);
  if (!base) throw new HttpError(409, 'this video has no style yet: pick one with the lead first');
  let r: ReturnType<typeof applyShotStyles>;
  try { r = applyShotStyles(list.shots, base, changes ?? {}, styles); } catch (e) { throw new HttpError(400, (e as Error).message); }
  const fmt = readJson(at(c.root, f.format)) ?? undefined, times = (readJson(at(c.root, f.times)) ?? []) as [string, number, number][];
  return {view: shotStylesView({shots: r.shots as never, base, styles: [...styles.values()], channel: stylesFor(c.ch.explainer.style, templateText(at(c.root, files(c.root, c.ch, c.slug).dir))), noKit: kitMissing(scenesDir(c.root, c.ch)), ...(fmt?.guests ? {format: fmt} : {}), times: new Map(times.map(([id, a, b]) => [id, [a, b] as const]))}),
    base, styles, changed: r.changed, file: at(c.root, f.shots), list: {...list, shots: r.shots}};
};
/** A style as the gallery lists it (StyleSummary in api-types). */
const styleSummary = (e: {id: string; spec: Style; problems: string[]}, a?: StyleAudit) => ({
  id: e.id, title: e.spec.title, summary: e.spec.summary, ...(e.spec.family ? {family: e.spec.family} : {}), bestFor: e.spec.bestFor, needs: e.spec.needs, uses: e.spec.uses,
  render: e.spec.render, palette: Object.values(e.spec.palette ?? {}).slice(0, 6), signatures: e.spec.signatures.map((x) => ({id: x.id, fits: x.fits})),
  ...(e.spec.preview ? {preview: e.spec.preview} : {}), problems: e.problems,
  ...(a ? {audit: {score: a.score, files: a.files, status: a.status, ...(a.look !== undefined ? {look: a.look} : {}), ...(topFixes(a, 1)[0] ? {top: topFixes(a, 1)[0].fix} : {})}} : {}),
});
/** Jobs a channel panel starts (no video): kept under this name in out/studio/jobs/. */
const CHANNEL_JOBS = '_channel';
// A job on a video takes its lease first (the push after it needs it).
if (SYNC) {
  const start = tools.start.bind(tools); tools.start = (o, resumes) => { if (o.slug !== CHANNEL_JOBS) void SYNC.open(o.channel, o.slug); return start(o, resumes); };
  storeBusy = (id, slug) => {
    const c = channels().find((x) => x.id === id);
    if (!c) return false;
    const ch = loadChannelAt(c.root);
    return chat.busy({channel: id, root: c.root, ch, slug}) || tools.list(c.root, ch, slug).some((j) => j.status === 'running' || j.status === 'queued');
  };
}
/** Push what is open and give the leases back before the process ends (at most 15 s: launchd waits 20). */
const closeStore = () => (SYNC ? Promise.race([SYNC.close(), new Promise((r) => setTimeout(r, 15_000))]) : Promise.resolve());
/** Jobs started from a module panel: when they end Claude gets a note, not a turn (a dry run should not spend plan quota). */
const QUIET = new Set<string>();
const files = (root: string, ch: Channel, slug: string) => {
  if (!SLUG.test(slug)) throw new HttpError(400, 'bad slug');
  return explainerFiles(ch.paths.videos, ch.paths.out, slug, ch.baseLanguage);
};
const at = (root: string, rel: string) => join(root, rel);
const mtime = (f: string) => { try { return statSync(f).mtimeMs; } catch { return 0; } };
const readJson = (f: string): any => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return undefined; } };

/** The voice to make the full voice with again: the owner's pick, else the voice the last full voice used. */
const pickedVoice = (root: string, f: ReturnType<typeof files>) => {
  const p = readJson(at(root, f.picks))?.voice, made = readJson(at(root, f.voiceJson));
  const id = p?.voice ?? made?.voice;
  if (id === DRAFT_VOICE || (typeof id === 'string' && id.startsWith('draft:'))) return {name: 'Free draft voice (this Mac)', id: DRAFT_VOICE};
  return typeof id === 'string' && /^[A-Za-z0-9]{10,40}$/.test(id) ? {name: String(p?.title ?? 'the same voice'), id} : undefined;
};
const FULL = 60_000;
/** The free draft voice is for testing: a video or Short spoken by it must not reach YouTube by a stray click. */
const uploadBlocked = (root: string, f: ReturnType<typeof files>) => {
  const v = readJson(at(root, f.voiceJson))?.voice;
  return v === DRAFT_VOICE || (typeof v === 'string' && v.startsWith('draft:')) ? 'Spoken by the free draft voice, which is for testing. Make the full voice and build again, then upload.' : undefined;
};
/** The Voice pick's free option: the Mac's own voice (vp explainer voice --draft), for testing only. */
const DRAFT_VOICE = 'mac-draft';
/** The long steps the studio runs as jobs: the owner's buttons and Claude's run blocks. */
const runsOf = (slug: string, only?: string, note?: string): Record<RunTool, {label: string; args: string[]}> => ({
  build: {label: 'Build the video', args: ['explainer', 'build', slug]},
  draft: {label: 'Build a draft', args: ['explainer', 'build', slug, '--draft']},
  images: {label: only ? `Paint images ${only}` : 'Paint the images', args: ['explainer', 'images', slug, ...(only ? ['--only', only] : [])]},
  shorts: {label: 'Cut the Shorts', args: ['explainer', 'shorts', slug, ...(only ? ['--only', only] : [])]},
  sheet: {label: 'Contact sheet', args: ['explainer', 'sheet', slug]},
  scenes: {label: only ? `Render scenes ${only}` : 'Render scenes', args: ['explainer', 'scenes', slug, ...(only ? ['--only', only] : [])]},
  opening: {label: 'Preview the opening', args: ['explainer', 'opening', slug]},
  'end-card': {label: 'Add the end card', args: ['explainer', 'end-card', slug]},
  harness: {label: `${only ? only[0].toUpperCase() + only.slice(1) : 'A step'} via the harness`, args: ['harness-step', only ?? '', slug, ...(note ? ['--note', note] : [])]},
});
/**
 * The image review board: shots in order; each with its painted picture (and reveal), a 3D scene's first frame, and the
 * photos its overlay functions in overlays.py name (any quoted word that is a file's name under photos/ or images/).
 */
const imagesBoard = (c: Ctx): ImagesBoard => {
  const f = files(c.root, c.ch, c.slug), vdir = at(c.root, f.dir);
  const shots: {id: string; line: string; picture?: string; image?: string; reveal?: {image: string}; scene?: string; overlay?: string | string[]}[] = readJson(at(c.root, f.shots))?.shots ?? [];
  const jobs = tools.list(c.root, c.ch, c.slug);
  const files_ = (d: string): string[] => { try { return readdirSync(join(vdir, d), {recursive: true, encoding: 'utf8'}).filter((x) => /\.(png|jpe?g|webp)$/i.test(x) && !x.split(/[\\/]/).some((p) => p.startsWith('.'))).map((x) => `${d}/${x.replace(/\\/g, '/')}`); } catch { return []; } };
  const byStem = new Map<string, string>();
  for (const p of [...files_('photos'), ...files_('images')]) { const stem = basename(p).replace(/\.[^.]+$/, ''); if (!byStem.has(stem)) byStem.set(stem, p); }
  const old = files_('images/.old').concat((() => { try { return readdirSync(join(vdir, 'images', '.old')).map((x) => `images/.old/${x}`); } catch { return []; } })());
  let src = '';
  try { src = readFileSync(join(vdir, 'overlays.py'), 'utf8'); } catch { /* none */ }
  const body = (fn: string) => { const m = src.match(new RegExp(`^def ${fn}\\b[\\s\\S]*?(?=^\\S)`, 'm')) ?? src.match(new RegExp(`^def ${fn}\\b.*$`, 'm')); return m?.[0] ?? ''; };
  const users = new Map<string, string[]>();
  for (const s of shots) for (const p of [s.image, s.reveal?.image]) if (p) users.set(p, [...(users.get(p) ?? []), s.id]);
  const firstFrame = (id: string) => { const d = `scenes/${id}`; try { const x = readdirSync(join(vdir, d)).filter((y) => y.endsWith('.png')).sort(); return x.length ? `${f.dir}/${d}/${x[Math.floor(x.length / 2)]}` : undefined; } catch { return undefined; } };
  const painted = (p?: string) => !!p && p !== 'grid' && !p.startsWith('#');
  const layer = (kind: 'picture' | 'reveal', p: string, id: string): BoardLayer => {
    const stem = basename(p).replace(/\.[^.]+$/, '');
    const j = [...jobs].reverse().find((x) => x.label === `Repaint ${p}`);
    return {kind, image: p, label: kind === 'picture' ? 'Picture' : 'Reveal (dissolves in)', paintable: true, ...(existsSync(join(vdir, p)) ? {path: `${f.dir}/${p}`} : {}),
      ...((users.get(p) ?? []).length > 1 ? {alsoIn: users.get(p)!.filter((x) => x !== id)} : {}),
      ...(old.some((o) => basename(o).startsWith(`${stem}-`)) ? {earlier: [...new Set(old.filter((o) => basename(o).startsWith(`${stem}-`)))].sort().reverse().map((o) => `${f.dir}/${o}`)} : {}),
      ...(j ? {job: {id: j.id, status: j.status}} : {})};
  };
  const board = shots.map((s, i): BoardShot => {
    const layers: BoardLayer[] = [];
    if (painted(s.image)) layers.push(layer('picture', s.image!, s.id));
    if (s.reveal && painted(s.reveal.image)) layers.push(layer('reveal', s.reveal.image, s.id));
    const scenes = [s.scene, ...[s.overlay ?? []].flat().filter((o) => o.startsWith('scene_')).map((o) => o.slice(6).replace(/_/g, '-'))].filter((x): x is string => !!x);
    for (const id of [...new Set(scenes)]) { const fr = firstFrame(id) ?? firstFrame(id.replace(/-/g, '_')); layers.push({kind: 'scene', label: `3D scene ${id}`, paintable: false, ...(fr ? {path: fr} : {})}); }
    const named = new Set<string>();
    for (const o of [s.overlay ?? []].flat()) for (const m of body(o).matchAll(/['"]([\w.-]{2,60})['"]/g)) if (byStem.has(m[1]) && !named.has(m[1])) { named.add(m[1]); layers.push({kind: 'photo', label: m[1], paintable: false, path: `${f.dir}/${byStem.get(m[1])}`}); }
    const pv = `${f.previews}/${s.id}.jpg`;
    return {id: s.id, n: i + 1, line: s.line, ...(s.picture ? {picture: s.picture} : {}), ...(existsSync(at(c.root, pv)) ? {preview: pv} : {}), layers};
  });
  const all = board.flatMap((b) => b.layers.filter((l) => l.paintable));
  const pj = [...jobs].reverse().find((x) => x.label === 'Shot previews');
  return {approved: !!readJson(at(c.root, f.picks))?.images, ready: all.length > 0 && all.every((l) => l.path), ...(pj ? {previews: {id: pj.id, status: pj.status}} : {}), shots: board};
};
const previewsFor = (c: Ctx, only?: string[]) => { const j = tools.start({...c, label: 'Shot previews', args: ['explainer', 'previews', c.slug, ...(only?.length ? ['--only', only.join(',')] : [])]}); QUIET.add(j.id); return j; };

const firstChars = (p: string, n: number) => { try { const t = readFileSync(p, 'utf8').trim(); return t.length > n ? `${t.slice(0, n).trimEnd()}…` : t; } catch { return undefined; } };
const stepDetail = (root: string, ch: Channel, slug: string, id: string): StepDetail => {
  const f = files(root, ch, slug);
  const s = railOf(root, ch, slug).find((x) => x.id === id);
  if (!s) throw new HttpError(404, 'no such step');
  const name = (x: string) => CHAT_STEPS.find((y) => y.id === x)?.name ?? x;
  const shown = (x: string) => x !== 'scenes' || hasScenes(root, ch);
  const ex = (p: string) => existsSync(at(root, p));
  const shots: {line?: string; image?: string}[] = readJson(at(root, f.shots))?.shots ?? [];
  const look = readJson(at(root, f.look));
  const made = readJson(at(root, f.voiceJson));
  const d: StepDetail = {id, name: s.name, versions: readJson(at(root, `${f.dir}/picks-history.json`))?.[id] ?? [],
    from: STEP_FROM[id].filter(shown).map(name), feeds: Object.entries(STEP_FROM).filter(([k, v]) => v.includes(id) && shown(k)).map(([k]) => name(k)), redoes: downstreamOf(id, {scenes: hasScenes(root, ch)}).map(name)};
  const picked = readJson(at(root, f.picks))?.[id]?.title;
  const say = (t?: string) => { if (t) d.text = d.text ? `${d.text}\n\n${t}` : t; };
  if (picked) d.picked = picked;
  if (s.detail && s.stale) say(s.detail);
  if (id === 'topic') say(firstChars(at(root, f.brief), FULL));
  if (id === 'facts') say(firstChars(at(root, f.facts), FULL));
  if (id === 'hook') say(firstChars(at(root, f.hook), FULL));
  if (id === 'story') say(firstChars(at(root, f.story), FULL));
  if (id === 'shots' && shots.length) say(`**${shots.length} shots**\n\n${shots.map((x, k) => `${k + 1}. ${(x.line ?? '').replace(/\s+/g, ' ')}${x.image ? ` _(${x.image.replace(/^images\//, '')})_` : ''}`).join('\n')}`);
  if (id === 'voice' && ex(f.voice)) { d.audio = f.voice; if (made?.chars) say(`Made for ${made.chars.toLocaleString('en')} characters of script.`); }
  if (id === 'look' && look?.style && ex(`${f.dir}/${look.style}`)) d.image = `${f.dir}/${look.style}`;
  if (id === 'images') d.images = [...new Set(shots.map((x) => x.image).filter((x): x is string => !!x && ex(`${f.dir}/${x}`)))].map((x) => `${f.dir}/${x}`);
  if ((id === 'build' || id === 'review') && (ex(f.video) || ex(f.draft))) d.video = ex(f.video) ? f.video : f.draft;
  if (id === 'music' && ex(f.music)) {
    const mj = readJson(at(root, f.music));
    if (mj?.file && existsSync(at(root, mj.file))) d.audio = mj.file;
    say([mj?.title && `**${mj.title}**`, mj?.source && `From: ${mj.source}${mj.url ? ` (${mj.url})` : ''}`, mj?.licence && `Licence: ${mj.licence}`, mj?.credit && `Credit in the description: ${mj.credit}`].filter(Boolean).join('\n\n'));
  }
  if (id === 'audit' && ex(f.auditLoop)) {
    const l = readJson(at(root, f.auditLoop)) as AuditLoop | undefined;
    if (l?.rounds.length) {
      const keys = [...new Set(l.rounds.flatMap((r) => Object.keys(r.scores)))].filter((k) => k !== 'overall');
      say([`${l.loops} loop${l.loops > 1 ? 's' : ''} asked · ${auditLine(l, false)}`,
        `| | ${l.rounds.map((r) => `Round ${r.round}`).join(' | ')} |\n|---|${l.rounds.map(() => '---').join('|')}|\n| **overall** | ${l.rounds.map((r) => r.overall ?? '–').join(' | ')} |\n${keys.map((k) => `| ${k} | ${l.rounds.map((r) => r.scores[k] ?? '–').join(' | ')} |`).join('\n')}`,
        ...l.rounds.flatMap((r) => r.reports.slice(0, 1).map((p) => `**Round ${r.round}, auditor A:**\n\n${firstChars(at(root, `${f.dir}/${p}`), 6000) ?? ''}`))].join('\n\n'));
    } else if (l) say(auditLine(l, false));
    if (l?.rounds.length) d.rounds = l.rounds.map((r) => ({round: r.round, ...(ex(f.auditVideo(r.round)) ? {video: f.auditVideo(r.round)} : {}), ...(r.overall !== undefined ? {overall: r.overall} : {}),
      ...(firstChars(at(root, `${f.dir}/audit/round-${r.round}/fixes.md`), 4000) ? {fixes: firstChars(at(root, `${f.dir}/audit/round-${r.round}/fixes.md`), 4000)} : {}), ...(r.round > l.loops ? {last: true} : {})}));
  }
  if (id === 'publish') say(firstChars(at(root, f.pack), FULL));
  if (id === 'shorts') {
    const cuts: {id: string; from?: number | string; to?: number | string; hook?: string; focus?: string}[] = readJson(at(root, f.cuts))?.cuts ?? [];
    if (cuts.length) say(`**${cuts.length} Shorts**\n\n${cuts.map((x) => `- **${x.id}** ${x.from ?? ''}${x.to != null ? `–${x.to}` : ''}${x.hook ? `: ${x.hook}` : ''}${x.focus ? ` (${x.focus})` : ''}`).join('\n')}`);
    d.videos = cuts.map((x) => f.short(String(x.id))).filter(ex);
  }
  if (!d.text && !d.audio && !d.image && !d.video && !d.images?.length && !d.videos?.length) say(s.state === 'done' ? (s.detail ?? 'Done') : 'Not made yet.');
  return d;
};
/**
 * Archiving moves the renders (3D frames, the video) to the drive, and deleting frames touches their folders: read from
 * the files, 3D and Build would turn "not done" or "out of date" while the archive runs and after. So the rail keeps
 * what those two steps showed when the archive started (rail-before-archive.json), or, without that, shows them done.
 */
const RAIL_SNAP = 'rail-before-archive.json';
const RENDERS = new Set(['scenes', 'build']);
const moving = (root: string, ch: Channel, slug: string) => !!archiveNote(root, ch.paths.videos, slug)
  || tools.list(root, ch, slug).some((j) => (j.status === 'running' || j.status === 'queued') && /^(Archive|Bring back)/.test(j.label));
const keepRenders = (root: string, ch: Channel, slug: string, live: StepView[]): StepView[] => {
  if (!moving(root, ch, slug)) return live;
  const snap: StepView[] | undefined = readJson(join(root, ch.paths.videos, slug, RAIL_SNAP))?.steps;
  return live.map((s) => {
    if (!RENDERS.has(s.id) || (s.state === 'done' && !s.stale)) return s;
    const was = snap?.find((x) => x.id === s.id);
    if (was) return was;
    const {stale: _, ...rest} = s;
    return {...rest, state: 'done', detail: 'Renders are on the drive'};
  });
};
const railOf = (root: string, ch: Channel, slug: string) => {
  const f = files(root, ch, slug);
  const read = (k: RailFile) => { try { return readFileSync(at(root, f[k]), 'utf8'); } catch { return undefined; } };
  return keepRenders(root, ch, slug, stepViews(f, (p) => existsSync(at(root, p)), read, (p) => mtime(at(root, p)), {scenes: hasScenes(root, ch)}));
};
const videoView = (channel: string, root: string, ch: Channel, slug: string): VideoView => {
  const f = files(root, ch, slug);
  if (!existsSync(at(root, f.dir))) throw new HttpError(404, `no video ${slug}`);
  const c: Ctx = {channel, root, ch, slug};
  const read = (k: RailFile) => { try { return readFileSync(at(root, f[k]), 'utf8'); } catch { return undefined; } };
  const rec = existsSync(at(root, f.record)) ? readRecord(at(root, f.record)).uploads[ch.baseLanguage] : undefined;
  const cuts: {id: string; title?: string; from: number; to: number; uploaded?: string}[] = readJson(at(root, f.cuts))?.cuts ?? [];
  const chatState = chat.view(c);
  const dropped = readDropped(at(root, f.dir)), markedDone = readDone(at(root, f.dir));
  return {
    ...(dropped ? {dropped} : {}), ...(markedDone ? {markedDone} : {}),
    ...(uploadBlocked(root, f) ? {uploadBlocked: uploadBlocked(root, f)} : {}),
    ...(() => { const v = pickedVoice(root, f); return v && existsSync(at(root, f.shots)) ? {voice: v} : {}; })(),
    slug, title: videoTitle(at(root, f.dir), slug), steps: withRunning(holdAt(railOf(root, ch, slug), chatStepOf(chatState.messages)), tools.list(root, ch, slug)), chat: chatState,
    jobs: tools.list(root, ch, slug), busy: chat.busy(c),
    files: {folder: f.dir, ...(existsSync(at(root, f.video)) ? {video: f.video} : {}), ...(existsSync(at(root, f.draft)) ? {draft: f.draft} : {}),
      ...(existsSync(at(root, f.sheet)) ? {sheet: f.sheet} : {}), ...(existsSync(at(root, f.captions)) ? {captions: f.captions} : {})},
    ...(rec?.videoId ? {youtube: {videoId: rec.videoId, privacy: rec.privacy, publishAt: rec.publishAt, studio: studioUrl(rec.videoId),
      done: ['upload', ...(rec.thumbnail ? ['thumbnail'] : []), ...(Object.keys(rec.captions).length ? ['captions'] : []), ...(Object.keys(rec.playlists).length ? ['playlist'] : [])]}} : {}),
    // Uploaded: the Short's publish record (publish/youtube-short-<id>.json) has a video id; sending: its upload job runs.
    shorts: cuts.map((x) => {
      const id = String(x.id);
      const rec = readJson(join(root, ch.paths.videos, slug, 'publish', `youtube-short-${id}.json`));
      const vid = (Object.values(rec?.uploads ?? {}) as {videoId?: string}[]).find((u) => u.videoId)?.videoId;
      const job = tools.list(root, ch, slug).find((j) => j.label === `Upload Short ${id}` && (j.status === 'running' || j.status === 'queued'));
      return {id, title: x.title ?? `Short ${id}`, from: x.from, to: x.to, ...(existsSync(at(root, f.short(id))) ? {file: f.short(id)} : {}),
        ...(vid ? {uploaded: vid, url: `https://studio.youtube.com/video/${vid}/edit`} : x.uploaded ? {uploaded: x.uploaded} : {}), ...(job ? {sending: true} : {})};
    }),
    updated: Math.max(mtime(at(root, f.dir)), ...chatState.messages.slice(-1).map((m) => Date.parse(m.at))),
  };
};
/** Setup › Storage. Sizes walk each video folder (a few hundred ms for 40k frames), so only on this request. */
const storageView = () => {
  const a = readStudioConfig().archive;
  const videos = channels().flatMap((c) => { try { const ch = loadChannelAt(c.root); return listVideos(c.root, ch).map((slug) => {
    const p = planArchive(c.root, {videos: ch.paths.videos, out: ch.paths.out}, slug), n = archiveNote(c.root, ch.paths.videos, slug), v = videoSummary(c.id, c.root, ch, slug);
    const running = tools.list(c.root, ch, slug).find((j) => (j.status === 'running' || j.status === 'queued') && /^(Archive|Bring back)/.test(j.label));
    return {channel: c.id, channelName: ch.name, slug, title: v.title, published: !!v.published, busy: v.busy, here: p.moveBytes, ...(n ? {archived: n} : {}), ...(running ? {job: running.label} : {})};
  }); } catch { return []; } }).sort((x, y) => y.here - x.here);
  return {archive: a ? {...a, present: existsSync(a.dir), ...(existsSync(a.dir) ? {space: freeSpace(a.dir)} : {})} : null, drives: drives(), here: freeSpace(WS_DIR), videos};
};
/** Archive or bring back, as a job in the video's "Running for you" lane. */
const archiveJob = (channel: string, root: string, ch: Channel, slug: string, restore: boolean) => {
  const c: Ctx = {channel, root, ch, slug};
  if (chat.busy(c)) throw new HttpError(409, 'The lead is working on this video: archive it when that is done');
  const other = tools.list(root, ch, slug).find((j) => j.status === 'running' || j.status === 'queued');
  if (other) throw new HttpError(409, `wait until "${other.label}" finishes`);
  if (!restore && !readStudioConfig().archive) throw new HttpError(400, 'pick where archives go first: Setup › Storage');
  if (!restore) writeFileSync(join(root, ch.paths.videos, slug, RAIL_SNAP), `${JSON.stringify({at: new Date().toISOString(), steps: railOf(root, ch, slug)}, null, 1)}\n`);
  return tools.start({channel, root, ch, slug, label: restore ? 'Bring back from the drive' : 'Archive to the drive', args: restore ? ['archive', 'restore', slug] : ['archive', slug]});
};
// Published videos go to the drive by themselves when that is switched on (one at a time, every 15 minutes).
setInterval(() => {
  const a = readStudioConfig().archive;
  if (!a?.auto || !existsSync(a.dir)) return;
  for (const c of channels()) {
    try {
      const ch = loadChannelAt(c.root);
      for (const slug of listVideos(c.root, ch)) {
        if (archiveNote(c.root, ch.paths.videos, slug) || !videoSummary(c.id, c.root, ch, slug).published) continue;
        if (planArchive(c.root, {videos: ch.paths.videos, out: ch.paths.out}, slug).moveBytes < 100e6) continue;
        try { archiveJob(c.id, c.root, ch, slug, false); return; } catch { /* busy: next time */ }
      }
    } catch { /* a broken channel */ }
  }
}, 15 * 60e3).unref();
/** A video's line on Home. What its files say is remembered until they change; what runs now is asked each time. */
const summaries = new FileMemo<Omit<VideoSummary, 'busy' | 'job'>>();
const videoSummary = (channel: string, root: string, ch: Channel, slug: string): VideoSummary => {
  const f = files(root, ch, slug), c: Ctx = {channel, root, ch, slug};
  const looksAt = [f.dir, `${f.dir}/video.json`, `${f.dir}/archived.json`, `${f.dir}/images`, `${f.dir}/scenes`, `${f.dir}/publish`, dirname(f.video), 'channel.yaml',
    `${ch.paths.out}/studio/chat/${slug}.json`, ...Object.values(f).filter((x): x is string => typeof x === 'string')].map((p) => at(root, p));
  const job = tools.liveJob(root, slug), busy = chat.busy(c);
  return {...summaries.get(`${root}|${slug}`, looksAt, () => fileSummary(c)), busy: busy || !!job, ...(job ? {job} : busy ? {job: 'The lead is working'} : {})};
};
const fileSummary = (c: Ctx): Omit<VideoSummary, 'busy' | 'job'> => {
  const {root, ch, slug} = c, f = files(root, ch, slug), dir = at(root, f.dir);
  const last = [...chat.get(c).messages].reverse().find((m) => m.role === 'claude');
  const waiting = !!last && last.status === 'done' && !!last.blocks?.some((b) => b.kind === 'pick' && !b.picked);
  const now = railOf(root, ch, slug).find((x) => x.state === 'now');
  const rec = existsSync(at(root, f.record)) ? readRecord(at(root, f.record)).uploads[ch.baseLanguage] : undefined;
  const vs = readVideoSeries(dir);
  const sr = vs.series ? (() => { try { return readSeries(root, vs.series!); } catch { return null; } })() : null;
  const dropped = readDropped(dir), owner = readDone(dir), template = videoTemplate(dir);
  const done = rec?.videoId ? {by: 'published' as const, ...(rec.uploadedAt ? {at: rec.uploadedAt} : {})} : owner ? {by: 'owner' as const, at: owner.at} : undefined;
  return {
    slug, title: videoTitle(dir, slug), waiting, updated: Math.max(mtime(dir), last ? Date.parse(last.at) : 0),
    ...(dropped ? {dropped} : {}), ...(done ? {done} : {}), ...(now ? {now: now.name} : {}), ...(rec?.videoId ? {published: true} : {}),
    ...(sr ? {series: {id: sr.id, title: sr.title, ...(vs.episode ? {episode: vs.episode} : {})}} : {}),
    ...(archiveNote(root, ch.paths.videos, slug) ? {archived: true} : {}), ...(template ? {template} : {}),
  };
};

/** Say a cap at the click, before the pick is recorded or a job starts (the command checks again). */
const withinCaps = (c: Ctx, what: string, credits: number, slug = c.slug) => {
  const why = paidProblems(c.ch, at(c.root, c.ch.paths.ledger), {provider: 'elevenlabs', credits, slug});
  if (why.length) throw new HttpError(409, `${what} was not started, nothing was charged: ${why.join('; ')}`);
};
/** Credits the full voice of this video needs: its lines with their cues, on its voice model. */
const fullVoiceCredits = (c: Ctx) => {
  const f = files(c.root, c.ch, c.slug), shots = (readJson(at(c.root, f.shots))?.shots ?? []) as {line?: string; cue?: string}[];
  return voiceCredits(shots.map((x) => (x.cue ? `${x.cue} ` : '') + String(x.line ?? '').trim()).join(' ').length, readJson(at(c.root, `${f.dir}/video.json`))?.voice?.model ?? 'eleven_multilingual_v2');
};

/** The owner picked an option: record it, run the paid part the pick allows, and tell Claude. */
const pick = (c: Ctx, msgId: string, blockIndex: number, optionId: string) => {
  const s = chat.get(c);
  const m = s.messages.find((x) => x.id === msgId);
  const b = m?.blocks?.[blockIndex];
  if (!m || !b || b.kind !== 'pick') throw new HttpError(404, 'no such pick');
  if (b.picked) throw new HttpError(409, 'already picked');
  // Only the latest card for a step is live: an older one (an earlier voice card, say) cannot start paid work again.
  const later = s.messages.slice(s.messages.indexOf(m) + 1);
  if (b.step && later.some((x) => x.blocks?.some((y) => y.kind === 'pick' && y.step === b.step))) throw new HttpError(409, 'a newer card replaced this one: pick there');
  if (later.some((x) => x.round)) throw new HttpError(409, 'the video went back to an earlier step after this card: pick on the newer one');
  const o = b.options.find((x) => x.id === optionId);
  if (!o) throw new HttpError(404, 'no such option');
  if (o.voice && o.voice !== DRAFT_VOICE) withinCaps(c, 'The full voice', fullVoiceCredits(c));
  if (o.music) withinCaps(c, 'The track', musicCredits(180));
  if (o.sample) withinCaps(c, 'The samples', voiceCredits(o.sample.text.length, 'eleven_multilingual_v2') * o.sample.voices.length, 'audition');
  // Several cards in one answer: each pick is recorded at once; while Claude answers an earlier one, it joins that answer.
  const f = files(c.root, c.ch, c.slug);
  const picksF = at(c.root, f.picks);
  const picks = readJson(picksF) ?? {};
  const step = b.step ?? 'pick';
  if (picks[step]?.title && !o.sample) {
    // The pick it replaces stays as an earlier version of the step (the step panel lists them).
    const hf = at(c.root, `${f.dir}/picks-history.json`);
    const h = readJson(hf) ?? {};
    h[step] = [...(h[step] ?? []), {title: picks[step].title, at: picks[step].at}].slice(-20);
    writeJson(hf, h);
  }
  // Hearing samples chooses no voice yet: the step stays open.
  if (!o.sample) picks[step] = {title: o.title, option: o.id, at: new Date().toISOString(), ...(o.voice ? {voice: o.voice} : {})};
  if (o.approve) picks.review = {title: o.title, at: new Date().toISOString()};
  if (o.audit === 0) picks.audit = {title: o.title, skipped: true, at: new Date().toISOString()};
  // The Audit step is recorded only when skipped or when its loop ends: "yes, audit" alone leads to the loops question.
  if (step === 'audit' && o.audit !== 0) delete picks[step];
  if (o.audit) {
    if (!existsSync(at(c.root, f.video))) throw new HttpError(409, 'build the final video first');
    if (tools.list(c.root, c.ch, c.slug).some((j) => j.label.startsWith('Audit round') && (j.status === 'running' || j.status === 'queued'))) throw new HttpError(409, 'an audit is already running');
  }
  mkdirSync(dirname(picksF), {recursive: true});
  writeJson(picksF, picks);
  addChoice(at(c.root, f.dir), choiceOf(b, o.id, new Date().toISOString()));
  chat.patch(c, msgId, (x) => { const bb = x.blocks?.[blockIndex]; if (bb?.kind === 'pick') bb.picked = o.id; });
  syncChoices(at(c.root, f.dir), chat.get(c)); // cards answered in words since the last pick
  let extra: string | undefined;
  if (o.audit) {
    const l: AuditLoop = {loops: o.audit, round: 1, phase: 'auditing', rounds: [], at: new Date().toISOString()};
    mkdirSync(dirname(at(c.root, f.auditLoop)), {recursive: true});
    writeJson(at(c.root, f.auditLoop), l);
    const job = tools.start({...c, label: 'Audit round 1', args: ['explainer', 'audit', c.slug, '--round', '1']});
    extra = `The studio started the audit loop: ${o.audit} loop${o.audit > 1 ? 's' : ''} (job ${job.id}). The auditors are looking now; you will get their reports. Wait for them.`;
  }
  if (o.format) {
    const job = tools.start({...c, label: `Set up the ${o.format} format`, args: ['explainer', 'format', c.slug, '--use', o.format]});
    extra = `The studio is setting up the ${o.format} format for this video (job ${job.id}): its rules land in format.md and the rail skips the steps it does not need. Read format.md when it is done and follow it.`;
  }
  if (o.music) {
    const job = tools.start({...c, label: 'Make music', args: ['explainer', 'music', c.slug, '--make', o.music, '--confirm']});
    extra = `The studio is making this track with ElevenLabs Music now (job ${job.id}); it becomes the soundtrack when done. Meanwhile do what does not need it.`;
  }
  if (o.sample) {
    const dir = `${f.dir}/voice/samples`, name = (v: {id: string; name: string}) => `${slugify(v.name) || v.id}-script.mp3`;
    const job = tools.start({...c, label: 'Voice samples', args: ['explainer', 'sample', o.sample.text, ...o.sample.voices.flatMap((v) => ['--voice', v.id, '--out', `${dir}/${name(v)}`]), '--confirm']});
    extra = `The studio is making these samples now (job ${job.id}): ${o.sample.voices.map((v) => `voice/samples/${name(v)} (${v.name}, ${v.id})`).join(', ')}. No voice is chosen yet. When they are done, offer a new Voice card with these files as "audio". Wait for them.`;
  } else if (o.voice === DRAFT_VOICE) {
    const job = tools.start({...c, label: 'Draft voice', args: ['explainer', 'voice', c.slug, '--draft']});
    extra = `The studio is making the free draft voice (this Mac's own voice, for testing only; it can never be published) now (job ${job.id}); you will hear when it is done. Meanwhile do what does not need it, and do not ask about the voice before then.`;
  } else if (o.voice) {
    const job = tools.start({...c, label: 'Full voice', args: ['explainer', 'voice', c.slug, '--voice', o.voice, '--confirm']});
    extra = `The studio is making the full voice with this voice now (job ${job.id}); you will hear when it is done. Meanwhile do what does not need it, and do not ask about the voice before then.`;
  }
  return chat.queue(c, pickMessage(b.step, o as PickOption, extra));
};

/** Publish card: the owner's edits become publish/pack.md, then the upload runs (private, or scheduled). */
const publish = async (c: Ctx, msgId: string, blockIndex: number, body: {title: string; description: string; tags: string[]; thumbnail?: string; schedule?: string; playlist?: string}) => {
  const s = chat.get(c);
  const b = s.messages.find((x) => x.id === msgId)?.blocks?.[blockIndex];
  if (!b || b.kind !== 'publish') throw new HttpError(404, 'no such publish card');
  // One upload per card: a second click (or a replayed request) must not make a second YouTube video.
  if (b.sent) {
    const prev = tools.list(c.root, c.ch, c.slug).find((j) => j.id === b.sent!.job);
    if (!prev || (prev.status !== 'failed' && prev.status !== 'stopped')) throw new HttpError(409, 'this video was already sent to YouTube from this card');
  }
  const f = files(c.root, c.ch, c.slug);
  if (!existsSync(at(c.root, f.video))) throw new HttpError(409, 'build the final video first');
  const draftVoice = uploadBlocked(c.root, f);
  if (draftVoice) throw new HttpError(409, draftVoice);
  // The same gates vp publish holds to, said at the click instead of in a failed job.
  const gates = explainerGate(at(c.root, f.dir), {video: at(c.root, f.video), qa: at(c.root, f.qa)});
  if (gates.length) throw new HttpError(409, `Not ready to upload: ${gates.map((x) => x.replace(/^explainer: /, '').replace(/: vp qa <slug>$/, ' (ask the lead to run the render check)')).join('; ')}`);
  const title = String(body.title ?? '').trim(), description = String(body.description ?? '').trim();
  if (!title || title.length > 100) throw new HttpError(400, 'a title of 1-100 characters');
  needYoutube(c.ch);
  // One upload per video, whichever card it came from: a video already on YouTube is changed with Manage on YouTube.
  const up = (Object.values(readJson(at(c.root, f.record))?.uploads ?? {}) as {videoId?: string}[]).find((u) => u.videoId)?.videoId;
  if (up) throw new HttpError(409, `this video is already on YouTube (${up}): change its title, thumbnail or release time with Manage on YouTube on this page`);
  if (tools.list(c.root, c.ch, c.slug).some((j) => j.label === 'Upload to YouTube' && (j.status === 'running' || j.status === 'queued'))) throw new HttpError(409, 'the upload is already running');
  const tags = (Array.isArray(body.tags) ? body.tags : []).map(String).map((t) => t.trim()).filter(Boolean).slice(0, 30);
  const fence = (x: string) => '```\n' + x + '\n```\n';
  mkdirSync(dirname(at(c.root, f.pack)), {recursive: true});
  writeFileSync(at(c.root, f.pack), `# Publish pack\n\n## Title\n${fence(title)}\n## Description\n${fence(description)}\n## Tags\n${fence(tags.join(', '))}${body.playlist ? `\n## Settings\n${'```yaml'}\nplaylist: ${JSON.stringify(String(body.playlist))}\n${'```'}\n` : ''}`);
  const thumb = body.thumbnail ? safePath(at(c.root, f.dir), body.thumbnail) : null;
  const schedule = body.schedule && !isNaN(Date.parse(body.schedule)) ? new Date(body.schedule).toISOString() : undefined;
  const job = tools.start({...c, label: 'Upload to YouTube', args: ['publish', c.slug, '--upload', '--video', f.video, ...(thumb ? ['--thumbnail', relative(c.root, thumb)] : []), ...(schedule ? ['--schedule', schedule, '--confirm-schedule'] : [])]});
  chat.patch(c, msgId, (x) => { const bb = x.blocks?.[blockIndex]; if (bb?.kind === 'publish') { Object.assign(bb, {title, description, tags}); bb.sent = {job: job.id, at: new Date().toISOString(), ...(schedule ? {schedule} : {})}; } });
  chat.note(c, schedule ? `Uploading privately; YouTube makes it public at ${schedule}.` : 'Uploading privately. After a last look, set its release time or make it public from Manage on YouTube (or the YouTube › Releases page).');
  return job;
};

/** YouTube after the upload: the video's YouTube tab, Releases, All uploads, Playlists, Channel, Comments, Reach. */
const bench = benchRoutes({HttpError, send, readBody, vp: join(PLATFORM, 'cli', 'vp.mjs'), startJob: (o) => tools.start(o), channelJobs: CHANNEL_JOBS});
setInterval(() => void (async () => {
  if (chat.busyAny() || tools.active) return;
  for (const c of channels()) { try { if (await bench.night({channel: c.id, root: c.root, ch: loadChannelAt(c.root)})) return; } catch { /* a broken channel or no sign-in: the next turn */ } }
})(), 20 * 60e3).unref();
const inbox = inboxRoutes({HttpError, send, readBody, vp: join(PLATFORM, 'cli', 'vp.mjs'), startJob: (o) => tools.start(o), channelJobs: CHANNEL_JOBS, isVideo: (c, slug) => existsSync(join(c.root, c.ch.paths.videos, slug))});
const ideas = ideasRoutes({HttpError, send, readBody, claudeRun: (root) => claudeRun(root)});
// The idea scout's run times (channel.yaml ideas.times, default 8:00 once a day). Under the always-on launcher, the
// launcher keeps this timer (it runs while the studio is stopped too); a studio started on its own keeps it here.
if (!process.env[LAUNCHER_ENV]) {
  const tick = async () => {
    for (const c of channels()) {
      try { const ch = loadChannelAt(c.root); await scoutIdeas(c.root, ch, claudeRun(c.root), {ifDue: true, by: 'schedule'}); } catch { /* not signed in or a broken channel: next tick */ }
    }
  };
  setTimeout(() => void tick(), 60e3).unref();
  setInterval(() => void tick(), 10 * 60e3).unref();
}
const yt = youtubeRoutes({HttpError, send, readBody, claude: (root, prompt) => claudeOnce({...claudeRun(root), step: 'YouTube text'}, prompt, root), startJob: (o) => tools.start(o),
  jobs: (root, ch, slug) => tools.list(root, ch, slug),
  history: (root, ch) => channelAnalytics(root, ch, listVideos(root, ch).map((slug) => ({slug, title: slug, published: existsSync(join(root, ch.paths.videos, slug, 'publish', 'youtube.json'))})))});

const route = async (req: IncomingMessage, res: ServerResponse, client: {remote: boolean; who?: string}) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const p = url.pathname;
  const parts = p.split('/').filter(Boolean).map(decodeURIComponent);
  // Writes need our header: a page on another site can't set it without a CORS preflight, which we never answer.
  if (req.method !== 'GET' && req.method !== 'HEAD' && req.headers['x-vp-studio'] !== '1') throw new HttpError(403, 'missing x-vp-studio header');

  // Google's sign-in comes back here on the studio computer; on a phone the same address is pasted into Setup instead.
  if (p === '/youtube/callback' && req.method === 'GET') {
    const page = (ok: boolean, msg: string) => send(res, ok ? 200 : 400, `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width"><title>YouTube sign-in</title><p style="font:16px system-ui;padding:24px">${msg.replace(/</g, '&lt;')}</p>${ok ? '<p style="font:16px system-ui;padding:0 24px"><a href="/#/_setup">Back to Setup</a></p>' : ''}`, 'text/html; charset=utf-8');
    try { const r = await finishYoutubeLogin(url.toString()); return page(true, `Signed in: ${r.channelTitle}. You can close this tab.`); }
    catch (e) { return page(false, `Sign-in failed: ${(e as Error).message}`); }
  }
  if (parts[0] !== 'api') {
    if (!UI) return send(res, 200, `<!doctype html><meta charset=utf-8><title>vp studio</title><p>The studio UI is not built. In the video-platform repo: <code>npm run studio:build</code>.</p>`, 'text/html; charset=utf-8');
    const file = resolve(UI, '.' + (p === '/' ? '/index.html' : p));
    if (isInside(UI, file) && existsSync(file) && statSync(file).isFile()) return serveFile(req, res, file);
    return serveFile(req, res, join(UI, 'index.html'));
  }
  if (parts[1] === 'workspace' && req.method === 'GET') {
    const st = claudeNow();
    const disk = freeSpace(WS_DIR);
    return send(res, 200, {
      dir: WS_DIR, ...(disk ? {disk} : {}),
      channels: channels().map((c) => {
        try { const ch = loadChannelAt(c.root); return {id: c.id, name: ch.name, handle: ch.handle, videos: listVideos(c.root, ch).map((v) => videoSummary(c.id, c.root, ch, v)).sort((a, b) => b.updated - a.updated)}; }
        catch (e) { return {id: c.id, name: c.id, error: (e as Error).message, videos: []}; }
      }),
      claude: st.available ? {available: true, version: st.version, auth: st.signedIn ? st.auth : 'not signed in: see Setup', note: st.note} : {available: false, note: 'Claude Code not found: see Setup'},
      client: {remote: client.remote, who: client.who, os: process.platform}, build: uiBuild(),
    });
  }
  if (parts[1] === 'remote' && req.method === 'GET') return send(res, 200, remoteView(client.remote));
  // The libraries a template picks from; with a channel, its own voices come first.
  if (parts[1] === 'library' && parts[2] === 'formats' && req.method === 'GET') return send(res, 200, {formats: formatCards(PLATFORM)});
  if (parts[1] === 'library' && !parts[2] && req.method === 'GET') {
    const c = url.searchParams.get('channel');
    const {root, ch} = c ? channelById(c) : {root: WS_DIR, ch: {}};
    return send(res, 200, {...platformLibrary(PLATFORM), voices: libraryVoices(root, ch)});
  }
  // Templates (workspace level): list, read, save, new; Claude drafts one from words, a style guide, another template, or a finished video.
  if (parts[1] === 'templates') {
    const id = parts[2];
    if (!id && req.method === 'GET') return send(res, 200, {templates: listTemplates(WS_DIR, PLATFORM).map(withPoster)});
    const SKILL = join(PLATFORM, 'skills', 'video-template', 'SKILL.md');
    const baseOf = (b: Record<string, unknown>) => {
      const base: {label: string; text: string}[] = [];
      if (typeof b.template === 'string' && b.template) { const t = readTemplate(WS_DIR, b.template, PLATFORM); if (t) base.push({label: `the template "${t.title}"`, text: t.text}); }
      if (typeof b.style === 'string' && typeof b.channel === 'string') {
        const {root} = channelById(b.channel);
        const f = join(root, 'style', b.style.replace(/[^\w.-]/g, ''), 'style.md');
        if (existsSync(f)) base.push({label: `the style guide learned from an example video (${b.style})`, text: readFileSync(f, 'utf8')});
      }
      return base;
    };
    // 1. from a finished video (its chat and files), 2. from an example video the studio studied (style/<id>/)
    if (id === 'draft' && req.method === 'POST') {
      const b = await readBody(req);
      let prompt: string, cwd: string;
      if (b.video && typeof b.video === 'object') {
        const v = b.video as {channel?: string; slug?: string};
        const {root, ch} = channelById(String(v.channel ?? ''));
        const slug = String(v.slug ?? '');
        if (!SLUG.test(slug)) throw new HttpError(400, 'bad video');
        const vdir = join(root, ch.paths.videos, slug);
        if (!existsSync(vdir)) throw new HttpError(404, `no video ${slug}`);
        const vs = readVideoSeries(vdir);
        prompt = draftFromVideoPrompt({skill: SKILL, title: videoTitle(vdir, slug), material: videoMaterial({root, vdir, chatFile: join(root, ch.paths.out, 'studio', 'chat', `${slug}.json`), ...(vs.series ? {bible: bibleFile(root, vs.series)} : {})})});
        cwd = root;
      } else if (b.example && typeof b.example === 'object') {
        const e = b.example as {channel?: string; style?: string};
        const {root} = channelById(String(e.channel ?? ''));
        const sid = String(e.style ?? '').replace(/[^\w.-]/g, '');
        const dir = join(root, 'style', sid);
        if (!sid || !existsSync(join(dir, 'style.md'))) throw new HttpError(404, 'that example video has not been studied yet');
        const title = (() => { try { return String(JSON.parse(readFileSync(join(dir, 'source.json'), 'utf8')).title ?? sid); } catch { return sid; } })();
        prompt = draftFromExamplePrompt({skill: SKILL, dir: `style/${sid}`, title});
        cwd = root;
      } else throw new HttpError(400, 'draft from a video or an example video');
      const text = await claudeOnce(claudeRun(cwd), prompt, cwd, [PLATFORM]).catch((e) => { throw new HttpError(502, (e as Error).message); });
      return send(res, 200, {text: markdownOnly(text)});
    }
    // 3. by conversation: Claude asks a few questions at a time, then writes it
    if (id === 'talk' && req.method === 'POST') {
      const b = await readBody(req);
      const messages = (Array.isArray(b.messages) ? b.messages : []).filter((m: TalkMsg) => m && (m.role === 'you' || m.role === 'claude') && typeof m.text === 'string').slice(-40) as TalkMsg[];
      if (!messages.length || messages.at(-1)!.role !== 'you') throw new HttpError(400, 'say something first');
      const reply = await claudeOnce(claudeRun(), talkPrompt({skill: SKILL, messages, base: baseOf(b)}), WS_DIR, [PLATFORM]).catch((e) => { throw new HttpError(502, (e as Error).message); });
      const t = templateFrom(reply);
      return send(res, 200, {reply: t ? reply.replace(/```template\n[\s\S]*?```/, '').trim() || 'Here it is: review it below.' : reply.trim(), ...(t ? {template: t} : {})});
    }
    if (!id && req.method === 'POST') {
      if (client.remote) throw new HttpError(403, 'templates are made on the studio computer');
      const b = await readBody(req);
      const text = typeof b.text === 'string' ? b.text.trim() : '';
      if (!text) throw new HttpError(400, 'the template is empty');
      checkChoices(text);
      const title = text.match(/^title:\s*(.+)$/m)?.[1]?.replace(/^["']|["']$/g, '') ?? text.match(/^#\s+(.+)$/m)?.[1] ?? 'Template';
      const nid = templateId(WS_DIR, title);
      saveTemplate(WS_DIR, nid, text);
      if (b.video && typeof b.video === 'object') { const v = b.video as {channel?: string; slug?: string}; try { const {root, ch} = channelById(String(v.channel)); if (SLUG.test(String(v.slug))) copyPreviews(WS_DIR, nid, join(root, ch.paths.videos, String(v.slug))); } catch { /* no previews */ } }
      return send(res, 200, readTemplate(WS_DIR, nid));
    }
    if (id && parts[3] === 'file' && req.method === 'GET') {
      let f: string; try { f = templateFile(WS_DIR, id, url.searchParams.get('p') ?? '', PLATFORM); } catch (e) { throw new HttpError(400, (e as Error).message); }
      if (!existsSync(f)) throw new HttpError(404, 'no such preview');
      return serveFile(req, res, f);
    }
    if (id && !parts[3] && req.method === 'GET') { const t = readTemplate(WS_DIR, id, PLATFORM); if (!t) throw new HttpError(404, `no template ${id}`); return send(res, 200, t); }
    if (id && !parts[3] && req.method === 'PUT') {
      if (client.remote) throw new HttpError(403, 'templates are edited on the studio computer');
      // One of the platform's templates, edited: saved as this workspace's own, which wins from then on.
      if (!readTemplate(WS_DIR, id, PLATFORM)) throw new HttpError(404, `no template ${id}`);
      const b = await readBody(req);
      if (typeof b.text !== 'string' || !b.text.trim()) throw new HttpError(400, 'the template is empty');
      checkChoices(b.text);
      saveTemplate(WS_DIR, id, b.text);
      return send(res, 200, readTemplate(WS_DIR, id));
    }
  }
  // Styles (the platform's library, templates/styles/<id>/): the gallery, one style, its preview files, and the suggester.
  if (parts[1] === 'styles') {
    const id = parts[2];
    const {styles, broken} = loadStylesLenient(PLATFORM);
    // The auditor reads every style's files: only for the gallery and a style's page, not for each preview file.
    const audited = () => new Map(auditStyles(styles).map((a) => [a.id, a]));
    if (!id && req.method === 'GET') { const audits = audited(); return send(res, 200, {styles: [...styles.map((e) => styleSummary(e, audits.get(e.id))), ...broken.map((b) => ({id: b.id, title: b.id, summary: '', bestFor: [], needs: [], uses: [], render: 'scenes', palette: [], signatures: [], problems: [], broken: b.error}))]}); }
    if (id === 'suggest' && !parts[3] && req.method === 'POST') {
      const b = await readBody(req);
      const topic = typeof b.topic === 'string' ? b.topic.slice(0, 2000) : '';
      if (!topic.trim()) throw new HttpError(400, 'say what the video is about');
      const specs = styles.map((x) => x.spec);
      const r = suggestStyles(specs, {topic});
      const top = r.base.filter((x) => x.score > 0);
      return send(res, 200, {base: top.slice(0, 3), guests: topicGuests(specs, topic, top[0]?.id)});
    }
    const entry = styles.find((x) => x.id === id);
    if (id && !entry) throw new HttpError(404, `no style ${id}`);
    if (entry && parts[3] === 'file' && req.method === 'GET') {
      // only the style's own preview files: a poster or clip inside templates/styles/<id>/
      const rel = url.searchParams.get('p') ?? '';
      const file = resolve(entry.dir, rel);
      if (!/\.(png|jpe?g|webp|gif|mp4|webm)$/i.test(rel) || !isInside(entry.dir, file) || file === entry.dir) throw new HttpError(400, 'not a preview file');
      if (!existsSync(file)) throw new HttpError(404, 'no such preview');
      return serveFile(req, res, file);
    }
    if (entry && !parts[3] && req.method === 'GET') {
      const md = join(entry.dir, 'style.md');
      const clips = (entry.spec.library?.scenes ?? []).filter((sc) => existsSync(join(entry.dir, 'previews', `${sc}.mp4`)));
      const audits = audited();
      return send(res, 200, {...styleSummary(entry, audits.get(entry.id)), spec: entry.spec, text: existsSync(md) ? readFileSync(md, 'utf8') : '', clips, audit: audits.get(entry.id)});
    }
  }
  // Setup › Storage: where finished videos' renders go, and each video's share of this computer's disk.
  if (parts[1] === 'storage' && req.method === 'GET') return send(res, 200, storageView());
  if (parts[1] === 'storage' && req.method === 'PUT') {
    if (client.remote) throw new HttpError(403, 'the archive place is set on the studio computer');
    const b = await readBody(req);
    if (b.dir === null) { setArchive(undefined); return send(res, 200, storageView()); }
    const dir = typeof b.dir === 'string' ? b.dir.trim() : '';
    if (!dir || !isAbsolute(dir)) throw new HttpError(400, 'give a folder on a drive, for example /Volumes/T7 Shield/Studio Archive');
    const parent = existsSync(dir) ? dir : dirname(dir);
    if (!existsSync(parent)) throw new HttpError(400, `${parent} is not there: is the drive plugged in?`);
    mkdirSync(dir, {recursive: true});
    setArchive({dir, auto: !!b.auto});
    return send(res, 200, storageView());
  }
  // The studio itself: how long it has run, whether it is this computer's service, and Restart / Stop.
  if (parts[1] === 'studio' && !parts[2] && req.method === 'GET') return send(res, 200, studioInfo());
  if (parts[1] === 'studio' && (parts[2] === 'restart' || parts[2] === 'stop') && req.method === 'POST') {
    const b = await readBody(req);
    const info = studioInfo();
    // Only on this computer: a phone has no way to start it again (the launcher answers on this computer only).
    if (parts[2] === 'stop' && client.remote) throw new HttpError(403, 'Stop works on the studio computer only: from a phone you could not start it again. Use Restart.');
    if (info.working && !b.force) throw new HttpError(409, `The lead is answering or a job is running (${info.working}): wait for it, or stop it first`);
    if (parts[2] === 'restart' && !info.canRestart) throw new HttpError(409, 'this studio cannot restart itself here: stop it and start it again with vp studio');
    send(res, 200, {ok: true, action: parts[2]});
    setTimeout(() => quit(parts[2] as 'restart' | 'stop'), 300);
    return;
  }
  // Plan or API key for Claude, ChatGPT and Gemini, for the whole studio. The key itself is never sent back.
  if (parts[1] === 'ai-keys' && !parts[2] && req.method === 'GET') return send(res, 200, {providers: aiKeyStatus(WS_DIR)});
  if (parts[1] === 'ai-keys' && parts[2] && (req.method === 'PUT' || req.method === 'DELETE')) {
    const id = parts[2] as AiProvider;
    if (!(id in AI_PROVIDERS)) throw new HttpError(404, `unknown provider ${id}`);
    if (req.method === 'DELETE') removeAiKey(WS_DIR, id);
    else {
      const b = await readBody(req);
      if (b.mode !== 'plan' && b.mode !== 'key') throw new HttpError(400, 'mode: plan or key');
      try { setAiKey(WS_DIR, id, b.mode, typeof b.key === 'string' ? b.key : undefined); } catch (e) { throw new HttpError(400, (e as Error).message); }
    }
    applyAiKeys(WS_DIR);
    claudeNow(true);
    return send(res, 200, {providers: aiKeyStatus(WS_DIR)});
  }
  // Sign in to Claude from Setup: Claude Code's own sign-in, in a Terminal window on the studio computer (it opens the
  // browser there). The page then checks again until it is signed in.
  if (parts[1] === 'claude-login' && req.method === 'POST') {
    const st = claudeNow(true);
    if (!st.available) throw new HttpError(409, 'Claude Code is not installed yet: press Install everything on the studio setup page');
    if (st.signedIn) return send(res, 200, {ok: true, signedIn: true});
    if (hostOs() !== 'darwin') throw new HttpError(409, `On the studio computer, run in a terminal: "${st.bin}" auth login`);
    const f = join(WS_DIR, '.studio', 'claude-sign-in.command');
    mkdirSync(dirname(f), {recursive: true});
    writeFileSync(f, `#!/bin/sh\n# Made by the studio's Setup: Claude Code's own sign-in (your Claude plan).\nclear\necho "Signing in to Claude for the studio. A browser opens: sign in, then come back to the studio."\n"${st.bin}" auth login\necho\necho "Done. You can close this window."\n`);
    chmodSync(f, 0o755);
    spawnSync('open', ['-a', 'Terminal', f]);
    return send(res, 200, {ok: true, opened: true});
  }
  if (parts[1] === 'setup' && req.method === 'GET') {
    const st = claudeNow(!!url.searchParams.get('fresh'));
    const others = (['codex', 'agy'] as const).map((id) => agentStatus(id, WS_DIR));
    const py = existsSync(join(process.env.VP_EXPLAINER_VENV ?? join(process.env.HOME ?? '', '.cache', 'video-platform', 'explainer-py'), 'bin', 'python'));
    // On the store a channel gets the platform by links: the GitHub Packages token (for installing it into a repo) is not needed.
    return send(res, 200, {checks: [...machineChecks(st).filter((k) => !(SYNC && k.id === 'packages-token')), ...agentChecks(others),
      (() => { const d = dictationStatus(); return {id: 'dictation', label: 'Dictation (speech-to-text on this computer, whisper.cpp)', ok: d.ready, required: false, detail: d.ready ? 'large-v3-turbo' : undefined, ...(d.ready ? {} : {fix: d.fix, command: d.command})}; })(),
      {id: 'explainer', label: 'Render engine (Python with Pillow)', ok: py || !!process.env.VP_PYTHON, required: true, ...(py ? {} : {fix: 'Run once in a terminal', command: 'vp explainer setup'})},
      ...scenesChecks(channels().flatMap((c) => { try { const ch = loadChannelAt(c.root); return [{name: ch.name, root: c.root, scenes: scenesState(scenesDir(c.root, ch))}]; } catch { return []; } }))],
      workspace: WS_DIR, platformVersion: platformPins(PLATFORM).vp_version});
  }
  // The mic: audio from the browser → text, on this computer (whisper.cpp). Nothing leaves the machine.
  if (parts[1] === 'dictation' && req.method === 'GET') { const d = dictationStatus(); return send(res, 200, {ready: d.ready, engine: d.engine, ...(d.ready ? {} : {fix: d.fix, command: d.command})}); }
  if (parts[1] === 'transcribe' && req.method === 'POST') {
    const chunks: Buffer[] = []; let n = 0;
    for await (const c of req) { n += (c as Buffer).length; if (n > 25e6) throw new HttpError(413, 'recording too long (25 MB)'); chunks.push(c as Buffer); }
    if (!n) throw new HttpError(400, 'no audio');
    try { return send(res, 200, {text: await transcribe(Buffer.concat(chunks), url.searchParams.get('lang') ?? undefined, url.searchParams.get('live') === '1')}); }
    catch (e) { throw new HttpError((e as {code?: number}).code === 409 ? 409 : 500, (e as Error).message); }
  }
  // New channel from the owner's own words: Claude drafts name, audience and instructions; nothing is written yet.
  if (parts[1] === 'channel-draft' && req.method === 'POST') {
    const b = await readBody(req);
    const brief = typeof b.brief === 'string' ? b.brief.trim() : '';
    if (brief.length < 20) throw new HttpError(400, 'say a little more about the channel (a few sentences)');
    const text = await claudeOnce(claudeRun(), channelDraftPrompt(brief), WS_DIR).catch((e) => { throw new HttpError(502, (e as Error).message); });
    try { return send(res, 200, {draft: toDraft(jsonFrom(text))}); } catch (e) { throw new HttpError(502, `Claude's draft could not be read: ${(e as Error).message}`); }
  }
  if (parts[1] === 'channels' && !parts[2] && req.method === 'POST') {
    const b = (await readBody(req)) as NewChannel;
    const a = ChannelAnswers.safeParse(Object.fromEntries(Object.entries({...b, folder: undefined, instructions: undefined, country: b.country?.toUpperCase()}).filter(([, v]) => v !== undefined && v !== '')));
    if (!a.success) throw new HttpError(400, a.error.issues.map((i) => `${i.path.join('.') || 'answers'}: ${i.message}`).join('; '));
    let folder = (b.folder?.trim() || suggestedDir(a.data)).replace(/[^\w.-]/g, '-');
    // A suggested name that is taken (two names with no Latin letters both suggest "channel") gets a number.
    const same = channels().find((c) => { try { return loadChannelAt(c.root).name === a.data.name; } catch { return false; } });
    if (same) throw new HttpError(409, `${a.data.name} is already a channel here (${same.id})`);
    // On the store a channel lives in its cache folder (no repo); otherwise it is a folder of the workspace.
    const home = (f: string) => SYNC ? SYNC.root(f) : join(WS_DIR, f);
    if (!b.folder?.trim()) for (let n = 2, base = folder; existsSync(home(folder)); n++) folder = `${base}-${n}`;
    if (!/^[\w][\w.-]*$/.test(folder)) throw new HttpError(400, 'folder: letters, digits, dot, dash');
    const dir = home(folder);
    if (channels().some((c) => c.root === dir)) throw new HttpError(409, `${folder} is already a channel here`);
    if (SYNC && await SYNC.stores.docs.get(keys.channel(folder).pk, keys.channel(folder).sk)) throw new HttpError(409, `${folder} is already a channel in the store: add it to workspace.yaml instead`);
    try { writeChannel(dir, renderChannel(a.data, PLATFORM)); } catch (e) { throw new HttpError(409, (e as Error).message); }
    if (b.instructions?.trim()) writeFileSync(join(dir, 'CLAUDE.md'), withSection(readFileSync(join(dir, 'CLAUDE.md'), 'utf8'), b.instructions));
    // The owner's own words stay with the channel: a later rewrite of the instructions starts from them.
    if (typeof b.brief === 'string' && b.brief.trim()) writeFileSync(join(dir, 'brief.md'), `# What the owner said about this channel\n\n${b.brief.trim().slice(0, 20000)}\n`);
    // On the store there is no git: the store keeps every version. Without it the channel starts as a repo.
    const g = (...x: string[]) => spawnSync('git', x, {cwd: dir, stdio: 'ignore'}).status === 0;
    const git = !SYNC && g('init', '-q') && g('add', '-A') && g('commit', '-q', '-m', `New channel: ${a.data.name} (video-platform ${platformPins(PLATFORM).vp_version})`);
    // On the store: the new channel goes into the store and the studio works on its cache folder, like the others.
    if (SYNC) {
      try { await importChannel({repo: dir, ch: folder, stores: SYNC.stores}); await SYNC.prepare([folder]); } catch (e) { throw new HttpError(500, `channel made in ${dir}, but not put in the store: ${(e as Error).message}`); }
    }
    WS = {...WS, channels: [...WS.channels, folder]};
    // Started on one channel repo: its parent folder becomes a workspace now, so both channels are there after a restart.
    writeFileSync(join(WS_DIR, WORKSPACE_FILE), workspaceYaml(WS));
    return send(res, 200, {ok: true, id: basename(dir), dir, git});
  }
  if (parts[1] === 'jobs' && parts[2] && parts[3] === 'stop' && req.method === 'POST') return send(res, 200, {ok: tools.stop(parts[2])});

  if (parts[1] === 'channels' && parts[2]) {
    const {root, ch} = channelById(parts[2]);
    if (parts[3] === 'settings' && req.method === 'GET') {
      const profile = readProfile(root);
      const tok = (() => { try { return loadToken(accountFor(ch)); } catch { return null; } })();
      const st = claudeNow();
      const ag = (id: 'codex' | 'agy') => { const s = agentStatus(id, WS_DIR); return s.available ? (s.signedIn === false ? `Installed, not signed in (${s.login})` : `Signed in`) : 'Not installed'; };
      return send(res, 200, {id: parts[2], root, profile, keys: keyStatus(root, profile), instructions: existsSync(join(root, 'CLAUDE.md')) ? readFileSync(join(root, 'CLAUDE.md'), 'utf8') : '',
        models: readModels(root), youtube: {connected: !!tok, client: (() => { try { loadClient(); return true; } catch { return false; } })(), clientFile: clientFile(),
          ...(tok?.channelTitle ? {channelTitle: tok.channelTitle} : {}), },
        style: (() => {
          const d = join(root, 'style');
          const guides = existsSync(d) ? readdirSync(d).filter((x) => existsSync(join(d, x, 'style.md'))).map((x) => {
            const src = readJson(join(d, x, 'source.json')) ?? {};
            return {id: x, title: String(src.title ?? x), ...(src.channel ? {by: String(src.channel)} : {}), ...(src.url ? {url: String(src.url)} : {}), file: `style/${x}/style.md`};
          }) : [];
          return {guides, youtube: existsSync(join(d, 'youtube-channel.md')), brief: existsSync(join(root, 'brief.md'))};
        })(),
        accounts: {claude: st.available ? (st.signedIn ? `Signed in${st.auth ? ` · ${st.auth}` : ''}` : 'Not signed in (claude auth login)') : 'Not installed', codex: ag('codex'), agy: ag('agy')}});
    }
    if (parts[3] === 'profile' && req.method === 'PUT') {
      const problems = writeProfile(root, (await readBody(req)) as ChannelProfile);
      if (problems.length) throw new HttpError(400, problems.join('; '));
      return send(res, 200, {ok: true, profile: readProfile(root)});
    }
    // Setup's Test button: one tiny ask on the model a job would use, so a sign-in or quota problem shows before a video.
    if (parts[3] === 'models' && parts[4] === 'test' && req.method === 'POST') {
      const value = String((await readBody(req)).value ?? '').trim();
      if (!LEAD_RE.test(value)) throw new HttpError(400, 'value: a model such as opus, codex:gpt-6.2 or agy');
      const t0 = Date.now();
      try {
        const answer = await claudeOnce({...runnerFor(value), step: 'model test'}, 'Reply with the single word OK and nothing else. Do not read files or run commands.', root, [], 3 * 60_000);
        return send(res, 200, {ok: true, seconds: Math.round((Date.now() - t0) / 100) / 10, answer: answer.trim().slice(0, 200)});
      } catch (e) {
        return send(res, 200, {ok: false, seconds: Math.round((Date.now() - t0) / 100) / 10, error: (e instanceof HttpError ? e.message : (e as Error).message).slice(0, 400)});
      }
    }
    if (parts[3] === 'models' && req.method === 'PUT') {
      const b = (await readBody(req)) as Models;
      if (b.style) for (const [id, use] of [...(b.style.main ? [[b.style.main, 'video']] : []), ...(b.style.guests ?? []).map((g) => [g, 'guest'])]) {
        const st = styleSpecs().get(id);
        if (!st) throw new HttpError(400, `no style ${id}`);
        if (use === 'video' ? !st.uses.includes('video') : !st.uses.some((u) => u !== 'video')) throw new HttpError(400, `${st.title} is made for ${st.uses.join(' and ')} use, not as a ${use === 'video' ? 'main' : 'guest'} style`);
      }
      const problems = writeModels(root, b);
      if (problems.length) throw new HttpError(400, problems.join('; '));
      return send(res, 200, {ok: true, models: readModels(root)});
    }
    if (parts[3] === 'instructions' && req.method === 'PUT') {
      const b = await readBody(req);
      if (typeof b.text !== 'string') throw new HttpError(400, 'text: the instructions as a string');
      const text = b.text;
      if (text.length > 100_000) throw new HttpError(413, 'too long');
      writeFileSync(join(root, 'CLAUDE.md'), text.endsWith('\n') ? text : text + '\n');
      return send(res, 200, {ok: true});
    }
    // Claude rewrites the instructions from the brief, the style guides and the YouTube channel; the owner reviews and saves.
    if (parts[3] === 'instructions-draft' && req.method === 'POST') {
      const b = await readBody(req);
      const m = channelMaterial(root);
      const text = await claudeOnce({...claudeRun(root), step: 'channel instructions'}, instructionsPrompt(m, typeof b.ask === 'string' ? b.ask : undefined), root).catch((e) => { throw new HttpError(502, (e as Error).message); });
      return send(res, 200, {text: withSection(m.instructions || `# ${ch.name}\n`, markdownFrom(text)), sources: {brief: !!m.brief, youtube: !!m.youtube, styles: m.styles.map((x) => x.id)}});
    }
    // Example videos and the owner's YouTube channel → style guides (a channel job: vp style).
    // An example video uploaded from this browser or phone (raw body; ?name=file.mp4), studied like a link.
    if (parts[3] === 'style-upload' && req.method === 'PUT') {
      const name = basename(url.searchParams.get('name') ?? 'example.mp4').replace(/[^\w.-]+/g, '-').slice(-80) || 'example.mp4';
      if (!/\.(mp4|mov|m4v|webm|mkv)$/i.test(name)) throw new HttpError(400, 'a video file: mp4, mov, m4v, webm or mkv');
      const dir = join(root, 'style', '_uploads');
      mkdirSync(dir, {recursive: true});
      const file = join(dir, `${Date.now().toString(36)}-${name}`);
      let n = 0;
      const out = createWriteStream(file);
      try {
        for await (const c of req) { n += (c as Buffer).length; if (n > 4e9) throw new HttpError(413, 'the video is over 4 GB'); if (!out.write(c)) await new Promise<void>((r) => out.once('drain', () => r())); }
        await new Promise<void>((r, j) => out.end((e?: Error | null) => (e ? j(e) : r())));
      } catch (e) { out.destroy(); rmSync(file, {force: true}); throw e; }
      if (n < 1000) { rmSync(file, {force: true}); throw new HttpError(400, 'the upload was empty'); }
      const asked = url.searchParams.get('id') ?? '';
      const id = /^[a-z0-9][a-z0-9-]{0,47}$/.test(asked) ? asked : name.replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'example';
      return send(res, 200, {ok: true, job: tools.start({channel: parts[2], root, ch, slug: CHANNEL_JOBS, label: 'Study an example video', args: ['style', 'add', relative(root, file), '--id', id, '--remove-source']})});
    }
    if (parts[3] === 'style' && req.method === 'POST') {
      const b = await readBody(req);
      const src = typeof b.url === 'string' ? b.url.trim() : '';
      if (b.youtube === true) { needYoutube(ch); return send(res, 200, {ok: true, job: tools.start({channel: parts[2], root, ch, slug: CHANNEL_JOBS, label: 'Read my YouTube channel', args: ['style', 'youtube']})}); }
      if (!/^https?:\/\/\S+$/.test(src)) throw new HttpError(400, 'url: a link to the example video (YouTube or any page yt-dlp can read)');
      const sid = typeof b.id === 'string' && /^[a-z0-9][a-z0-9-]{0,47}$/.test(b.id) ? b.id : undefined;
      return send(res, 200, {ok: true, job: tools.start({channel: parts[2], root, ch, slug: CHANNEL_JOBS, label: 'Study an example video', args: ['style', 'add', src, ...(sid ? ['--id', sid] : [])]})});
    }
    if (parts[3] === 'keys' && parts[4] && req.method === 'PUT') {
      if (!KEY_CATALOGUE.some((k) => k.name === parts[4])) throw new HttpError(400, `unknown key ${parts[4]}`);
      const b = await readBody(req);
      setChannelKey(root, parts[4], String(b.value ?? '').slice(0, 500));
      return send(res, 200, {ok: true, keys: keyStatus(root, readProfile(root))});
    }
    if (parts[3] === 'file' && req.method === 'GET') {
      const file = safePath(root, url.searchParams.get('path') ?? '');
      if (!file) throw new HttpError(403, 'path outside the channel or hidden');
      return serveFile(req, res, file);
    }
    const pctx = (slug?: string): PanelContext => ({root, channel: ch, channelId: parts[2], platform: PLATFORM, ...(slug ? {slug} : {})});
    if (parts[3] === 'jobs' && parts[4] && parts[5] === 'retry' && req.method === 'POST') {
      try { return send(res, 200, {ok: true, job: tools.retry({channel: parts[2], root, ch, id: parts[4]})}); } catch (e) { throw new HttpError(409, (e as Error).message); }
    }
    if (parts[3] === 'panels' && !parts[4] && req.method === 'GET') return send(res, 200, {panels: panelsFor(pctx(), 'channel'), jobs: tools.list(root, ch, CHANNEL_JOBS)});
    if (parts[3] === 'panels' && parts[4] && parts[5] && req.method === 'GET') return send(res, 200, await panelView(pctx(), parts[4], parts[5]));
    if (parts[3] === 'panel-action' && req.method === 'POST') {
      const a = await panelAction(pctx(), await readBody(req));
      try { return send(res, 200, {ok: true, job: tools.start({channel: parts[2], root, ch, slug: CHANNEL_JOBS, ...a})}); } catch (e) { throw new HttpError(409, (e as Error).message); }
    }
    // YouTube sign-in: Google's page opens in the browser of the studio computer (loopback redirect), so it starts from there.
    if (parts[3] === 'youtube-login' && req.method === 'POST') {
      try { loadClient(); } catch { throw new HttpError(409, `no Google OAuth client yet: upload it in Setup, or save it as ${clientFile()}`); }
      return send(res, 200, {url: startYoutubeLogin(parts[2])});
    }
    if (parts[3] === 'youtube-finish' && req.method === 'POST') return send(res, 200, await finishYoutubeLogin(String((await readBody(req)).url ?? '')));
    // The Google OAuth client (Desktop app JSON from the Cloud console), uploaded from Setup on any device.
    if (parts[3] === 'youtube-client' && req.method === 'PUT') {
      const raw = String((await readBody(req)).json ?? '');
      if (raw.length > 20_000) throw new HttpError(413, 'that file is too big for an OAuth client');
      let j: {installed?: {client_id?: string; client_secret?: string}; web?: unknown};
      try { j = JSON.parse(raw); } catch { throw new HttpError(400, 'not a JSON file'); }
      if (j.web && !j.installed) throw new HttpError(400, 'this is a Web application client: create a Desktop app client instead');
      if (!j.installed?.client_id || !/\.apps\.googleusercontent\.com$/.test(j.installed.client_id)) throw new HttpError(400, 'not a Google Desktop app OAuth client (client_secret_….json from Google Cloud > Clients)');
      mkdirSync(dirname(clientFile()), {recursive: true});
      writeFileSync(clientFile(), JSON.stringify(j, null, 2) + '\n', {mode: 0o600});
      chmodSync(clientFile(), 0o600);
      return send(res, 200, {ok: true});
    }
    if (parts[3] === 'analytics' && req.method === 'GET') {
      // newest first, so the breakdown opens on the video you worked on last
      const vids = listVideos(root, ch).map((slug) => { const f = files(root, ch, slug); return {slug, title: videoTitle(at(root, f.dir), slug), published: existsSync(at(root, f.record)), t: statSync(at(root, f.dir)).mtimeMs}; })
        .sort((x, y) => y.t - x.t).map(({t: _t, ...v}) => v);
      const focus = url.searchParams.get('video') ?? undefined;
      if (focus && !vids.some((v) => v.slug === focus)) throw new HttpError(404, `no video ${focus}`);
      return send(res, 200, channelAnalytics(root, ch, vids, focus));
    }
    // Series in the channel (series/<id>/), for the new-video form and the start page.
    if (parts[3] === 'series' && !parts[4] && req.method === 'GET') {
      const vids = join(root, ch.paths.videos);
      return send(res, 200, {series: listSeries(root).map((x) => ({id: x.id, title: x.title, code: x.code, episodes: episodesOf(vids, x.id).length, next: nextEpisode(vids, x.id), playlist: Object.keys(x.playlists).length > 0}))});
    }
    if (parts[3] === 'series' && !parts[4] && req.method === 'POST') {
      const b = await readBody(req);
      const t = String(b.title ?? '').trim();
      if (!t) throw new HttpError(400, 'title: the series name');
      try { const x = createSeries(root, {title: t.slice(0, 100), ...(typeof b.about === 'string' ? {about: b.about.slice(0, 1000)} : {})}); return send(res, 200, {id: x.id, title: x.title, code: x.code, episodes: 0, next: 1, playlist: false}); }
      catch (e) { throw new HttpError(400, (e as Error).message); }
    }
    // A name for a new video before it exists: Claude proposes a short title, the folder name comes from it. The owner
    // can edit both; nothing is written. If Claude is not there or fails, the owner's words make the name.
    if (parts[3] === 'video-name' && req.method === 'POST') {
      const b = await readBody(req);
      const text = String(b.text ?? '').trim().slice(0, 4000);
      if (!text) throw new HttpError(400, 'say what the video should explain');
      const sr = typeof b.series === 'string' && b.series ? readSeries(root, b.series) : null;
      if (b.series && !sr) throw new HttpError(404, `no series ${b.series}`);
      const ask = {text, channel: ch.name, ...(typeof b.instructions === 'string' && b.instructions.trim() ? {instructions: b.instructions} : {}),
        ...(sr ? {series: {title: sr.title, code: sr.code, episode: nextEpisode(join(root, ch.paths.videos), sr.id)}} : {})};
      let answer = '';
      try {
        const run = claudeRun(root);
        const onClaude = parseModelRef(run.model).agent === 'claude';
        answer = await claudeOnce({...run, step: 'video name', model: process.env.STUDIO_NAME_MODEL || (onClaude ? 'haiku' : run.model)}, namePrompt(ask), root, [], onClaude ? 60_000 : 3 * 60_000);
      } catch { /* the owner's words name it */ }
      const n = readName(answer, ask);
      const slug = uniqueSlug(n.slug, (x) => existsSync(join(root, ch.paths.videos, x)));
      return send(res, 200, {title: n.title, slug, fromClaude: n.fromClaude, ...(ask.series ? {series: sr!.id, episode: ask.series.episode} : {})});
    }
    // New video: the owner's first message, with the name they confirmed (or one made from the message); Claude takes it from there.
    if (parts[3] === 'videos' && !parts[4] && req.method === 'POST') {
      const b = await readBody(req);
      const text = String(b.text ?? '').trim().slice(0, 4000);
      if (!text) throw new HttpError(400, 'say what the video should explain');
      // The style: the owner's pick, else the channel's main one. "suggest" leaves it to the lead, and so does a template (it has its own look).
      const wanted = typeof b.style === 'string' && b.style ? (b.style === 'suggest' ? undefined : styleIdOf(b.style)) : b.template ? undefined : ch.explainer.style?.main && styleIdOf(ch.explainer.style.main);
      const styleSpec = wanted ? styleSpecs().get(wanted) : undefined;
      if (b.style && wanted && !styleSpec?.uses.includes('video')) throw new HttpError(400, styleSpec ? `${styleSpec.title} is made for single shots, not a whole video` : `no style ${wanted}`);
      const tpl = typeof b.template === 'string' && b.template ? readTemplate(WS_DIR, b.template, PLATFORM) : null;
      if (b.template && !tpl) throw new HttpError(404, `no template ${b.template}`);
      // What the owner changed for this one video. The Style pick is one of them when the template decides things.
      const changed = {...(tpl && decides(tpl.choices) && b.style ? {style: wanted} : {}), ...choicesFrom(b.choices)};
      const bad = tpl ? choiceProblems({...tpl.choices, ...changed} as Choices, platformLibrary(PLATFORM)) : [];
      if (bad.length) throw new HttpError(400, bad.join('; '));
      const title = (typeof b.title === 'string' && b.title.trim() ? b.title : text).replace(/\s+/g, ' ').trim().slice(0, 120);
      const sr = typeof b.series === 'string' && b.series ? readSeries(root, b.series) : null;
      if (b.series && !sr) throw new HttpError(404, `no series ${b.series}`);
      const asked = String(b.slug ?? '').trim();
      if (asked && !SLUG_RE.test(asked)) throw new HttpError(400, 'folder name: lowercase letters, digits and dashes');
      const slug = uniqueSlug(asked || slugify(title) || 'video', (x) => existsSync(join(root, ch.paths.videos, x)));
      if (!SLUG.test(slug)) throw new HttpError(400, 'bad slug');
      const vdir = join(root, ch.paths.videos, slug);
      mkdirSync(vdir, {recursive: true});
      let decided: Choices = {};
      if (tpl) {
        const main = ch.explainer.style?.main && styleIdOf(ch.explainer.style.main), v = ch.explainer.voice;
        const defaults: Choices = {...(main ? {style: main} : {}), ...(v ? {voice: {id: v.id, ...(v.name ? {name: v.name} : {})}} : {})};
        decided = useTemplate(WS_DIR, tpl.id, vdir, {platform: PLATFORM, lib: platformLibrary(PLATFORM), defaults, changes: changed}).choices;
      }
      if (sr) setVideoSeries(vdir, sr.id, Number.isInteger(b.episode) && (b.episode as number) > 0 ? b.episode as number : nextEpisode(join(root, ch.paths.videos), sr.id));
      const notes = String(b.instructions ?? '').trim().slice(0, 4000);
      if (typeof b.idea === 'string' && b.idea) { try { writeIdeas(root, markStarted(readIdeas(root), b.idea, slug)); } catch { /* the video matters more */ } }
      writeFileSync(join(vdir, 'brief.md'), `# ${title}\n\n${title !== text.replace(/\s+/g, ' ').trim() ? `The owner asked: ${text}\n\n` : ''}${notes ? `Owner's instructions for this video: ${notes}\n` : ''}`);
      const c: Ctx = {channel: parts[2], root, ch, slug};
      // The owner may lead this video with another model than the channel's (picked on the New video form); then it is kept.
      if (typeof b.lead === 'string' && b.lead.trim()) {
        const lead = b.lead.trim();
        if (!LEAD_RE.test(lead)) throw new HttpError(400, 'lead: a model such as opus, codex:gpt-6.2 or agy');
        try { chat.setLead(c, lead); } catch (e) { throw new HttpError(400, (e as Error).message); }
      }
      let first = notes ? `${text}\n\nInstructions for this video: ${notes}` : text;
      if (decided.format || decided.style) {
        try { applyTemplate(c); } catch (e) { first += `\n\nThe studio could not set up the template (${(e as Error).message}). Do it first: explainer template ${slug} --apply.`; }
      } else if (styleSpec) {
        try { tools.start({...c, label: `Set up the ${styleSpec.title} style`, args: ['explainer', 'style', slug, '--use', styleSpec.id]}); first += `\n\nStyle: ${styleSpec.title} (${styleSpec.id}). The studio is setting it up now; do not ask which style.`; }
        catch { first += `\n\nStyle: ${styleSpec.title} (${styleSpec.id}). Set it up first: explainer style ${slug} --use ${styleSpec.id}.`; }
      }
      if (b.style === 'suggest' && !decided.style) first += '\n\nStyle: suggest the ones that fit this topic and let me pick.';
      try { chat.ask(c, first, undefined, typeof b.tz === 'string' ? b.tz : undefined); }
      catch (e) { chat.note(c, `The lead could not start: ${(e as Error).message}`); return send(res, 200, {ok: true, slug, warning: (e as Error).message}); }
      return send(res, 200, {ok: true, slug});
    }
    if (parts[3] === 'bench' && await bench.handle(req, res, parts, {channel: parts[2], root, ch})) return;
    if (parts[3] === 'inbox' && await inbox(req, res, parts, {channel: parts[2], root, ch})) return;
    if (parts[3] === 'ideas' && await ideas.handle(req, res, parts, root, ch)) return;
    if (parts[3] === 'youtube' && parts[4] && await yt.channel(req, res, url, parts, root, ch)) return;
    if (parts[3] === 'videos' && parts[4] && parts[5] === 'youtube' && await yt.video(req, res, parts, root, ch, parts[2], parts[4])) return;
    // A voice's own free sample, downloaded once (vp voices preview keeps it on this computer).
    if (parts[3] === 'voice' && parts[4] && req.method === 'GET') {
      const id = parts[4];
      if (!VOICE_ID.test(id)) throw new HttpError(400, 'bad voice id');
      const file = previewFile(id);
      if (!existsSync(file)) await new Promise<void>((ok) => { spawn(process.execPath, [join(PLATFORM, 'cli', 'vp.mjs'), '--channel', root, 'voices', 'preview', id], {cwd: root, stdio: 'ignore', timeout: 30_000}).on('close', () => ok()).on('error', () => ok()); });
      return serveFile(req, res, file);
    }
    // What this video's template decided, and a change for this video only.
    if (parts[3] === 'videos' && parts[4] && parts[5] === 'template') {
      const slug = parts[4];
      if (!SLUG.test(slug)) throw new HttpError(400, 'bad video name');
      const c: Ctx = {channel: parts[2], root, ch, slug}, vdir = at(root, files(root, ch, slug).dir), id = videoTemplate(vdir), lib = platformLibrary(PLATFORM);
      const view = () => { const text = templateText(vdir); return id && text !== undefined ? {id, title: readTemplate(WS_DIR, id, PLATFORM)?.title ?? id, choices: readChoices(text)} : null; };
      if (req.method === 'GET') return send(res, 200, {template: view()});
      if (req.method === 'PUT') {
        if (!view()) throw new HttpError(404, 'this video was not made from a template');
        const change = choicesFrom((await readBody(req)).choices), keys = Object.keys(change);
        if (!keys.length) throw new HttpError(400, 'nothing to change');
        let now: Choices;
        try { now = changeForVideo(vdir, change, lib, true); } catch (e) { throw new HttpError(400, (e as Error).message); }
        const said = choiceTitles(now, lib).filter((x) => keys.includes(x.key)).map((x) => `${x.name}: ${x.title}`);
        const open = keys.filter((k) => !(k in now));
        applyTemplate(c);
        chat.queue(c, `For this video only, I changed what the template decides. ${[...said, ...open.map((k) => `${k}: ask me`)].join('. ')}. Redo only what this touches, and tell me first if something paid must be made again.`);
        return send(res, 200, {template: view()});
      }
    }
    // Mark a video done by hand (finished elsewhere, or no upload needed), or undo it.
    if (parts[3] === 'videos' && parts[4] && parts[5] === 'done' && req.method === 'POST') {
      const slug = parts[4];
      if (!SLUG.test(slug)) throw new HttpError(400, 'bad video name');
      const vdir = at(root, files(root, ch, slug).dir);
      if (!existsSync(vdir)) throw new HttpError(404, `no video ${slug}`);
      const b = await readBody(req);
      setDone(vdir, b.on === false ? null : {at: new Date().toISOString()});
      return send(res, 200, {ok: true});
    }
    // Drop an idea the owner gave up on (hidden, files kept), or restore it. Not while anything runs on it.
    if (parts[3] === 'videos' && parts[4] && parts[5] === 'drop' && req.method === 'POST') {
      const slug = parts[4];
      if (!SLUG.test(slug)) throw new HttpError(400, 'bad video name');
      const vdir = at(root, files(root, ch, slug).dir);
      if (!existsSync(vdir)) throw new HttpError(404, `no video ${slug}`);
      const b = await readBody(req), on = b.on !== false;
      if (on) {
        const sum = videoSummary(parts[2], root, ch, slug);
        if (sum.busy) throw new HttpError(409, `${sum.job ?? 'Something is running'} on this video: drop it when that is done`);
      }
      const reason = typeof b.reason === 'string' ? b.reason.trim().slice(0, 300) : '';
      setDropped(vdir, on ? {at: new Date().toISOString(), ...(reason ? {reason} : {})} : null);
      return send(res, 200, {ok: true});
    }
    if (parts[3] === 'videos' && parts[4] && parts[5] === 'archive' && req.method === 'POST') {
      if (client.remote) throw new HttpError(403, 'archiving is done on the studio computer');
      const b = await readBody(req);
      return send(res, 200, {ok: true, job: archiveJob(parts[2], root, ch, parts[4], b.restore === true)});
    }
    if (parts[3] === 'videos' && parts[4]) {
      const slug = parts[4];
      if (!SLUG.test(slug)) throw new HttpError(400, 'bad video name');
      if (!existsSync(join(root, ch.paths.videos, slug))) throw new HttpError(404, `no video ${slug}`);
      const c: Ctx = {channel: parts[2], root, ch, slug};
      if (!parts[5] && req.method === 'GET') void SYNC?.open(parts[2], slug, {touch: false});
      if (!parts[5] && req.method === 'GET') return send(res, 200, {...videoView(parts[2], root, ch, slug), panels: panelsFor(pctx(slug), 'video')});
      if (parts[5] === 'panels' && parts[6] && parts[7] && req.method === 'GET') return send(res, 200, await panelView(pctx(slug), parts[6], parts[7]));
      if (parts[5] === 'panel-action' && req.method === 'POST') {
        const a = await panelAction(pctx(slug), await readBody(req));
        try { const job = tools.start({...c, ...a}); QUIET.add(job.id); return send(res, 200, {ok: true, job}); } catch (e) { throw new HttpError(409, (e as Error).message); }
      }
      if (parts[5] === 'shot-styles' && req.method === 'GET') return send(res, 200, shotStyles(c).view);
      // check: say what the picks would do; otherwise they are saved in shots.json and the lead reworks those shots.
      if (parts[5] === 'shot-styles' && req.method === 'POST') {
        const b = await readBody(req);
        const changes = b.changes as ShotStyleChanges;
        if (!changes || typeof changes !== 'object' || Array.isArray(changes) || !Object.values(changes).every((x) => x === null || typeof x === 'string')) throw new HttpError(400, 'changes: {"<shot>": "<style>" or null}');
        const r = shotStyles(c, changes);
        if (b.check === true) return send(res, 200, r.view);
        if (chat.busy(c)) throw new HttpError(409, 'The lead is still answering. Save the styles when it has finished.');
        const job = tools.list(root, ch, slug).find((j) => j.status === 'running' || j.status === 'queued');
        if (job) throw new HttpError(409, `wait until "${job.label}" finishes`);
        if (!r.changed.length) return send(res, 200, r.view);
        writeJson(r.file, r.list);
        try { chat.queue(c, shotStylesMessage(r.changed, r.base, r.styles)); }
        catch (e) { chat.note(c, `The styles are saved in the shot list, but the lead could not start: ${(e as Error).message}`); return send(res, 200, {...r.view, warning: (e as Error).message}); }
        return send(res, 200, r.view);
      }
      if (parts[5] === 'images' && !parts[6] && req.method === 'GET') return send(res, 200, imagesBoard(c));
      if (parts[5] === 'images' && parts[6] === 'previews' && req.method === 'POST') { try { return send(res, 200, {ok: true, job: previewsFor(c)}); } catch (e) { throw new HttpError(409, (e as Error).message); } }
      if (parts[5] === 'images' && parts[6] === 'redo' && req.method === 'POST') {
        const b = await readBody(req);
        const image = String(b.image ?? ''), note = String(b.note ?? '').trim().slice(0, 1000);
        const shots: {image?: string; reveal?: {image: string}}[] = readJson(at(root, files(root, ch, slug).shots))?.shots ?? [];
        if (!/^[\w./-]{1,200}$/.test(image) || image.includes('..') || !shots.some((s) => s.image === image || s.reveal?.image === image) || image === 'grid' || image.startsWith('#')) throw new HttpError(400, 'not a painted image of this video');
        if (tools.list(root, ch, slug).some((j) => j.label === `Repaint ${image}` && (j.status === 'running' || j.status === 'queued'))) throw new HttpError(409, 'this image is already being repainted');
        try { const job = tools.start({...c, label: `Repaint ${image}`, args: ['explainer', 'images', slug, '--redo', image, ...(note ? ['--note', note] : [])]}); QUIET.add(job.id); return send(res, 200, {ok: true, job}); }
        catch (e) { throw new HttpError(409, (e as Error).message); }
      }
      if (parts[5] === 'images' && parts[6] === 'approve' && req.method === 'POST') {
        const bd = imagesBoard(c);
        if (!bd.ready) throw new HttpError(409, 'some images are not painted yet');
        const f = files(root, ch, slug), pf = at(root, f.picks), picks = readJson(pf) ?? {};
        picks.images = {title: 'All images approved', at: new Date().toISOString()};
        mkdirSync(dirname(pf), {recursive: true});
        writeJson(pf, picks);
        try { chat.queue(c, 'I went through the images on the board and I am good with all of them. Go on with the build.'); } catch (e) { chat.note(c, `Images approved. The lead could not start: ${(e as Error).message}`); }
        return send(res, 200, {ok: true});
      }
      if (parts[5] === 'chat' && parts[6] === 'stop' && req.method === 'POST') return send(res, 200, {ok: chat.stop(c)});
      // The video's lead: set before its first message only (409 after: the video keeps one agent).
      if (parts[5] === 'chat' && parts[6] === 'lead' && req.method === 'POST') {
        const lead = String((await readBody(req)).lead ?? '').trim();
        if (!LEAD_RE.test(lead)) throw new HttpError(400, 'lead: a model such as opus, codex:gpt-6.2 or agy');
        try { return send(res, 200, chat.setLead(c, lead)); } catch (e) { throw new HttpError(409, (e as Error).message); }
      }
      if (parts[5] === 'chat' && parts[6] === 'queued' && parts[7] && (parts[8] === 'send' && req.method === 'POST' || !parts[8] && req.method === 'DELETE')) {
        try { return send(res, 200, parts[8] === 'send' ? chat.sendNow(c, parts[7]) : chat.unqueue(c, parts[7])); }
        catch (e) { throw new HttpError(409, (e as Error).message); }
      }
      if (parts[5] === 'chat' && !parts[6] && req.method === 'POST') {
        const b = await readBody(req);
        const text = String(b.text ?? '').trim();
        if (!text) throw new HttpError(400, 'empty message');
        // While Claude answers, the message waits in the chat and goes next.
        try { return send(res, 200, chat.queue(c, text, b.about ? String(b.about).slice(0, 20) : undefined, typeof b.tz === 'string' ? b.tz : undefined)); }
        catch (e) { throw new HttpError(409, (e as Error).message); }
      }
      // The step panel: what a step holds now, its earlier versions, and what redoing it would touch.
      if (parts[5] === 'steps' && parts[6] && !parts[7] && req.method === 'GET') return send(res, 200, stepDetail(root, ch, slug, parts[6]));
      // "Still fine": the owner looked at a step whose source changed after it, and keeps it.
      if (parts[5] === 'steps' && parts[6] && parts[7] === 'keep' && req.method === 'POST') {
        try { keepStep(at(root, files(root, ch, slug).checked), parts[6]); } catch (e) { throw new HttpError(400, (e as Error).message); }
        return send(res, 200, {ok: true});
      }
      // Redo a step: a new round starts there; Claude redoes it and then, in order, what depends on it.
      if (parts[5] === 'steps' && parts[6] && parts[7] === 'redo' && req.method === 'POST') {
        const st = CHAT_STEPS.find((x) => x.id === parts[6]);
        if (!st) throw new HttpError(404, 'no such step');
        if (chat.busy(c)) throw new HttpError(409, 'Claude is still answering. Redo when it has finished.');
        const after = downstreamOf(st.id, {scenes: hasScenes(root, ch)}).map((id) => CHAT_STEPS.find((x) => x.id === id)!.name);
        chat.round(c, st.name);
        try {
          return send(res, 200, chat.ask(c, `Redo the ${st.name.toLowerCase()} step: go back to it and do it again with me.${after.length ? ` Then redo, in order, what depends on it: ${after.join(', ')}.` : ''} Paid steps wait for my click.`));
        } catch (e) { throw new HttpError(409, (e as Error).message); }
      }
      if (parts[5] === 'pick' && req.method === 'POST') {
        const b = await readBody(req);
        try { return send(res, 200, pick(c, String(b.message), Number(b.block ?? 0), String(b.option))); }
        catch (e) { throw e instanceof HttpError ? e : new HttpError(409, (e as Error).message); }
      }
      if (parts[5] === 'publish' && req.method === 'POST') {
        const b = await readBody(req);
        try { return send(res, 200, {ok: true, job: await publish(c, String(b.message), Number(b.block ?? 0), b)}); }
        catch (e) { throw e instanceof HttpError ? e : new HttpError(409, (e as Error).message); }
      }
      // Tools the owner starts by hand: a rebuild, Shorts, a Short's upload.
      if (parts[5] === 'tools' && parts[6] && req.method === 'POST') {
        const b = await readBody(req);
        const f = files(root, ch, slug);
        const runs = runsOf(slug);
        // The voice again with the picked voice, after the script changed (paid: the owner's click).
        if (parts[6] === 'voice') {
          const v = pickedVoice(root, f);
          if (!v) throw new HttpError(409, 'pick a voice in the chat first');
          if (!existsSync(at(root, f.shots))) throw new HttpError(409, 'no shot list yet');
          const args = v.id === DRAFT_VOICE ? ['explainer', 'voice', slug, '--draft'] : ['explainer', 'voice', slug, '--voice', v.id, '--confirm'];
          if (v.id !== DRAFT_VOICE) withinCaps(c, 'The full voice', fullVoiceCredits(c));
          try { return send(res, 200, {ok: true, job: tools.start({...c, label: v.id === DRAFT_VOICE ? 'Draft voice' : 'Full voice', args})}); } catch (e) { throw new HttpError(409, (e as Error).message); }
        }
        if (parts[6] === 'short-upload') {
          const id = String(b.short ?? '');
          const cut = (readJson(at(root, f.cuts))?.cuts ?? []).find((x: {id: string}) => String(x.id) === id);
          if (!cut || !existsSync(at(root, f.short(id)))) throw new HttpError(404, 'no such Short (cut it first)');
          if (cut.uploaded) throw new HttpError(409, `Short ${id} is already on YouTube (${cut.uploaded})`);
          const draftVoice = uploadBlocked(root, f);
          if (draftVoice) throw new HttpError(409, draftVoice);
          const shortRec = readJson(join(root, ch.paths.videos, slug, 'publish', `youtube-short-${id}.json`));
          if (Object.values(shortRec?.uploads ?? {}).some((u) => (u as {videoId?: string}).videoId)) throw new HttpError(409, `Short ${id} is already on YouTube`);
          if (tools.list(root, ch, slug).some((j) => j.label === `Upload Short ${id}` && (j.status === 'done' || j.status === 'running' || j.status === 'queued'))) throw new HttpError(409, `Short ${id} was already sent to YouTube`);
          needYoutube(ch);
          const schedule = b.schedule && !isNaN(Date.parse(b.schedule)) ? new Date(b.schedule).toISOString() : undefined;
          return send(res, 200, {ok: true, job: tools.start({...c, label: `Upload Short ${id}`, args: ['publish', slug, '--upload', '--short', id, ...(schedule ? ['--schedule', schedule, '--confirm-schedule'] : [])]})});
        }
        const r = (runs as Record<string, {label: string; args: string[]}>)[parts[6]];
        if (!r) throw new HttpError(404, 'build, draft, shorts, voice or short-upload');
        try { return send(res, 200, {ok: true, job: tools.start({...c, ...r})}); } catch (e) { throw new HttpError(409, (e as Error).message); }
      }
    }
  }
  throw new HttpError(404, 'not found');
};

/** What Setup > Phones and tablets shows. `remote`: asked from a phone, so no pairing secret in the answer. */
const remoteView = (remote: boolean) => {
  const qr = (u: string) => renderSVG(u, {border: 2, pixelSize: 6});
  if (MODE.kind === 'tailscale') {
    const u = TS?.served ?? `https://${MODE.host}`;
    return {mode: 'tailscale', url: u, served: !!TS?.served, command: TS?.served ? undefined : serveCommand(LISTEN_PORT), users: MODE.users, qr: qr(`${process.env.VP_STUDIO_SETUP_URL ?? 'https://yashodharpalkuru.github.io/studio-setup/'}#${new URLSearchParams({studio: u, ...(MODE.users[0] ? {account: MODE.users[0]} : {})})}`)}; // the setup page opens the studio, or shows how to join Tailscale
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
    const tsLogin = req.headers['tailscale-user-login'];
    const proxied = !!PROXY && req.headers['x-vp-proxy'] === PROXY && typeof req.headers['x-vp-peer'] === 'string';
    const peer = proxied ? req.headers['x-vp-peer'] as string : req.socket.remoteAddress;
    const access = checkAccess({host: req.headers.host, remoteAddress: peer, tsLogin: typeof tsLogin === 'string' ? tsLogin : undefined, cookie: req.headers.cookie}, MODE);
    if (!access.ok && MODE.kind === 'lan' && req.method === 'GET' && (req.url ?? '').startsWith('/pair?')) {
      const code = new URL(req.url ?? '/', 'http://x').searchParams.get('code');
      if (!pairOk(code, MODE)) return send(res, 403, '<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width"><title>Not paired</title><p>This pairing code is not valid any more. Scan the QR code again on the studio computer (Setup, Phones and tablets).</p>', 'text/html; charset=utf-8');
      // A page, not a redirect: a phone opens this link from the camera or a chat app (another site), and a SameSite=Strict
      // cookie set on a cross-site redirect is not sent with the redirected request, so the first load read "not paired".
      // Moving on from this page is a same-site navigation, so the cookie goes with it.
      res.writeHead(200, {'set-cookie': pairCookie(MODE.token), 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store'});
      return res.end('<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width"><meta http-equiv=refresh content="0;url=/"><title>Paired</title><p style="font:16px system-ui;padding:24px">Paired. Opening the studio… <a href="/">Open it</a></p>');
    }
    if (!access.ok) {
      if (access.code === 401 && (req.headers.accept ?? '').includes('text/html')) return send(res, 401, `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width"><title>Pair this device</title><p>${access.error}.</p>`, 'text/html; charset=utf-8');
      return send(res, access.code, {error: access.error});
    }
    // The owner's clicks only: an agent on this computer reaches this address too, and must not press the buttons.
    // Asked for every visitor: a phone's headers can be copied, the process behind the connection cannot.
    if (req.method !== 'GET' && req.method !== 'HEAD' && agentsRunning()) {
      const port = proxied ? Number(req.headers['x-vp-peer-port']) : req.socket.remotePort;
      const pid = await processOnPort(port ?? 0);
      if (pid && fromAgent(pid)) return send(res, 403, {error: 'refused: an agent may not use the studio\'s buttons. Stop here and tell the owner it is ready.'});
    }
    await route(req, res, {remote: access.remote, who: access.remote ? access.who : undefined});
  } catch (e) {
    const code = e instanceof HttpError ? e.code : 500;
    if (!res.headersSent) send(res, code, {error: (e as Error).message});
  }
});
server.on('listening', () => {
  const port = PROXY && process.env[PUBLIC_PORT_ENV] ? Number(process.env[PUBLIC_PORT_ENV]) : (server.address() as {port: number}).port;
  LISTEN_PORT = port;
  console.log(`vp studio: http://localhost:${port}`);
  setupRemote(port);
  console.log(`  workspace ${WS_DIR}`);
  for (const c of channels()) console.log(`  channel   ${c.id}`);
  if (!channels().length) console.log('  no channel yet: open the link to set one up');
  if (!UI) console.log('  (UI not built: npm run studio:build in video-platform)');
});
const setupRemote = (port: number) => {
  const showQr = (u: string) => console.log(renderUnicodeCompact(u, {border: 1}).split('\n').map((l) => `    ${l}`).join('\n'));
  if (WANT === 'tailscale') {
    TS = flag('ts-host') ? {bin: 'tailscale', host: String(flag('ts-host')).toLowerCase(), owner: undefined, online: true} : tailscaleInfo(port);
    // --allow-user on the command line, plus allowUsers in the studio's config (kept when the service is reinstalled).
    const users = [...new Set([...many('allow-user'), ...(readStudioConfig().allowUsers ?? []), ...(TS?.owner ? [TS.owner] : [])])];
    if (!TS) { console.log('  --remote: Tailscale not found or not signed in. Install it on this computer and your phone, sign in to both, then restart.'); return; }
    if (!users.length) { console.log('  --remote: could not read your tailnet login: pass --allow-user <your login>'); return; }
    MODE = {kind: 'tailscale', host: TS.host, users};
    const u = TS.served ?? `https://${TS.host}`;
    console.log(`  phones    ${u}  (tailnet logins: ${users.join(', ')})`);
    if (!TS.served) console.log(`            not published yet: run once on this computer: ${serveCommand(port)}`);
    else showQr(u);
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
/** Jobs the last studio left running died with it (a deploy restarts the studio): the safe steps start again on their
    own (Tools.resume), and each video's chat hears what happened. A resumed job wakes Claude when it ends, as any job. */
const resumeLeftJobs = () => {
  for (const c of channels()) {
    let ch: Channel;
    try { ch = loadChannelAt(c.root); } catch { continue; }
    let out: Resumed[] = [];
    try { out = tools.resume({channel: c.id, root: c.root, ch}); } catch (e) { console.log(`vp studio: ${c.id}: could not look at the jobs left running: ${(e as Error).message}`); continue; }
    for (const r of out) {
      console.log(`vp studio: ${c.id}/${r.old.slug}: "${r.old.label}" was running when the studio stopped: ${r.job ? `started again (${r.job.id})` : `left stopped${r.error ? ` (${r.error})` : ''}`}`);
      if (r.old.slug === CHANNEL_JOBS || r.late) continue;
      const ctx: Ctx = {channel: c.id, root: c.root, ch, slug: r.old.slug};
      try {
        if (r.job) {
          if (r.job.label === 'Shot previews') QUIET.add(r.job.id);
          chat.note(ctx, `The studio restarted (an update) while "${r.old.label}" was running, so it started again by itself${r.old.command.includes(' scenes ') ? ': the scenes it had already finished are kept, the one it was in the middle of is made again' : ''}. Job ${r.job.id}; you will hear when it ends.`);
        } else {
          const msg = `The studio restarted while "${r.old.label}" was running, so it stopped${r.error ? ` and was not started again (${r.error})` : ''}.`;
          const st = chat.queue(ctx, `${msg}\nStop here: do not start the next step and do not work around it. In one sentence, tell the owner the restart stopped it and that Retry on this message runs it again. Wait for them.`);
          const mine = [...st.messages].reverse().find((m) => m.role === 'you' && m.text.startsWith(msg));
          if (mine) chat.patch(ctx, mine.id, (m) => { m.job = r.old.id; });
        }
      } catch (e) { console.log(`vp studio: could not tell the chat about ${r.old.id}: ${(e as Error).message}`); }
    }
  }
};
setTimeout(resumeLeftJobs, 3000).unref();
/** What the studio page shows about the studio itself. */
const STARTED = new Date().toISOString();
function studioInfo() {
  const svc = serviceState();
  const asService = process.env[SERVICE_ENV] === '1';
  const working = [chat.busyAny() ? 'The lead' : '', tools.active ? `${tools.active} job${tools.active > 1 ? 's' : ''}` : ''].filter(Boolean).join(', ');
  return {pid: process.pid, startedAt: STARTED, port: LISTEN_PORT, asService, service: {supported: svc.supported, installed: svc.installed}, ...(process.env[LAUNCHER_ENV] ? {launcher: process.env[LAUNCHER_ENV]} : {}),
    canRestart: asService || process.platform !== 'win32', ...(working ? {working} : {})};
}
/** Restart: under the service, exit with RESTART_CODE and it starts the studio again; otherwise start a copy that
    waits for the port to be free. Stop: exit cleanly (the service leaves it stopped). */
function quit(how: 'restart' | 'stop') {
  console.log(`vp studio: ${how} from the page`);
  if (how === 'restart' && process.env[SERVICE_ENV] !== '1') {
    const log = join(WS_DIR, '.studio.log');
    const out = createWriteStream(log, {flags: 'a'});
    out.on('open', async (fd) => {
      await closeStore(); // the new studio starts after this one gave its leases back
      spawn('/bin/sh', ['-c', 'sleep 2; exec "$0" "$@"', process.execPath, process.env.VP_BIN ?? fileURLToPath(new URL('./vp.mjs', import.meta.url)), 'studio', ...args], {detached: true, stdio: ['ignore', fd, fd], cwd: process.cwd(), env: process.env}).unref();
      server.close(); setTimeout(() => process.exit(0), 500);
    });
    return;
  }
  server.close();
  void closeStore().then(() => setTimeout(() => process.exit(how === 'restart' ? RESTART_CODE : 0), 500));
}
for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => { console.log(`vp studio: ${sig}, stopping`); server.close(); void closeStore().then(() => setTimeout(() => process.exit(0), 1500)); });
