/** Templates and the libraries they pick from (/api/library, /api/templates). */
import {existsSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {formatCards, libraryVoices, platformLibrary} from '../../../src/library/library';
import {shelf} from '../../../src/library/shelf';
import {bibleFile, readVideoSeries} from '../../../src/series/series';
import {videoTitle} from '../../../src/studio/channels';
import {claudeOnce} from '../../../src/studio/onboard';
import {
  copyPreviews, draftFromExamplePrompt, draftFromVideoPrompt, listTemplates, markdownOnly, readTemplate, saveTemplate,
  type TalkMsg, talkPrompt, templateFile, templateFrom, templateId, videoMaterial,
} from '../../../src/templates/templates';
import {claudeRun} from '../agents';
import {HttpError, readBody, send, serveFile, SLUG} from '../http';
import {checkChoices, withPoster} from '../templates';
import {channelById, PLATFORM, WS_DIR} from '../workspace';
import type {Request, Route} from './table';

export const templatesRoutes: Route<Request>[] = [
  {path: 'library', handle: async ({req, res, url, parts}) => {
    // The libraries a template picks from; with a channel, its own voices come first.
    if (parts[2] === 'formats' && req.method === 'GET') return send(res, 200, {formats: formatCards(PLATFORM)});
    // The same libraries with clips to watch: the picker inside a video.
    if (parts[2] === 'shelf' && req.method === 'GET') return send(res, 200, shelf(WS_DIR, PLATFORM));
    if (!parts[2] && req.method === 'GET') {
      const c = url.searchParams.get('channel');
      const {root, ch} = c ? channelById(c) : {root: WS_DIR, ch: {}};
      return send(res, 200, {...platformLibrary(PLATFORM, c ? root : undefined), voices: libraryVoices(root, ch)});
    }
    return false;
  }},
  {path: 'templates', handle: async ({req, res, url, parts, client}) => {
    // Templates (workspace level): list, read, save, new; Claude drafts one from words, a style guide, another template, or a finished video.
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
      const nid = templateId(WS_DIR, title, PLATFORM);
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
    return false;
  }},
];
