/** The narration: samples, the whole story, and the time each shot gets. */
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {bestDraftVoice} from '../../voice/draft';
import {HOST_VOICE, readHost} from '../../../src/explainer/host-take';
import {narrationKey} from '../../../src/explainer/progress';
import {ESTIMATE_MIN, ESTIMATE_WPS, estimateTimes, scriptLanguage, shotTimes as timesOf, spanAlignment} from '../../../src/explainer/timing';
import {voiceCredits} from '../../../src/ledger/paid';
import {type Command, die, readJson} from '../command';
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
    withinCaps(voiceCredits(text.length, voiceModel().model) * voices.length, 'audition', text.length * voices.length);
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
    '    language: video.json {"voice": {"model", "lang"}} (default Multilingual v2); a shot\'s "cue" ("[curious]") is',
    '    sent before its line as an emotion tag (Eleven v3/v4), never shown',
  ],
  run: async (c) => {
    const {arg, flag, slug, lang, f, withinCaps, shotList, voiceModel} = c;
    if (flag('draft')) {
      // The free draft voice (macOS say), for testing a video end to end without credits. Each line is spoken on its
      // own, so every shot starts exactly where its line does. Never published: the gate refuses it (licence: personal,
      // non-commercial use only).
      if (process.platform !== 'darwin') die('the draft voice needs macOS `say`');
      // The script's own language: a Telugu or Hindi script in an English channel gets that language's Mac voice.
      const s = shotList(), said = scriptLanguage(s.shots.map((x) => x.line).join(' ')) ?? lang;
      const v = arg('voice') ?? bestDraftVoice(said), rate = process.env[`DRAFT_RATE_${said.toUpperCase()}`] ?? '160';
      const tmp = join(f.dir, 'voice', '.draft');
      rmSync(tmp, {recursive: true, force: true}); mkdirSync(tmp, {recursive: true});
      const spans: [number, number][] = [], parts: string[] = [];
      let t = 0;
      // The text as shotTimes reads it (one space between words), from a file: a line may start with "-".
      const lines = s.shots.map((x) => x.line.replace(/\s+/g, ' ').trim());
      s.shots.forEach((x, i) => {
        const aiff = join(tmp, `${String(i).padStart(3, '0')}.aiff`), txt = join(tmp, `${String(i).padStart(3, '0')}.txt`);
        writeFileSync(txt, lines[i]);
        const r = spawnSync('say', ['-v', v, '-r', rate, '-o', aiff, '-f', txt], {encoding: 'utf8'});
        if (r.status !== 0) die(`say failed on shot ${x.id}: ${r.stderr || r.error?.message}`);
        const d = Number(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', aiff], {encoding: 'utf8'}).stdout.trim());
        if (!(d > 0)) die(`no audio for shot ${x.id}`);
        spans.push([+t.toFixed(3), +(t + d).toFixed(3)]); parts.push(resolve(aiff)); t += d;
      });
      // A voice that cannot read the script says it in a blur (or not at all): about 15 characters a second is speech.
      const chars = lines.join(' ').length;
      if (chars / t > 40) die(`the draft voice ${v} read ${chars} characters in ${t.toFixed(1)} s: it cannot read this script's language (${said}); install a ${said} voice in System Settings > Accessibility > Spoken Content, or pass --voice <name>`);
      mkdirSync(dirname(f.voice), {recursive: true});
      const list = join(tmp, 'list.txt');
      writeFileSync(list, parts.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n'));
      const enc = spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-ar', '44100', '-ac', '1', '-b:a', '128k', f.voice], {encoding: 'utf8'});
      if (enc.status !== 0) die(`ffmpeg: ${enc.stderr}`);
      const al = spanAlignment(lines, spans);
      const text = s.shots.map((x) => x.line.trim()).join(' ');
      writeFileSync(f.alignment, JSON.stringify(al));
      writeFileSync(f.voiceJson, JSON.stringify({voice: `draft:${v}`, draft: true, chars: text.length, script: narrationKey(text), at: new Date().toISOString()}, null, 1) + '\n');
      const times = (() => { try { return timesOf(al, s.shots); } catch (e) { return die(`${(e as Error).message} (fix shots.json, then: vp explainer voice ${slug} --draft)`); } })();
      writeFileSync(f.times, JSON.stringify(times, null, 1) + '\n');
      rmSync(tmp, {recursive: true, force: true});
      console.log(`ok draft voice (macOS ${v}, free, testing only): ${times.length} shots, ${t.toFixed(1)} s`);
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
      console.log(`${est.length} shots timed from word counts (${ESTIMATE_WPS} words/s, at least ${ESTIMATE_MIN} s): ${est.at(-1)![2].toFixed(1)} s. Estimates: vp explainer voice replaces them.`);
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
