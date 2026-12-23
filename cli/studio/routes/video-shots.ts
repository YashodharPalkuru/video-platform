/** The Shots and Images steps: a style per shot, and the image board. */
import {mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
import {writeJson} from '../../../src/studio/json';
import {type ShotStyleChanges, shotStylesMessage} from '../../../src/studio/shot-styles';
import {imagesBoard} from '../board';
import {at, files, readJson} from '../files';
import {HttpError, readBody, send} from '../http';
import {previewsFor, QUIET, tools} from '../jobs';
import {chat} from '../lead';
import {shotStyles} from '../styles';
import type {Route, VideoRequest} from './table';

export const videoShotsRoutes: Route<VideoRequest>[] = [
  {path: 'shot-styles', handle: async ({req, res, root, ch, slug, c}) => {
    if (req.method === 'GET') return send(res, 200, shotStyles(c).view);
    // check: say what the picks would do; otherwise they are saved in shots.json and the lead reworks those shots.
    if (req.method === 'POST') {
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
    return false;
  }},
  {path: 'images', handle: async ({req, res, parts, root, ch, slug, c}) => {
    if (!parts[6] && req.method === 'GET') return send(res, 200, imagesBoard(c));
    if (parts[6] === 'previews' && req.method === 'POST') { try { return send(res, 200, {ok: true, job: previewsFor(c)}); } catch (e) { throw new HttpError(409, (e as Error).message); } }
    if (parts[6] === 'redo' && req.method === 'POST') {
      const b = await readBody(req);
      const image = String(b.image ?? ''), note = String(b.note ?? '').trim().slice(0, 1000);
      const shots: {image?: string; reveal?: {image: string}}[] = readJson(at(root, files(root, ch, slug).shots))?.shots ?? [];
      if (!/^[\w./-]{1,200}$/.test(image) || image.includes('..') || !shots.some((s) => s.image === image || s.reveal?.image === image) || image === 'grid' || image.startsWith('#')) throw new HttpError(400, 'not a painted image of this video');
      if (tools.list(root, ch, slug).some((j) => j.label === `Repaint ${image}` && (j.status === 'running' || j.status === 'queued'))) throw new HttpError(409, 'this image is already being repainted');
      try { const job = tools.start({...c, label: `Repaint ${image}`, args: ['explainer', 'images', slug, '--redo', image, ...(note ? ['--note', note] : [])]}); QUIET.add(job.id); return send(res, 200, {ok: true, job}); }
      catch (e) { throw new HttpError(409, (e as Error).message); }
    }
    if (parts[6] === 'approve' && req.method === 'POST') {
      const bd = imagesBoard(c);
      if (!bd.ready) throw new HttpError(409, 'some images are not painted yet');
      const f = files(root, ch, slug), pf = at(root, f.picks), picks = readJson(pf) ?? {};
      picks.images = {title: 'All images approved', at: new Date().toISOString()};
      mkdirSync(dirname(pf), {recursive: true});
      writeJson(pf, picks);
      try { chat.queue(c, 'I went through the images on the board and I am good with all of them. Go on with the build.'); } catch (e) { chat.note(c, `Images approved. The lead could not start: ${(e as Error).message}`); }
      return send(res, 200, {ok: true});
    }
    return false;
  }},
];
