/** The video's Shorts: checked, voiced when they have their own words, and drawn. */
import {existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {masterInPlace} from '../../../src/explainer/master';
import {narrationKey} from '../../../src/explainer/progress';
import {type Short, shortPlan, shortScript, shortSpoken} from '../../../src/explainer/shorts';
import {type Alignment, shotTimes, words} from '../../../src/explainer/timing';
import {voiceCredits} from '../../../src/ledger/paid';
import {platformRoot} from '../../../src/scaffold/channel';
import {type Command, die, readJson} from '../command';
import {draftVoice} from '../draft-voice';
import {py} from '../engine';
import {sounds} from '../mix';
import {loadShorts, sayShorts} from '../short-check';
import {tts} from '../tts';
import type {VideoContext} from '../video';

/** Where a written Short keeps its voice. */
const voiceOf = (f: VideoContext['f'], id: string) => ({voice: f.shortVoice(id), alignment: f.shortAlignment(id), voiceJson: f.shortVoiceJson(id)});

/** The written Shorts whose words no voice has read yet. A draft voice counts only when a draft is what is asked for. */
const unvoiced = ({f}: VideoContext, cuts: Short[], draftIsFine: boolean) => cuts.filter((s) => {
  if (!s.script) return false;
  const v = voiceOf(f, s.id);
  if (!existsSync(v.voice) || !existsSync(v.alignment) || !existsSync(v.voiceJson)) return true;
  const made = readJson(v.voiceJson) as {script?: string; draft?: boolean};
  return made.script !== narrationKey(shortScript(s)) || (!!made.draft && !draftIsFine);
});

const makeVoices = async (c: VideoContext, todo: Short[]) => {
  const {arg, flag, f, slug, lang, voiceModel, withinCaps} = c, draft = flag('draft-voice');
  const model = voiceModel().model, chars = todo.reduce((n, s) => n + shortSpoken(s).length, 0);
  const video = existsSync(f.voiceJson) ? readJson(f.voiceJson) as {voice?: string; draft?: boolean} : {};
  const voice = arg('voice') ?? (video.draft ? undefined : video.voice);
  if (!draft) {
    if (!flag('confirm')) die(`${todo.map((s) => `Short ${s.id}`).join(', ')}: new words, so a voice has to read them: ${chars} characters of paid ElevenLabs voice. In the studio, a pick with "shorts": "voice" makes them on the owner's click (or "shorts": "draft": this Mac's free voice, for testing)`);
    if (!voice || !/^[A-Za-z0-9]{10,40}$/.test(voice)) die('this video has no ElevenLabs voice to read the Shorts with: --voice <id>');
    withinCaps(voiceCredits(chars, model), slug, chars);
  }
  for (const s of todo) {
    const v = voiceOf(f, s.id), lines = s.script!.map((l, i) => ({id: `Short ${s.id}, line ${i + 1}`, line: l.say}));
    mkdirSync(dirname(v.voice), {recursive: true});
    let al: Alignment, by: string;
    if (draft) { const d = draftVoice(lines, {out: v.voice, lang}); al = d.alignment; by = `draft:${d.voice}`; }
    else { const r = await tts(c, shortSpoken(s), voice!, 'voice'); writeFileSync(v.voice, Buffer.from(r.audio_base64, 'base64')); al = r.alignment; by = voice!; }
    writeFileSync(v.alignment, JSON.stringify(al));
    writeFileSync(v.voiceJson, JSON.stringify({voice: by, ...(draft ? {draft: true} : {}), chars: shortScript(s).length, script: narrationKey(shortScript(s)), at: new Date().toISOString()}, null, 1) + '\n');
    console.log(`ok Short ${s.id}: ${draft ? 'free draft voice (testing only, never published)' : `voice (${model})`}`);
  }
};

export const shorts: Command = {
  name: 'shorts',
  valued: ['only', 'voice'],
  usage: [
    'vp explainer shorts <slug> [--only <id>]     the tall Shorts in shorts/cuts.json: out/<slug>/shorts/. A Short with its own script needs',
    '                                             a voice: --confirm (paid, the video\'s own voice) or --draft-voice (this Mac\'s, free, testing only)',
    '                                             --anyway: make them although the check found a half story (vp explainer check --shorts)',
  ],
  run: async (c) => {
    const {arg, flag, f} = c;
    if (!existsSync(f.cuts)) die(`${f.cuts} does not exist yet (the Shorts step writes it)`);
    c.needVoice();
    const all = loadShorts(f.cuts), cuts = all.filter((s) => !arg('only') || s.id === arg('only'));
    if (!cuts.length) die(`no Short ${arg('only') ?? ''} in ${f.cuts} (it has: ${all.map((s) => s.id).join(', ') || 'none'})`);
    // Before a voice is paid for or a frame is drawn.
    const bad = sayShorts(c, cuts);
    if (bad.block || (bad.fix && !flag('anyway'))) die('fix these in shorts/cuts.json first. A Short has to ask and answer its own question; when the video never says it in one place, give the Short its own "script"');
    if (!existsSync(f.video)) die(`build the video first (${f.video})`);
    const need = unvoiced(c, cuts, flag('draft-voice'));
    if (need.length) await makeVoices(c, need);
    const said = words(readJson(f.alignment) as Alignment), shots = new Map((readJson(f.times) as [string, number, number][]).map(([id, a, b]) => [String(id), [a, b] as const]));
    // A shot runs until the next one starts, as the build draws it.
    const ids = [...shots.keys()]; ids.forEach((id, i) => { const next = shots.get(ids[i + 1]); if (next) shots.set(id, [shots.get(id)![0], next[0]]); });
    const {music} = sounds(c);
    for (const s of cuts) {
      const v = voiceOf(f, s.id), out = f.short(s.id);
      const own = s.script ? (() => { const al = JSON.parse(readFileSync(v.alignment, 'utf8')) as Alignment; return {lines: shotTimes(al, s.script!.map((l, i) => ({id: `${s.id}.${i + 1}`, line: l.say}))), words: words(al)}; })() : undefined;
      const plan = {...shortPlan(s, said, shots, own), cut: s, written: !!s.script, voice: resolve(s.script ? v.voice : f.voice)};
      mkdirSync(dirname(out), {recursive: true});
      const file = `${out}.plan.json`;
      writeFileSync(file, JSON.stringify(plan));
      try { py(['short', '--dir', f.dir, '--plan', file, '--out', out, ...(music ? ['--music', music] : [])]); } finally { rmSync(file, {force: true}); }
      console.log(masterInPlace(out, join(platformRoot(), 'cli', 'vp.mjs')));
    }
  },
};
