/** The chat with the lead, and the steps the owner keeps or redoes. */
import {keepStep} from '../../../src/explainer/keep';
import {CHAT_STEPS, downstreamOf} from '../../../src/explainer/progress';
import {LEAD_RE} from '../agents';
import {at, files, hasScenes} from '../files';
import {HttpError, readBody, send} from '../http';
import {tools} from '../jobs';
import {message, withAttached} from '../message';
import {chat} from '../lead';
import {stepDetail} from '../step-panel';
import type {Route, VideoRequest} from './table';

export const videoChatRoutes: Route<VideoRequest>[] = [
  {path: 'chat', handle: async ({req, res, parts, c}) => {
    if (parts[6] === 'stop' && req.method === 'POST') return send(res, 200, {ok: chat.stop(c)});
    // The video's lead: set before its first message only (409 after: the video keeps one agent).
    if (parts[6] === 'lead' && req.method === 'POST') {
      const lead = String((await readBody(req)).lead ?? '').trim();
      if (!LEAD_RE.test(lead)) throw new HttpError(400, 'lead: a model such as opus, codex:gpt-6.2 or agy');
      try { return send(res, 200, chat.setLead(c, lead)); } catch (e) { throw new HttpError(409, (e as Error).message); }
    }
    // The lead's plan ran out and the owner lets another AI carry on: the stopped step runs again, or their message goes again.
    if (parts[6] === 'take-over' && req.method === 'POST') {
      const b = await readBody(req);
      try { const r = chat.takeOver(c, String(b.message ?? ''), String(b.lead ?? '')); if (r.job) tools.retry({...c, id: r.job}); return send(res, 200, chat.view(c)); }
      catch (e) { throw new HttpError(409, (e as Error).message); }
    }
    if (parts[6] === 'queued' && parts[7] && (parts[8] === 'send' && req.method === 'POST' || !parts[8] && req.method === 'DELETE')) {
      try { return send(res, 200, parts[8] === 'send' ? chat.sendNow(c, parts[7]) : chat.unqueue(c, parts[7])); }
      catch (e) { throw new HttpError(409, (e as Error).message); }
    }
    if (!parts[6] && req.method === 'POST') {
      const b = await readBody(req);
      const text = message(b.text);
      if (!text && !(Array.isArray(b.files) && b.files.length)) throw new HttpError(400, 'empty message');
      // While Claude answers, the message waits in the chat and goes next.
      try { return send(res, 200, withAttached(c, b.files, (files) => chat.queue(c, text, b.about ? String(b.about).slice(0, 60) : undefined, typeof b.tz === 'string' ? b.tz : undefined, files))); }
      catch (e) { throw e instanceof HttpError ? e : new HttpError(409, (e as Error).message); }
    }
    return false;
  }},
  {path: 'steps', handle: async ({req, res, parts, root, ch, slug, c}) => {
    // The step panel: what a step holds now, its earlier versions, and what redoing it would touch.
    if (parts[6] && !parts[7] && req.method === 'GET') return send(res, 200, stepDetail(root, ch, slug, parts[6]));
    // "Still fine": the owner looked at a step whose source changed after it, and keeps it.
    if (parts[6] && parts[7] === 'keep' && req.method === 'POST') {
      try { keepStep(at(root, files(root, ch, slug).checked), parts[6]); } catch (e) { throw new HttpError(400, (e as Error).message); }
      return send(res, 200, {ok: true});
    }
    // Redo a step: a new round starts there; Claude redoes it and then, in order, what depends on it.
    if (parts[6] && parts[7] === 'redo' && req.method === 'POST') {
      const st = CHAT_STEPS.find((x) => x.id === parts[6]);
      if (!st) throw new HttpError(404, 'no such step');
      if (chat.busy(c)) throw new HttpError(409, 'Claude is still answering. Redo when it has finished.');
      const after = downstreamOf(st.id, {scenes: hasScenes(root, ch)}).map((id) => CHAT_STEPS.find((x) => x.id === id)!.name);
      chat.round(c, st.name);
      try {
        return send(res, 200, chat.ask(c, `Redo the ${st.name.toLowerCase()} step: go back to it and do it again with me.${after.length ? ` Then redo, in order, what depends on it: ${after.join(', ')}.` : ''} Paid steps wait for my click.`));
      } catch (e) { throw new HttpError(409, (e as Error).message); }
    }
    return false;
  }},
];
