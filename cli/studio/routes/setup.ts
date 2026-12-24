/** Settings: accounts, checks, storage, the microphone, and the studio itself. */
import {spawnSync} from 'node:child_process';
import {chmodSync, existsSync, mkdirSync, writeFileSync} from 'node:fs';
import {dirname, isAbsolute, join} from 'node:path';
import {agentChecks, agentStatus} from '../../../src/agents/setup';
import {hostOs} from '../../../src/host/os';
import {platformPins} from '../../../src/scaffold/channel';
import {scenesDir, scenesState} from '../../../src/scaffold/scenes';
import {AI_PROVIDERS, aiKeyStatus, type AiProvider, applyAiKeys, removeAiKey, setAiKey} from '../../../src/studio/aikeys';
import {loadChannelAt} from '../../../src/studio/channels';
import {spendCheck} from '../../../src/ledger/budget';
import {resolvePricing} from '../../../src/ledger/prices';
import {appendCostEntry, readCostLedger} from '../../../src/ledger/store';
import {dictationStatus} from '../../../src/studio/dictation';
import {choose, download, engineViews, hear} from '../../../src/studio/dictation-engines';
import {readEnvFile} from '../../../src/studio/profile';
import {machineChecks, scenesChecks} from '../../../src/studio/setup';
import {setArchive} from '../../../src/studio/workspaces';
import {claudeNow} from '../agents';
import {HttpError, readBody, send} from '../http';
import {quit, studioInfo} from '../lifecycle';
import {storageView} from '../storage';
import {channels, PLATFORM, SYNC, WS_DIR} from '../workspace';
import type {Request, Route} from './table';

export const setupRoutes: Route<Request>[] = [
  {path: 'storage', handle: async ({req, res, client}) => {
    // Settings › This computer: where finished videos' renders go, and each video's share of this computer's disk.
    if (req.method === 'GET') return send(res, 200, storageView());
    if (req.method === 'PUT') {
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
    return false;
  }},
  {path: 'studio', handle: async ({req, res, parts, client}) => {
    // The studio itself: how long it has run, whether it is this computer's service, and Restart / Stop.
    if (!parts[2] && req.method === 'GET') return send(res, 200, studioInfo());
    if ((parts[2] === 'restart' || parts[2] === 'stop') && req.method === 'POST') {
      const b = await readBody(req);
      const info = studioInfo();
      // Only on this computer: a phone has no way to start it again (the launcher answers on this computer only).
      if (parts[2] === 'stop' && client.remote) throw new HttpError(403, 'Stop works on the studio computer only: from a phone you could not start it again. Use Restart.');
      if (info.working && !b.force) throw new HttpError(409, `The lead is answering or a job is running (${info.working}): wait for it, or stop it first`);
      if (parts[2] === 'restart' && !info.canRestart) throw new HttpError(409, 'this studio cannot restart itself here: stop it and start it again with vp studio');
      send(res, 200, {ok: true, action: parts[2]});
      setTimeout(() => quit(parts[2] as 'restart' | 'stop'), 300);
      return true;
    }
    return false;
  }},
  {path: 'ai-keys', handle: async ({req, res, parts}) => {
    // Plan or API key for Claude, ChatGPT and Gemini, for the whole studio. The key itself is never sent back.
    if (!parts[2] && req.method === 'GET') return send(res, 200, {providers: aiKeyStatus(WS_DIR)});
    if (parts[2] && (req.method === 'PUT' || req.method === 'DELETE')) {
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
    return false;
  }},
  {path: 'claude-login', handle: async ({req, res}) => {
    // Sign in to Claude from Settings: Claude Code's own sign-in, in a Terminal window on the studio computer (it opens the
    // browser there). The page then checks again until it is signed in.
    if (req.method === 'POST') {
      const st = claudeNow(true);
      if (!st.available) throw new HttpError(409, 'Claude Code is not installed yet: press Install everything on the studio setup page');
      if (st.signedIn) return send(res, 200, {ok: true, signedIn: true});
      if (hostOs() !== 'darwin') throw new HttpError(409, `On the studio computer, run in a terminal: "${st.bin}" auth login`);
      const f = join(WS_DIR, '.studio', 'claude-sign-in.command');
      mkdirSync(dirname(f), {recursive: true});
      writeFileSync(f, `#!/bin/sh\n# Made by the studio's Settings: Claude Code's own sign-in (your Claude plan).\nclear\necho "Signing in to Claude for the studio. A browser opens: sign in, then come back to the studio."\n"${st.bin}" auth login\necho\necho "Done. You can close this window."\n`);
      chmodSync(f, 0o755);
      spawnSync('open', ['-a', 'Terminal', f]);
      return send(res, 200, {ok: true, opened: true});
    }
    return false;
  }},
  {path: 'setup', handle: async ({req, res, url}) => {
    if (req.method === 'GET') {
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
    return false;
  }},
  {path: 'dictation', handle: async ({req, res, parts, url}) => {
    // What turns talking into text: the choice, and what each one still needs.
    const keys = keysFor(url.searchParams.get('channel'));
    const view = () => { const engines = engineViews(keys), e = engines.find((x) => x.chosen)!; return {ready: e.ready || dictationStatus().ready, engine: e.id, ...(e.ready ? {} : {fix: e.fix}), engines}; };
    if (!parts[2] && req.method === 'GET') return send(res, 200, view());
    if (req.method !== 'POST' || !parts[2]) return false;
    const id = String((await readBody(req)).id ?? '');
    try { if (parts[2] === 'choose') choose(id, keys); else if (parts[2] === 'download') download(id); else return false; } catch (e) { throw new HttpError(409, (e as Error).message); }
    return send(res, 200, view());
  }},
  {path: 'transcribe', handle: async ({req, res, url}) => {
    // The mic: audio from the browser → text.
    if (req.method === 'POST') {
      const chunks: Buffer[] = []; let n = 0;
      for await (const c of req) { n += (c as Buffer).length; if (n > 25e6) throw new HttpError(413, 'recording too long (25 MB)'); chunks.push(c as Buffer); }
      if (!n) throw new HttpError(400, 'no audio');
      const channel = url.searchParams.get('channel'), seconds = Math.min(3600, Math.max(0, Number(url.searchParams.get('seconds')) || 0));
      const cost = (perMinute: number) => +(perMinute * seconds / 60).toFixed(6);
      try {
        const h = await hear(Buffer.concat(chunks), {type: req.headers['content-type'], lang: url.searchParams.get('lang') ?? undefined, live: url.searchParams.get('live') === '1', keys: keysFor(channel),
          barred: (e) => { const c = ledgerOf(channel); return c ? spendCheck(cost(e.perMinute), DICTATION, readCostLedger(c.file), c.ch.budget.spend, resolvePricing(c.ch.costs))[0] : undefined; }});
        const c = h.online && ledgerOf(channel);
        if (h.online && c) appendCostEntry(c.file, {at: new Date().toISOString(), provider: h.online.company.toLowerCase(), kind: 'dictation', slug: DICTATION, seconds, usd: cost(h.online.perMinute), note: 'talking instead of typing'});
        return send(res, 200, {text: h.text, ...(h.instead ? {note: h.instead} : {})});
      } catch (e) { throw new HttpError((e as {code?: number}).code === 409 ? 409 : 500, (e as Error).message); }
    }
    return false;
  }},
];

/** The ledger's name for talking: it belongs to no video. */
const DICTATION = 'dictation';
const channelAt = (id: string | null) => channels().find((c) => c.id === id) ?? channels()[0];
/** The channel's own keys over the studio's. Without a channel (Settings, a new channel) the first one's count. */
const keysFor = (id: string | null) => { const c = channelAt(id); return {...process.env, ...(c ? readEnvFile(c.root) : {})}; };
const ledgerOf = (id: string | null) => { const c = channelAt(id); if (!c) return undefined; const ch = loadChannelAt(c.root); return {ch, file: join(c.root, ch.paths.ledger)}; };
