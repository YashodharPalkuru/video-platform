/** A channel's settings: profile, models, instructions, example styles, keys. */
import {createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {basename, join, relative} from 'node:path';
import {agentStatus} from '../../../src/agents/setup';
import {platformLibrary} from '../../../src/library/library';
import type {ChannelProfile, Models} from '../../../src/studio/api-types';
import {channelMaterial, claudeOnce, instructionsPrompt, markdownFrom} from '../../../src/studio/onboard';
import {KEY_CATALOGUE, keyStatus, readModels, readProfile, setChannelKey, writeModels, writeProfile} from '../../../src/studio/profile';
import {choiceProblems} from '../../../src/templates/choices';
import {readTemplate} from '../../../src/templates/templates';
import {clientFile, loadClient, loadToken} from '../../../src/youtube/auth';
import {accountFor} from '../../youtube-session';
import {claudeNow, claudeRun, LEAD_RE, runnerFor} from '../agents';
import {withSection} from '../channel-text';
import {readJson} from '../files';
import {HttpError, readBody, send} from '../http';
import {tools} from '../jobs';
import {styleSpecs} from '../styles';
import {CHANNEL_JOBS, PLATFORM, WS_DIR} from '../workspace';
import {needYoutube, savedAccount} from '../youtube-login';
import type {ChannelRequest, Route} from './table';

export const channelSettingsRoutes: Route<ChannelRequest>[] = [
  {path: 'settings', handle: async ({req, res, channel, root, ch}) => {
    if (req.method === 'GET') {
      const profile = readProfile(root);
      const tok = (() => { try { return loadToken(accountFor(ch)); } catch { return null; } })();
      const st = claudeNow();
      const ag = (id: 'codex' | 'agy') => { const s = agentStatus(id, WS_DIR); return s.available ? (s.signedIn === false ? `Installed, not signed in (${s.login})` : `Signed in`) : 'Not installed'; };
      return send(res, 200, {id: channel, root, profile, keys: keyStatus(root, profile), instructions: existsSync(join(root, 'CLAUDE.md')) ? readFileSync(join(root, 'CLAUDE.md'), 'utf8') : '',
        models: readModels(root), youtube: {connected: !!tok, client: (() => { try { loadClient(); return true; } catch { return false; } })(), clientFile: clientFile(),
          ...(tok?.signedInAt ? {signedInAt: tok.signedInAt} : {}), ...(savedAccount(tok) ? {account: savedAccount(tok)} : {}), ...(ch.youtube.channelId ? {lockedTo: ch.youtube.channelId} : {})},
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
    return false;
  }},
  {path: 'profile', handle: async ({req, res, root}) => {
    if (req.method === 'PUT') {
      const problems = writeProfile(root, (await readBody(req)) as ChannelProfile);
      if (problems.length) throw new HttpError(400, problems.join('; '));
      return send(res, 200, {ok: true, profile: readProfile(root)});
    }
    return false;
  }},
  {path: 'models', handle: async ({req, res, parts, root}) => {
    // Settings' Test button: one tiny ask on the model a job would use, so a sign-in or quota problem shows before a video.
    if (parts[4] === 'test' && req.method === 'POST') {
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
    if (req.method === 'PUT') {
      const b = (await readBody(req)) as Models;
      if (b.style) for (const [id, use] of [...(b.style.main ? [[b.style.main, 'video']] : []), ...(b.style.guests ?? []).map((g) => [g, 'guest'])]) {
        const st = styleSpecs().get(id);
        if (!st) throw new HttpError(400, `no style ${id}`);
        if (use === 'video' ? !st.uses.includes('video') : !st.uses.some((u) => u !== 'video')) throw new HttpError(400, `${st.title} is made for ${st.uses.join(' and ')} use, not as a ${use === 'video' ? 'main' : 'guest'} style`);
      }
      if (b.defaults) {
        const {template, ...rest} = b.defaults, bad = choiceProblems(rest, platformLibrary(PLATFORM, root));
        if (template && !readTemplate(WS_DIR, template, PLATFORM)) bad.push(`no template ${template}`);
        if (bad.length) throw new HttpError(400, bad.join('; '));
      }
      const problems = writeModels(root, b);
      if (problems.length) throw new HttpError(400, problems.join('; '));
      return send(res, 200, {ok: true, models: readModels(root)});
    }
    return false;
  }},
  {path: 'instructions', handle: async ({req, res, root}) => {
    if (req.method === 'PUT') {
      const b = await readBody(req);
      if (typeof b.text !== 'string') throw new HttpError(400, 'text: the instructions as a string');
      const text = b.text;
      if (text.length > 100_000) throw new HttpError(413, 'too long');
      writeFileSync(join(root, 'CLAUDE.md'), text.endsWith('\n') ? text : text + '\n');
      return send(res, 200, {ok: true});
    }
    return false;
  }},
  {path: 'instructions-draft', handle: async ({req, res, root, ch}) => {
    // Claude rewrites the instructions from the brief, the style guides and the YouTube channel; the owner reviews and saves.
    if (req.method === 'POST') {
      const b = await readBody(req);
      const m = channelMaterial(root);
      const text = await claudeOnce({...claudeRun(root), step: 'channel instructions'}, instructionsPrompt(m, typeof b.ask === 'string' ? b.ask : undefined), root).catch((e) => { throw new HttpError(502, (e as Error).message); });
      return send(res, 200, {text: withSection(m.instructions || `# ${ch.name}\n`, markdownFrom(text)), sources: {brief: !!m.brief, youtube: !!m.youtube, styles: m.styles.map((x) => x.id)}});
    }
    return false;
  }},
  {path: 'style-upload', handle: async ({req, res, url, channel, root, ch}) => {
    // Example videos and the owner's YouTube channel → style guides (a channel job: vp style).
    // An example video uploaded from this browser or phone (raw body; ?name=file.mp4), studied like a link.
    if (req.method === 'PUT') {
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
      return send(res, 200, {ok: true, job: tools.start({channel, root, ch, slug: CHANNEL_JOBS, label: 'Study an example video', args: ['style', 'add', relative(root, file), '--id', id, '--remove-source']})});
    }
    return false;
  }},
  {path: 'style', handle: async ({req, res, channel, root, ch}) => {
    if (req.method === 'POST') {
      const b = await readBody(req);
      const src = typeof b.url === 'string' ? b.url.trim() : '';
      if (b.youtube === true) { needYoutube(ch); return send(res, 200, {ok: true, job: tools.start({channel, root, ch, slug: CHANNEL_JOBS, label: 'Read my YouTube channel', args: ['style', 'youtube']})}); }
      if (!/^https?:\/\/\S+$/.test(src)) throw new HttpError(400, 'url: a link to the example video (YouTube or any page yt-dlp can read)');
      const sid = typeof b.id === 'string' && /^[a-z0-9][a-z0-9-]{0,47}$/.test(b.id) ? b.id : undefined;
      return send(res, 200, {ok: true, job: tools.start({channel, root, ch, slug: CHANNEL_JOBS, label: 'Study an example video', args: ['style', 'add', src, ...(sid ? ['--id', sid] : [])]})});
    }
    return false;
  }},
  {path: 'keys', handle: async ({req, res, parts, root}) => {
    if (parts[4] && req.method === 'PUT') {
      if (!KEY_CATALOGUE.some((k) => k.name === parts[4])) throw new HttpError(400, `unknown key ${parts[4]}`);
      const b = await readBody(req);
      setChannelKey(root, parts[4], String(b.value ?? '').slice(0, 500));
      return send(res, 200, {ok: true, keys: keyStatus(root, readProfile(root))});
    }
    return false;
  }},
];
