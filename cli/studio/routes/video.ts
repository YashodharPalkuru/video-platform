/** A video's page: the video, its panels, its template, done, dropped, archived. */
import {platformLibrary} from '../../../src/library/library';
import {setDone, setDropped} from '../../../src/series/series';
import {type Choices, choicesFrom, choiceTitles, readChoices} from '../../../src/templates/choices';
import {changeForVideo, readTemplate, videoTemplate} from '../../../src/templates/templates';
import {at, files} from '../files';
import {HttpError, readBody, send} from '../http';
import {QUIET, tools} from '../jobs';
import {chat} from '../lead';
import {panelAction, panelCtx, panelsFor, panelView} from '../panels';
import {archiveJob} from '../storage';
import {applyTemplate, templateText} from '../templates';
import {videoSummary, videoView} from '../video';
import {PLATFORM, SYNC, WS_DIR} from '../workspace';
import type {Route, VideoRequest} from './table';

export const videoRoutes: Route<VideoRequest>[] = [
  {path: '', handle: async ({req, res, channel, root, ch, slug, c}) => {
    if (req.method === 'GET') void SYNC?.open(channel, slug, {touch: false});
    if (req.method === 'GET') return send(res, 200, {...videoView(channel, root, ch, slug), panels: panelsFor(panelCtx(c), 'video')});
    return false;
  }},
  {path: 'panels', handle: async ({req, res, parts, c}) => {
    if (parts[6] && parts[7] && req.method === 'GET') return send(res, 200, await panelView(panelCtx(c), parts[6], parts[7]));
    return false;
  }},
  {path: 'panel-action', handle: async ({req, res, c}) => {
    if (req.method === 'POST') {
      const a = await panelAction(panelCtx(c), await readBody(req));
      try { const job = tools.start({...c, ...a}); QUIET.add(job.id); return send(res, 200, {ok: true, job}); } catch (e) { throw new HttpError(409, (e as Error).message); }
    }
    return false;
  }},
  {path: 'template', handle: async ({req, res, root, ch, slug, c}) => {
    // What this video's template decided, and a change for this video only.
    const vdir = at(root, files(root, ch, slug).dir), id = videoTemplate(vdir), lib = platformLibrary(PLATFORM, root);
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
    return false;
  }},
  {path: 'done', handle: async ({req, res, root, ch, slug}) => {
    // Mark a video done by hand (finished elsewhere, or no upload needed), or undo it.
    if (req.method === 'POST') {
      const vdir = at(root, files(root, ch, slug).dir);
      const b = await readBody(req);
      setDone(vdir, b.on === false ? null : {at: new Date().toISOString()});
      return send(res, 200, {ok: true});
    }
    return false;
  }},
  {path: 'drop', handle: async ({req, res, channel, root, ch, slug}) => {
    // Drop an idea the owner gave up on (hidden, files kept), or restore it. Not while anything runs on it.
    if (req.method === 'POST') {
      const vdir = at(root, files(root, ch, slug).dir);
      const b = await readBody(req), on = b.on !== false;
      if (on) {
        const sum = videoSummary(channel, root, ch, slug);
        if (sum.busy) throw new HttpError(409, `${sum.job ?? 'Something is running'} on this video: drop it when that is done`);
      }
      const reason = typeof b.reason === 'string' ? b.reason.trim().slice(0, 300) : '';
      setDropped(vdir, on ? {at: new Date().toISOString(), ...(reason ? {reason} : {})} : null);
      return send(res, 200, {ok: true});
    }
    return false;
  }},
  {path: 'archive', handle: async ({req, res, client, channel, root, ch, slug}) => {
    if (req.method === 'POST') {
      if (client.remote) throw new HttpError(403, 'archiving is done on the studio computer');
      const b = await readBody(req);
      return send(res, 200, {ok: true, job: archiveJob(channel, root, ch, slug, b.restore === true)});
    }
    return false;
  }},
];
