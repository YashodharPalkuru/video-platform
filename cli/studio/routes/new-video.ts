/** Making a video: a name first, then the video with its first message. */
import {existsSync, mkdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {parseModelRef} from '../../../src/agents';
import {markStarted} from '../../../src/ideas/ideas';
import {readIdeas, writeIdeas} from '../../../src/ideas/store';
import {platformLibrary} from '../../../src/library/library';
import {nextEpisode, readSeries, setVideoSeries} from '../../../src/series/series';
import {namePrompt, readName, SLUG_RE, slugify, uniqueSlug} from '../../../src/studio/naming';
import {claudeOnce} from '../../../src/studio/onboard';
import {styleIdOf} from '../../../src/styles/aliases';
import {choiceProblems, type Choices, choicesFrom, decides} from '../../../src/templates/choices';
import {readTemplate, useTemplate} from '../../../src/templates/templates';
import type {Ctx} from '../../studio-chat';
import {claudeRun, LEAD_RE} from '../agents';
import {HttpError, readBody, send, SLUG} from '../http';
import {tools} from '../jobs';
import {chat} from '../lead';
import {styleSpecs} from '../styles';
import {applyTemplate} from '../templates';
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
  const lib = platformLibrary(PLATFORM, root), bad = tpl ? choiceProblems({...tpl.choices, ...changed} as Choices, lib) : [];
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
    const main = ch.explainer.style?.main && styleIdOf(ch.explainer.style.main);
    // A host of the channel's own brings its voice; else the channel's narrator.
    const who = lib.hosts.find((h) => h.id === ('host' in changed ? changed.host : tpl.choices.host)), v = who?.voice ? {id: who.voice, name: who.title} : ch.explainer.voice;
    const defaults: Choices = {...(main ? {style: main} : {}), ...(v ? {voice: {id: v.id, ...(v.name ? {name: v.name} : {})}} : {})};
    decided = useTemplate(WS_DIR, tpl.id, vdir, {platform: PLATFORM, lib, defaults, changes: changed}).choices;
  }
  if (sr) setVideoSeries(vdir, sr.id, Number.isInteger(b.episode) && (b.episode as number) > 0 ? b.episode as number : nextEpisode(join(root, ch.paths.videos), sr.id));
  const notes = String(b.instructions ?? '').trim().slice(0, 4000);
  if (typeof b.idea === 'string' && b.idea) { try { writeIdeas(root, markStarted(readIdeas(root), b.idea, slug)); } catch { /* the video matters more */ } }
  writeFileSync(join(vdir, 'brief.md'), `# ${title}\n\n${title !== text.replace(/\s+/g, ' ').trim() ? `The owner asked: ${text}\n\n` : ''}${notes ? `Owner's instructions for this video: ${notes}\n` : ''}`);
  const c: Ctx = {channel, root, ch, slug};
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
};
