/** A video's page: the video, its panels, its set-up, done, dropped, archived. */
import {platformLibrary} from '../../../src/library/library';
import {setDone, setDropped} from '../../../src/series/series';
import {CHOICE_KEYS, CHOICES, choicesFrom, choiceTitles, type Choices} from '../../../src/templates/choices';
import {channelChoices} from '../../../src/templates/defaults';
import {changeForVideo, readTemplate, saveTemplate, switchTemplate, templateFromChoices, templateId, videoChoices, videoTemplate} from '../../../src/templates/templates';
import {at, files} from '../files';
import {HttpError, readBody, send} from '../http';
import {QUIET, tools} from '../jobs';
import {chat} from '../lead';
import {panelAction, panelCtx, panelsFor, panelView} from '../panels';
import {archiveJob} from '../storage';
import {applyTemplate, checkChoices, settingUp} from '../templates';
import {setupView, suggestSetup} from '../video-setup';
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
  {path: 'setup', handle: async ({req, res, parts, root, ch, slug, c}) => {
    // What this video is made with; a change, or another template, for this video only; and what would suit its story.
    if (parts[6] === 'fit' && req.method === 'POST') {
      suggestSetup(c);
      return send(res, 200, setupView(c));
    }
    // Save a set-up as a template: known choices and a name, nothing else, so it works from a phone too.
    if (parts[6] === 'template' && req.method === 'POST') {
      const b = await readBody(req), title = typeof b.title === 'string' ? b.title.replace(/\s+/g, ' ').trim().slice(0, 80) : '';
      if (!title) throw new HttpError(400, 'give the template a name');
      const base = typeof b.template === 'string' ? readTemplate(WS_DIR, b.template, PLATFORM) : undefined;
      if (base === null) throw new HttpError(404, `no template ${b.template}`);
      // The video's own changes win over the template it already follows, not over another one.
      const vdir = at(root, files(root, ch, slug).dir), own = videoChoices(vdir, channelChoices(ch.explainer));
      const start = base?.id === videoTemplate(vdir) ? {...base?.choices, ...own} : {...own, ...base?.choices};
      const choices = {...start, ...choicesFrom(b.choices)} as Choices, named = choiceTitles(choices, platformLibrary(PLATFORM, root)), nameOf = (k: string) => named.find((x) => x.key === k)?.title;
      const summary = [nameOf('format') && `Told as ${nameOf('format')}`, nameOf('style') && `drawn in ${nameOf('style')}`, base && `from ${base.title}`].filter(Boolean).join(', ') || 'Saved from a video';
      const text = templateFromChoices({title, summary: `${summary}.`, choices, ...(base ? {base: base.text} : {})});
      checkChoices(text);
      return send(res, 200, saveTemplate(WS_DIR, templateId(WS_DIR, title, PLATFORM), text));
    }
    if (parts[6]) return false;
    if (req.method === 'GET') return send(res, 200, setupView(c));
    if (req.method === 'PUT') {
      const vdir = at(root, files(root, ch, slug).dir), lib = platformLibrary(PLATFORM, root), channel = channelChoices(ch.explainer), b = await readBody(req);
      const change = choicesFrom(b.choices), keys = Object.keys(change), to = b.template;
      if (to === undefined && !keys.length) throw new HttpError(400, 'nothing to change');
      if (to !== undefined && to !== null && typeof to !== 'string') throw new HttpError(400, 'template: its id, or null for none');
      if (settingUp(c)) throw new HttpError(409, 'the last change is still being set up: try again in a moment');
      const was = videoChoices(vdir, channel);
      try {
        if (to !== undefined) switchTemplate(WS_DIR, vdir, {...(to ? {template: to} : {}), platform: PLATFORM, lib, channel, changes: change});
        else changeForVideo(vdir, change, lib, true, channel);
      } catch (e) { throw new HttpError(400, (e as Error).message); }
      const view = setupView(c), now = view.choices;
      const said = choiceTitles(now, lib).filter((x) => JSON.stringify(now[x.key]) !== JSON.stringify(was[x.key])).map((x) => `${x.name}: ${x.title}`);
      const open = CHOICE_KEYS.filter((k) => was[k] !== undefined && now[k] === undefined);
      applyTemplate(c);
      const head = to ? `This video now follows the template "${view.template!.title}": read template.md.` : to === null ? 'This video follows no template any more.' : 'I changed the set-up of this video.';
      const say = `${head} ${[...said, ...open.map((k) => `${CHOICES[k].name}: ask me`)].join('. ')}${said.length || open.length ? '. ' : ''}Redo only what this touches, and tell me first if something paid must be made again.`;
      try { chat.queue(c, say); } catch (e) { chat.note(c, `The set-up is saved, but the lead could not be told: ${(e as Error).message}`); }
      return send(res, 200, setupView(c));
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
