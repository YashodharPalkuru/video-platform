/** The narration: samples, the whole story, and the time each shot gets. */
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname} from 'node:path';
import {HOST_VOICE, readHost} from '../../../src/explainer/host-take';
import {narrationKey} from '../../../src/explainer/progress';
import {ESTIMATE_MIN, estimateTimes, shotTimes as timesOf, wordsPerSecond} from '../../../src/explainer/timing';
import {voiceCredits} from '../../../src/ledger/paid';
import {type Command, die, readJson} from '../command';
import {draftVoice} from '../draft-voice';
import {sayMisfits} from '../shot-check';
import {tts} from '../tts';

export const sample: Command = {
  name: 'sample',
  takes: 'text',
  valued: ['voice', 'out', 'model', 'voice-lang', 'lang'],
  usage: [
    'vp explainer sample "<text>" --voice <id> --out <file.mp3> [--voice <id2> --out <file2.mp3> ...] --confirm [--model eleven_v4 --voice-lang te]',
    '                                             a short voice sample (≤ 300 characters) per voice (paid)',
  ],
  run: async (c) => {
    const {many, flag, slug, withinCaps, voiceModel} = c;
    const text = slug;
    if (text.length > 300) die('a sample is at most 300 characters (the whole story is vp explainer voice --confirm)');
    const voices = many('voice'), outs = many('out');
    if (!voices.length || voices.length !== outs.length) die('--voice <ElevenLabs voice id> --out <file.mp3>, once per voice');
    if (!flag('confirm')) die(`${voices.length} sample${voices.length > 1 ? 's' : ''} of ${text.length} characters of paid ElevenLabs voice: add --confirm (in the studio: a pick card with "sample", the owner's click makes them)`);
    withinCaps(voiceCredits(text.length, voiceModel(text).model) * voices.length, 'audition', text.length * voices.length);
    for (const [i, voice] of voices.entries()) {
      const r = await tts(c, text, voice, 'audition');
      mkdirSync(dirname(outs[i]), {recursive: true});
      writeFileSync(outs[i], Buffer.from(r.audio_base64, 'base64'));
      console.log(`ok ${outs[i]} (${text.length} characters)`);
    }
  },
};

export const voice: Command = {
  name: 'voice',
  valued: ['voice', 'model', 'voice-lang'],
  usage: [
    'vp explainer voice <slug> --voice <id> --confirm             the whole story, with word timings (paid). Model and',
    '    language: video.json {"voice": {"model", "lang"}} (default: one that reads the script); a shot\'s "cue" ("[curious]") is',
    '    sent before its line as an emotion tag (Eleven v3/v4), never shown',
  ],
  run: async (c) => {
    const {arg, flag, slug, lang, f, withinCaps, shotList, voiceModel} = c;
    if (flag('draft')) {
      const s = shotList(), d = draftVoice(s.shots.map((x) => ({id: `shot ${x.id}`, line: x.line})), {out: f.voice, lang, voice: arg('voice')});
      const text = s.shots.map((x) => x.line.trim()).join(' ');
      writeFileSync(f.alignment, JSON.stringify(d.alignment));
      writeFileSync(f.voiceJson, JSON.stringify({voice: `draft:${d.voice}`, draft: true, chars: text.length, script: narrationKey(text), at: new Date().toISOString()}, null, 1) + '\n');
      const times = (() => { try { return timesOf(d.alignment, s.shots); } catch (e) { return die(`${(e as Error).message} (fix shots.json, then: vp explainer voice ${slug} --draft)`); } })();
      writeFileSync(f.times, JSON.stringify(times, null, 1) + '\n');
      console.log(`ok draft voice (macOS ${d.voice}, free, testing only): ${times.length} shots, ${d.seconds.toFixed(1)} s`);
      sayMisfits(c, s);
      return;
    }
    const voice = arg('voice') ?? (existsSync(f.voiceJson) ? readJson(f.voiceJson).voice : undefined) ?? readHost(f)?.voice ?? die('--voice <ElevenLabs voice id> (or voice/voice.json from the Voice pick)');
    if (voice === HOST_VOICE) die(`this video is spoken by its host's recording: vp explainer host ${slug} --take <recording> for a new one, or --off and then pick a voice`);
    const s = shotList();
    const text = s.shots.map((x) => x.line.trim()).join(' ');
    // What is sent: each line with its optional emotion cue ("[curious]") in front. The cue steers the delivery on
    // models with audio tags (Eleven v3/v4); timing still finds the line itself, and the staleness key stays the lines.
    const spoken = s.shots.map((x) => (x.cue ? `${x.cue} ` : '') + x.line.trim()).join(' ');
    if (!flag('confirm')) die(`the whole story is ${spoken.length} characters of paid ElevenLabs voice: add --confirm (the studio does this when you pick the voice)`);
    withinCaps(voiceCredits(spoken.length, voiceModel().model), slug, spoken.length);
    const r = await tts(c, spoken, voice, 'voice');
    mkdirSync(dirname(f.voice), {recursive: true});
    writeFileSync(f.voice, Buffer.from(r.audio_base64, 'base64'));
    writeFileSync(f.alignment, JSON.stringify(r.alignment));
    writeFileSync(f.voiceJson, JSON.stringify({voice, chars: text.length, script: narrationKey(text), at: new Date().toISOString()}, null, 1) + '\n');
    const times = (() => { try { return timesOf(r.alignment, s.shots); } catch (e) { return die(`${(e as Error).message} (the voice is saved; fix shots.json, then: vp explainer times ${slug})`); } })();
    writeFileSync(f.times, JSON.stringify(times, null, 1) + '\n');
    console.log(`ok ${times.length} shots, ${times.at(-1)![2].toFixed(1)} s of voice (${voiceModel().model})`);
    sayMisfits(c, s);
  },
};

export const times: Command = {
  name: 'times',
  usage: [
    'vp explainer times <slug>                    redo shot timings from the saved voice (free: after editing shot lines\' punctuation)',
    'vp explainer times <slug> --estimate         timings from word counts (2.6 words/s, 4 s minimum) before any voice: dry runs, previews',
  ],
  run: (c) => {
    const {flag, f, shotList} = c;
    if (flag('estimate')) {
      // No voice yet (it is paid and the owner's call): time each shot from its word count so scenes, checks and previews run.
      const est = estimateTimes(shotList().shots);
      if (existsSync(f.alignment) && !flag('force')) die('this video has a voice: its real timings win (vp explainer times without --estimate; --force to estimate anyway)');
      mkdirSync(dirname(f.times), {recursive: true});
      writeFileSync(f.times, JSON.stringify(est, null, 1) + '\n');
      console.log(`${est.length} shots timed from word counts (${wordsPerSecond(shotList().shots.map((x) => x.line).join(' '))} words/s, at least ${ESTIMATE_MIN} s): ${est.at(-1)![2].toFixed(1)} s. Estimates: vp explainer voice replaces them.`);
      return;
    }
    if (existsSync(f.notes)) die(`this video is cut to its singing: vp explainer sing ${c.slug} --again cuts it again`);
    if (!existsSync(f.alignment)) die('no voice yet: vp explainer voice first (or vp explainer times --estimate for timings from word counts)');
    const s = shotList();
    const times = (() => { try { return timesOf(JSON.parse(readFileSync(f.alignment, 'utf8')), s.shots); } catch (e) { return die((e as Error).message); } })();
    writeFileSync(f.times, JSON.stringify(times, null, 1) + '\n');
    console.log(`${times.length} shots timed`);
    sayMisfits(c, s);
  },
};
