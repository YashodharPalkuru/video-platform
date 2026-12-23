/** The owner's buttons that start work: picks, the upload, builds, the voice. */
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {at, DRAFT_VOICE, files, pickedVoice, readJson, uploadBlocked} from '../files';
import {HttpError, readBody, send} from '../http';
import {runsOf, tools} from '../jobs';
import {fullVoiceCredits, pick, withinCaps} from '../pick';
import {publish} from '../publish';
import {needYoutube} from '../youtube-login';
import type {Route, VideoRequest} from './table';

export const videoActionsRoutes: Route<VideoRequest>[] = [
  {path: 'pick', handle: async ({req, res, c}) => {
    if (req.method === 'POST') {
      const b = await readBody(req);
      try { return send(res, 200, pick(c, String(b.message), Number(b.block ?? 0), String(b.option))); }
      catch (e) { throw e instanceof HttpError ? e : new HttpError(409, (e as Error).message); }
    }
    return false;
  }},
  {path: 'publish', handle: async ({req, res, c}) => {
    if (req.method === 'POST') {
      const b = await readBody(req);
      try { return send(res, 200, {ok: true, job: await publish(c, String(b.message), Number(b.block ?? 0), b)}); }
      catch (e) { throw e instanceof HttpError ? e : new HttpError(409, (e as Error).message); }
    }
    return false;
  }},
  {path: 'tools', handle: async ({req, res, parts, root, ch, slug, c}) => {
    // Tools the owner starts by hand: a rebuild, Shorts, a Short's upload.
    if (parts[6] && req.method === 'POST') {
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
        const draftVoice = uploadBlocked(root, f, id);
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
    return false;
  }},
];
