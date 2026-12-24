/** The owner's pick in the chat, and the spending caps it is checked against. */
import {existsSync, mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
import type {AuditLoop} from '../../src/explainer/audit';
import {voiceModelFor} from '../../src/explainer/speech';
import {type Short, shortSpoken} from '../../src/explainer/shorts';
import {musicCredits, paidProblems, voiceCredits} from '../../src/ledger/paid';
import type {PickOption} from '../../src/studio/api-types';
import {pickMessage} from '../../src/studio/director';
import {writeJson} from '../../src/studio/json';
import {slugify} from '../../src/studio/naming';
import {addChoice, choiceOf, syncChoices} from '../../src/taste/choices';
import type {Ctx} from '../studio-chat';
import {at, DRAFT_VOICE, files, readJson} from './files';
import {HttpError} from './http';
import {tools} from './jobs';
import {chat} from './lead';
import {suggestSetup} from './video-setup';

/** Say a cap at the click, before the pick is recorded or a job starts (the command checks again). */
export const withinCaps = (c: Ctx, what: string, credits: number, slug = c.slug) => {
  const why = paidProblems(c.ch, at(c.root, c.ch.paths.ledger), {provider: 'elevenlabs', credits, slug});
  if (why.length) throw new HttpError(409, `${what} was not started, nothing was charged: ${why.join('; ')}`);
};

const voiceModelOf = (c: Ctx): string => {
  const f = files(c.root, c.ch, c.slug), shots = (readJson(at(c.root, f.shots))?.shots ?? []) as {line?: string}[];
  return voiceModelFor(shots.map((x) => x.line ?? '').join(' '), readJson(at(c.root, `${f.dir}/video.json`))?.voice).model;
};

/** Credits the full voice of this video needs: its lines with their cues, on its voice model. */
export const fullVoiceCredits = (c: Ctx) => {
  const f = files(c.root, c.ch, c.slug), shots = (readJson(at(c.root, f.shots))?.shots ?? []) as {line?: string; cue?: string}[];
  return voiceCredits(shots.map((x) => (x.cue ? `${x.cue} ` : '') + String(x.line ?? '').trim()).join(' ').length, voiceModelOf(c));
};

/** Credits the new words in this video's Shorts need, at most (words already read are not paid for again). */
const shortsCredits = (c: Ctx) => {
  const f = files(c.root, c.ch, c.slug), cuts = (readJson(at(c.root, f.cuts))?.cuts ?? []) as Short[];
  return voiceCredits(cuts.reduce((n, s) => n + shortSpoken(s).length, 0), voiceModelOf(c));
};

/** The owner picked an option: record it, run the paid part the pick allows, and tell Claude. */
export const pick = (c: Ctx, msgId: string, blockIndex: number, optionId: string) => {
  const s = chat.get(c);
  const m = s.messages.find((x) => x.id === msgId);
  const b = m?.blocks?.[blockIndex];
  if (!m || !b || b.kind !== 'pick') throw new HttpError(404, 'no such pick');
  if (b.picked) throw new HttpError(409, 'already picked');
  // Only the latest card for a step is live: an older one (an earlier voice card, say) cannot start paid work again.
  const later = s.messages.slice(s.messages.indexOf(m) + 1);
  if (b.step && later.some((x) => x.blocks?.some((y) => y.kind === 'pick' && y.step === b.step))) throw new HttpError(409, 'a newer card replaced this one: pick there');
  if (later.some((x) => x.round)) throw new HttpError(409, 'the video went back to an earlier step after this card: pick on the newer one');
  const o = b.options.find((x) => x.id === optionId);
  if (!o) throw new HttpError(404, 'no such option');
  if (o.voice && o.voice !== DRAFT_VOICE) withinCaps(c, 'The full voice', fullVoiceCredits(c));
  if (o.shorts === 'voice') withinCaps(c, 'The Shorts', shortsCredits(c));
  if (o.music) withinCaps(c, 'The track', musicCredits(180));
  if (o.sample) withinCaps(c, 'The samples', voiceCredits(o.sample.text.length, 'eleven_multilingual_v2') * o.sample.voices.length, 'audition');
  // Several cards in one answer: each pick is recorded at once; while Claude answers an earlier one, it joins that answer.
  const f = files(c.root, c.ch, c.slug);
  const picksF = at(c.root, f.picks);
  const picks = readJson(picksF) ?? {};
  const step = b.step ?? 'pick';
  if (picks[step]?.title && !o.sample) {
    // The pick it replaces stays as an earlier version of the step (the step panel lists them).
    const hf = at(c.root, `${f.dir}/picks-history.json`);
    const h = readJson(hf) ?? {};
    h[step] = [...(h[step] ?? []), {title: picks[step].title, at: picks[step].at}].slice(-20);
    writeJson(hf, h);
  }
  // Hearing samples chooses no voice yet: the step stays open.
  if (!o.sample) picks[step] = {title: o.title, option: o.id, at: new Date().toISOString(), ...(o.voice ? {voice: o.voice} : {})};
  if (o.approve) picks.review = {title: o.title, at: new Date().toISOString()};
  if (o.audit === 0) picks.audit = {title: o.title, skipped: true, at: new Date().toISOString()};
  // The Audit step is recorded only when skipped or when its loop ends: "yes, audit" alone leads to the loops question.
  if (step === 'audit' && o.audit !== 0) delete picks[step];
  if (o.audit) {
    if (!existsSync(at(c.root, f.video))) throw new HttpError(409, 'build the final video first');
    if (tools.list(c.root, c.ch, c.slug).some((j) => j.label.startsWith('Audit round') && (j.status === 'running' || j.status === 'queued'))) throw new HttpError(409, 'an audit is already running');
  }
  mkdirSync(dirname(picksF), {recursive: true});
  writeJson(picksF, picks);
  // What the video is about is known now: suggest the templates, formats and styles that suit it.
  if (step === 'topic') try { suggestSetup(c); } catch { /* only a suggestion */ }
  addChoice(at(c.root, f.dir), choiceOf(b, o.id, new Date().toISOString()));
  chat.patch(c, msgId, (x) => { const bb = x.blocks?.[blockIndex]; if (bb?.kind === 'pick') bb.picked = o.id; });
  syncChoices(at(c.root, f.dir), chat.get(c)); // cards answered in words since the last pick
  let extra: string | undefined;
  if (o.audit) {
    const l: AuditLoop = {loops: o.audit, round: 1, phase: 'auditing', rounds: [], at: new Date().toISOString()};
    mkdirSync(dirname(at(c.root, f.auditLoop)), {recursive: true});
    writeJson(at(c.root, f.auditLoop), l);
    const job = tools.start({...c, label: 'Audit round 1', args: ['explainer', 'audit', c.slug, '--round', '1']});
    extra = `The studio started the audit loop: ${o.audit} loop${o.audit > 1 ? 's' : ''} (job ${job.id}). The auditors are looking now; you will get their reports. Wait for them.`;
  }
  if (o.format) {
    const job = tools.start({...c, label: `Set up the ${o.format} format`, args: ['explainer', 'format', c.slug, '--use', o.format]});
    extra = `The studio is setting up the ${o.format} format for this video (job ${job.id}): its rules land in format.md and the rail skips the steps it does not need. Read format.md when it is done and follow it.`;
  }
  if (o.music) {
    const job = tools.start({...c, label: 'Make music', args: ['explainer', 'music', c.slug, '--make', o.music, '--confirm']});
    extra = `The studio is making this track with ElevenLabs Music now (job ${job.id}); it becomes the soundtrack when done. Meanwhile do what does not need it.`;
  }
  if (o.shorts) {
    const job = tools.start({...c, label: o.shorts === 'draft' ? 'Cut the Shorts (draft voice)' : 'Cut the Shorts', args: ['explainer', 'shorts', c.slug, o.shorts === 'draft' ? '--draft-voice' : '--confirm']});
    extra = `The studio is making the Shorts now (job ${job.id})${o.shorts === 'draft' ? ' with the free draft voice, which can never be published' : ''}; you will hear when they are done. Wait for them.`;
  }
  if (o.sample) {
    const dir = `${f.dir}/voice/samples`, name = (v: {id: string; name: string}) => `${slugify(v.name) || v.id}-script.mp3`;
    const job = tools.start({...c, label: 'Voice samples', args: ['explainer', 'sample', o.sample.text, ...o.sample.voices.flatMap((v) => ['--voice', v.id, '--out', `${dir}/${name(v)}`]), '--confirm']});
    extra = `The studio is making these samples now (job ${job.id}): ${o.sample.voices.map((v) => `voice/samples/${name(v)} (${v.name}, ${v.id})`).join(', ')}. No voice is chosen yet. When they are done, offer a new Voice card with these files as "audio". Wait for them.`;
  } else if (o.voice === DRAFT_VOICE) {
    const job = tools.start({...c, label: 'Draft voice', args: ['explainer', 'voice', c.slug, '--draft']});
    extra = `The studio is making the free draft voice (this Mac's own voice, for testing only; it can never be published) now (job ${job.id}); you will hear when it is done. Meanwhile do what does not need it, and do not ask about the voice before then.`;
  } else if (o.voice) {
    const job = tools.start({...c, label: 'Full voice', args: ['explainer', 'voice', c.slug, '--voice', o.voice, '--confirm']});
    extra = `The studio is making the full voice with this voice now (job ${job.id}); you will hear when it is done. Meanwhile do what does not need it, and do not ask about the voice before then.`;
  }
  return chat.queue(c, pickMessage(b.step, o as PickOption, extra));
};
