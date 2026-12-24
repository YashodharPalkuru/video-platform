/** The video a command works on: its channel, its files, and the few things most commands need from them. */
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {hostVoiceProblem} from '../../src/explainer/host-take';
import {endCardSeconds} from '../../src/explainer/config';
import {explainerFiles} from '../../src/explainer/files';
import {ShotList} from '../../src/explainer/shots';
import {type VoiceModel, voiceModelFor} from '../../src/explainer/speech';
import {paidProblems} from '../../src/ledger/paid';
import {platformRoot} from '../../src/scaffold/channel';
import {stylesFor} from '../../src/templates/choices';
import {TEMPLATE_FILE} from '../../src/templates/templates';
import {loadChannel} from '../channel';
import {die, readJson, type Args} from './command';

export const idOf = (p: string) => { try { return readJson(p).id as string; } catch { return undefined; } };

const tallVideo = (shots: string) => { try { const [w, h] = (readJson(shots) as {size?: number[]}).size ?? []; return h > w; } catch { return false; } };

/** The words the video says, as far as it has got: its shots' lines, else its story. */
export const scriptOf = (f: {shots: string; story: string}): string => {
  try { return (readJson(f.shots) as {shots: {line?: string}[]}).shots.map((x) => x.line ?? '').join(' '); } catch { /* no shots yet */ }
  try { return readFileSync(f.story, 'utf8'); } catch { return ''; }
};

export const openVideo = (args: Args, slug: string) => {
  const {arg} = args;
  const ch = loadChannel();
  const lang = arg('lang') ?? ch.baseLanguage;
  const f = explainerFiles(ch.paths.videos, ch.paths.out, slug, lang);
  const ledger = resolve(process.env.VOICE_LEDGER ?? ch.paths.ledger);
  const explainer = (ch as {explainer?: {endCard?: number; style?: {main?: string; guests: string[]}}}).explainer;
  return {
    ...args, ch, slug, lang, f, ledger,
    /** The styles this video starts in and may borrow: its template's, else the channel's (channel.yaml explainer.style). */
    channelStyle: stylesFor(explainer?.style, existsSync(join(f.dir, TEMPLATE_FILE)) ? readFileSync(join(f.dir, TEMPLATE_FILE), 'utf8') : undefined),
    /** Stop before a paid call that would pass a cap (credits or money). */
    withinCaps: (credits: number, forSlug: string, chars?: number) => {
      const why = paidProblems(ch, ledger, {provider: 'elevenlabs', credits, chars, slug: forSlug});
      if (why.length) die(`not started, nothing was charged:\n${why.map((x) => `  ${x}`).join('\n')}`);
    },
    shotList: () => {
      if (!existsSync(f.shots)) die(`${f.shots} does not exist yet (the Shots step writes it)`);
      const r = ShotList.safeParse(readJson(f.shots));
      if (!r.success) die(`${f.shots} is invalid:\n${r.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n')}`);
      return r.data!;
    },
    needVoice: () => { if (!existsSync(f.times)) die(`no voice timing yet (${f.times}): pick the voice first (vp explainer voice)`); const h = hostVoiceProblem(f); if (h) die(h); },
    /**
     * The voice model and spoken language. Per video: video.json {"voice": {"model": "eleven_v4", "lang": "te"}} (a
     * Telugu video in an English channel); else --model / --voice-lang; else one that can read the script (Multilingual
     * v2 for most, v4 for Telugu). language_code goes only to models that take it.
     */
    voiceModel: (text = ''): VoiceModel => {
      const v = (() => { try { return (readJson(join(f.dir, 'video.json')) as {voice?: {model?: string; lang?: string}}).voice ?? {}; } catch { return {}; } })();
      return voiceModelFor(`${scriptOf(f)} ${text}`, {model: arg('model') ?? v.model, lang: arg('voice-lang') ?? v.lang});
    },
    /** Seconds of end card (channel.yaml explainer.endCard), shorter on a video under a minute; none on a tall one:
     *  YouTube puts no end screen on a Short, and a Short loops. */
    endCard: () => tallVideo(f.shots) ? 0 : endCardSeconds(explainer?.endCard,
      existsSync(f.times) ? Math.max(0, ...(readJson(f.times) as [string, number, number][]).map(([, , b]) => b)) : 0),
    /** What an image or a scene was made from (images/made.json, scenes/made.json), so a later change shows. */
    noteMade: (file: string, name: string, key?: string) => {
      const was = (() => { try { return readJson(file); } catch { return {}; } })();
      if (key) was[name] = key; else delete was[name];
      mkdirSync(dirname(file), {recursive: true});
      writeFileSync(file, JSON.stringify(was, null, 1) + '\n');
    },
    /** The render check every final build ends with: the upload gate reads its report. */
    renderCheck: () => {
      const r = spawnSync(process.execPath, [join(platformRoot(), 'cli', 'vp.mjs'), 'qa', slug, '--lang', lang, ...(tallVideo(f.shots) ? ['--short'] : [])], {stdio: 'inherit'});
      if (r.status !== 0) console.log(`the render check found something (vp qa ${slug}): fix it, or tell the owner why it is fine`);
    },
  };
};
export type VideoContext = ReturnType<typeof openVideo>;
/** Another command, run with these options only: the pieces are set up by the commands that own them. */
export const as = (c: VideoContext, sub: string, o: {use?: string; plan?: string; flags?: string[]}): VideoContext =>
  ({...c, sub, arg: (k) => (k === 'use' || k === 'plan' ? o[k] : undefined), many: () => [], flag: (k) => !!o.flags?.includes(k)});
