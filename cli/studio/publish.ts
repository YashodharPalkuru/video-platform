/** The Upload button. */
import {existsSync, mkdirSync, writeFileSync} from 'node:fs';
import {dirname, relative} from 'node:path';
import {explainerGate} from '../../src/explainer/gate';
import {safePath} from '../../src/studio/channels';
import type {Ctx} from '../studio-chat';
import {at, files, readJson, uploadBlocked} from './files';
import {HttpError} from './http';
import {tools} from './jobs';
import {chat} from './lead';
import {needYoutube} from './youtube-login';

/** Publish card: the owner's edits become publish/pack.md, then the upload runs (private, or scheduled). */
export const publish = async (c: Ctx, msgId: string, blockIndex: number, body: {title: string; description: string; tags: string[]; thumbnail?: string; schedule?: string; playlist?: string}) => {
  const s = chat.get(c);
  const b = s.messages.find((x) => x.id === msgId)?.blocks?.[blockIndex];
  if (!b || b.kind !== 'publish') throw new HttpError(404, 'no such publish card');
  // One upload per card: a second click (or a replayed request) must not make a second YouTube video.
  if (b.sent) {
    const prev = tools.list(c.root, c.ch, c.slug).find((j) => j.id === b.sent!.job);
    if (!prev || (prev.status !== 'failed' && prev.status !== 'stopped')) throw new HttpError(409, 'this video was already sent to YouTube from this card');
  }
  const f = files(c.root, c.ch, c.slug);
  if (!existsSync(at(c.root, f.video))) throw new HttpError(409, 'build the final video first');
  const draftVoice = uploadBlocked(c.root, f);
  if (draftVoice) throw new HttpError(409, draftVoice);
  // The same gates vp publish holds to, said at the click instead of in a failed job.
  const gates = explainerGate(at(c.root, f.dir), {video: at(c.root, f.video), qa: at(c.root, f.qa)});
  if (gates.length) throw new HttpError(409, `Not ready to upload: ${gates.map((x) => x.replace(/^explainer: /, '').replace(/: vp qa <slug>$/, ' (ask the lead to run the render check)')).join('; ')}`);
  const title = String(body.title ?? '').trim(), description = String(body.description ?? '').trim();
  if (!title || title.length > 100) throw new HttpError(400, 'a title of 1-100 characters');
  needYoutube(c.ch);
  // One upload per video, whichever card it came from: a video already on YouTube is changed with Manage on YouTube.
  const up = (Object.values(readJson(at(c.root, f.record))?.uploads ?? {}) as {videoId?: string}[]).find((u) => u.videoId)?.videoId;
  if (up) throw new HttpError(409, `this video is already on YouTube (${up}): change its title, thumbnail or release time with Manage on YouTube on this page`);
  if (tools.list(c.root, c.ch, c.slug).some((j) => j.label === 'Upload to YouTube' && (j.status === 'running' || j.status === 'queued'))) throw new HttpError(409, 'the upload is already running');
  const tags = (Array.isArray(body.tags) ? body.tags : []).map(String).map((t) => t.trim()).filter(Boolean).slice(0, 30);
  const fence = (x: string) => '```\n' + x + '\n```\n';
  mkdirSync(dirname(at(c.root, f.pack)), {recursive: true});
  writeFileSync(at(c.root, f.pack), `# Publish pack\n\n## Title\n${fence(title)}\n## Description\n${fence(description)}\n## Tags\n${fence(tags.join(', '))}${body.playlist ? `\n## Settings\n${'```yaml'}\nplaylist: ${JSON.stringify(String(body.playlist))}\n${'```'}\n` : ''}`);
  const thumb = body.thumbnail ? safePath(at(c.root, f.dir), body.thumbnail) : null;
  const schedule = body.schedule && !isNaN(Date.parse(body.schedule)) ? new Date(body.schedule).toISOString() : undefined;
  const job = tools.start({...c, label: 'Upload to YouTube', args: ['publish', c.slug, '--upload', '--video', f.video, ...(thumb ? ['--thumbnail', relative(c.root, thumb)] : []), ...(schedule ? ['--schedule', schedule, '--confirm-schedule'] : [])]});
  chat.patch(c, msgId, (x) => { const bb = x.blocks?.[blockIndex]; if (bb?.kind === 'publish') { Object.assign(bb, {title, description, tags}); bb.sent = {job: job.id, at: new Date().toISOString(), ...(schedule ? {schedule} : {})}; } });
  chat.note(c, schedule ? `Uploading privately; YouTube makes it public at ${schedule}.` : 'Uploading privately. After a last look, set its release time or make it public from Manage on YouTube (or the YouTube › Releases page).');
  return job;
};
