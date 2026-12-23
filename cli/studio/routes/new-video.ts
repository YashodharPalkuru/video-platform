/** Making a video: a name first, then the video with its first message. */
import {existsSync, mkdirSync, rmSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {parseModelRef} from '../../../src/agents';
import {markStarted} from '../../../src/ideas/ideas';
import {readIdeas, writeIdeas} from '../../../src/ideas/store';
import {platformLibrary} from '../../../src/library/library';
import {nextEpisode, readSeries, setVideoSeries} from '../../../src/series/series';
import {namePrompt, readName, SLUG_RE, slugify, uniqueSlug} from '../../../src/studio/naming';
import {claudeOnce} from '../../../src/studio/onboard';
import {choiceProblems, choicesFrom} from '../../../src/templates/choices';
import {channelChoices, layered} from '../../../src/templates/defaults';
import {readTemplate, startFrom} from '../../../src/templates/templates';
import type {ChatFile} from '../../../src/studio/api-types';
import type {Ctx} from '../../studio-chat';
import {claudeRun, LEAD_RE} from '../agents';
import {HttpError, readBody, send, SLUG} from '../http';
import {chat} from '../lead';
import {message, withAttached} from '../message';
import {applyTemplate} from '../templates';
import {suggestSetup} from '../video-setup';
import {PLATFORM, WS_DIR} from '../workspace';
import type {ChannelRequest, Route} from './table';

export const newVideoRoutes: Route<ChannelRequest>[] = [
  {path: 'video-name', handle: async ({req, res, root, ch}) => {
    // A name for a new video before it exists: Claude proposes a short title, the folder name comes from it. The owner
    // can edit both; nothing is written. If Claude is not there or fails, the owner's words make the name.
    if (req.method === 'POST') {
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
    return false;
  }},
];

/** New video: the owner's first message, with the name they confirmed (or one made from the message); Claude takes it from there. */
export const createVideo = async ({req, res, parts, channel, root, ch}: ChannelRequest) => {
  if (req.method !== 'POST') return false;
  const b = await readBody(req);
  const text = message(b.text);
  if (!text) throw new HttpError(400, 'say what the video should explain');
  // What it is made with: the owner's changes, its template (theirs, else the channel's), the channel, the platform.
  // It never waits for these; the video's Set-up panel shows them and suggests better ones once the topic is read.
  const lib = platformLibrary(PLATFORM, root), template = typeof b.template === 'string' ? b.template : ch.explainer.defaults?.template ?? '';
  const start = {...(template ? {template} : {}), platform: PLATFORM, lib, channel: channelChoices(ch.explainer), changes: choicesFrom(b.choices)};
  if (template && !readTemplate(WS_DIR, template, PLATFORM)) throw new HttpError(b.template ? 404 : 409, `no template ${template}${b.template ? '' : ': pick another in Settings, Video defaults'}`);
  const bad = choiceProblems(layered({...start, template: template ? readTemplate(WS_DIR, template, PLATFORM)!.choices : undefined}).choices, lib);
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
  let files: ChatFile[];
  try { files = withAttached({channel, root, ch, slug}, b.files, (f) => f); } catch (e) { rmSync(vdir, {recursive: true, force: true}); throw e; }
  const decided = startFrom(WS_DIR, vdir, start).choices;
  if (sr) setVideoSeries(vdir, sr.id, Number.isInteger(b.episode) && (b.episode as number) > 0 ? b.episode as number : nextEpisode(join(root, ch.paths.videos), sr.id));
  const notes = String(b.instructions ?? '').trim().slice(0, 4000);
  if (typeof b.idea === 'string' && b.idea) { try { writeIdeas(root, markStarted(readIdeas(root), b.idea, slug)); } catch { /* the video matters more */ } }
  writeFileSync(join(vdir, 'brief.md'), `# ${title}\n\n${title !== text.replace(/\s+/g, ' ').trim() ? `The owner asked: ${text}\n\n` : ''}${notes ? `Owner's instructions for this video: ${notes}\n` : ''}${files.length ? `The owner attached: ${files.map((f) => f.path).join(', ')}\n` : ''}`);
  const c: Ctx = {channel, root, ch, slug};
  // The owner may lead this video with another model than the channel's (picked on the New video form); then it is kept.
  if (typeof b.lead === 'string' && b.lead.trim()) {
    const lead = b.lead.trim();
    if (!LEAD_RE.test(lead)) throw new HttpError(400, 'lead: a model such as opus, codex:gpt-6.2 or agy');
    try { chat.setLead(c, lead); } catch (e) { throw new HttpError(400, (e as Error).message); }
  }
  let first = notes ? `${text}\n\nInstructions for this video: ${notes}` : text;
  if (decided.format || decided.style) {
    try { applyTemplate(c); } catch (e) { first += `\n\nThe studio could not set up the format and style (${(e as Error).message}). Do it first: explainer template ${slug} --apply.`; }
  }
  try { suggestSetup(c); } catch { /* only a suggestion */ }
  try { chat.ask(c, first, undefined, typeof b.tz === 'string' ? b.tz : undefined, {files}); }
  catch (e) { chat.note(c, `The lead could not start: ${(e as Error).message}`); return send(res, 200, {ok: true, slug, warning: (e as Error).message}); }
  return send(res, 200, {ok: true, slug});
};
