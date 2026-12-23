/** The soundtrack. */
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, readdirSync, writeFileSync} from 'node:fs';
import {basename, join, resolve} from 'node:path';
import {analyseBeats} from '../../../src/beats/run';
import {musicCredits} from '../../../src/ledger/paid';
import {appendCostEntry} from '../../../src/ledger/store';
import {type Command, die, readJson} from '../command';

export const music: Command = {
  name: 'music',
  valued: ['use', 'make', 'seconds'],
  usage: [
    'vp explainer music <slug>                   the channel\'s music library (music/library.json): file, length, licence',
    'vp explainer music <slug> --use <file>      the video\'s soundtrack (music.json): the build uses it, the publish step credits it',
    'vp explainer music <slug> --none             no music in this video, not even the channel\'s bed',
    'vp explainer music <slug> --make "<brief>" [--seconds 180] --confirm   a new instrumental track from ElevenLabs Music (paid)',
  ],
  run: async (c) => {
    const {arg, flag, slug, lang, f, ledger, withinCaps} = c;
    // The library: audio files under music/ with music/library.json saying where each came from and its licence.
    const lib = resolve('music'), libF = join(lib, 'library.json');
    type Track = {file: string; title?: string; source?: string; url?: string; licence?: string; credit?: string; mood?: string};
    const known: Track[] = existsSync(libF) ? (readJson(libF).tracks ?? []) : [];
    const meta = (file: string) => known.find((t) => t.file === file) ?? {file};
    const seconds = (p: string) => { const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', p], {encoding: 'utf8'}); return Math.round(Number(r.stdout) || 0); };
    const use = (file: string) => {
      const t = meta(file);
      writeFileSync(f.music, JSON.stringify({file: `music/${file}`, title: t.title ?? basename(file).replace(/\.[^.]+$/, ''), ...(t.source ? {source: t.source} : {}), ...(t.url ? {url: t.url} : {}),
        ...(t.licence ? {licence: t.licence} : {}), ...(t.credit ? {credit: t.credit} : {}), at: new Date().toISOString()}, null, 1) + '\n');
      console.log(`ok the soundtrack is music/${file}${t.credit ? ` (credit in the description: ${t.credit})` : ''}`);
      // Its beat grid, so the build can put cuts on the beat. Never blocks the pick: no grid = cuts stay on the voice.
      try {
        const b = analyseBeats(join(lib, file), (m) => console.log(m));
        const m = readJson(f.music); writeFileSync(f.music, JSON.stringify({...m, beats: b.grid ?? null}, null, 1) + '\n');
        console.log(b.grid ? `ok beat grid: ${b.grid.bpm} BPM, bars of ${b.grid.barBeats}, fit ${b.grid.fitMs} ms: cuts will land on the beat` : 'no steady beat in this track: cuts stay on the voice');
      } catch (e) { console.log(`(beat grid skipped: ${(e as Error).message}; cuts stay on the voice. Retry: vp explainer music ${slug} --use ${file})`); }
    };
    if (arg('make') !== undefined) {
      const brief = arg('make')!.trim();
      if (!brief) die('--make "<what the music should feel like>"');
      const secs = Math.min(600, Math.max(30, Number(arg('seconds') ?? 180)));
      if (!flag('confirm')) die(`a ${secs}-second track from ElevenLabs Music is paid: add --confirm (the studio does this on your click)`);
      withinCaps(musicCredits(secs), slug);
      const key = process.env.ELEVENLABS_API_KEY || die('no ELEVENLABS_API_KEY: add it in the studio (Settings, Accounts and keys) or the channel .env');
      const r = await fetch(`${process.env.ELEVENLABS_API_BASE ?? 'https://api.elevenlabs.io'}/v1/music?output_format=mp3_44100_128`, {method: 'POST', headers: {'xi-api-key': key, 'content-type': 'application/json'},
        body: JSON.stringify({prompt: `${brief}. Instrumental background score for a narrated documentary explainer: steady, no vocals, no sudden drops, loops cleanly.`, music_length_ms: secs * 1000, force_instrumental: true})});
      if (r.status === 402) die('ElevenLabs says payment required: music needs a paid plan');
      if (!r.ok) die(`ElevenLabs ${r.status}: ${(await r.text()).slice(0, 300)}`);
      appendCostEntry(ledger, {at: new Date().toISOString(), provider: 'elevenlabs', kind: 'music', slug, lang, seconds: secs, credits: musicCredits(secs), model: 'music_v1'});
      const file = `made/${slug}-${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}.mp3`;
      mkdirSync(join(lib, 'made'), {recursive: true});
      writeFileSync(join(lib, file), Buffer.from(await r.arrayBuffer()));
      const track: Track = {file, title: `Made for ${slug}: ${brief.slice(0, 60)}`, source: 'ElevenLabs Music', licence: 'ElevenLabs paid plan (generated for this channel)', mood: brief.slice(0, 200)};
      writeFileSync(libF, JSON.stringify({tracks: [...known, track]}, null, 1) + '\n');
      use(file);
      return;
    }
    if (arg('use')) {
      const file = arg('use')!.replace(/^music\//, '');
      if (file.includes('..') || !existsSync(join(lib, file))) die(`no music/${file}`);
      use(file);
      return;
    }
    if (flag('none')) {
      writeFileSync(f.music, JSON.stringify({file: null, title: 'No music', at: new Date().toISOString()}, null, 1) + '\n');
      console.log('ok no soundtrack: the build adds no music, not even the channel\'s bed');
      return;
    }
    if (!existsSync(lib)) die('no music/ folder in the channel yet: download tracks into music/ and note each one in music/library.json ({"tracks": [{"file", "title", "source", "url", "licence", "credit"}]})');
    const files = readdirSync(lib, {recursive: true, encoding: 'utf8'}).filter((x) => /\.(mp3|wav|m4a|aac|ogg|flac)$/i.test(x)).sort();
    if (!files.length) die('music/ has no audio files yet');
    const rows = files.map((x) => ({...meta(x), seconds: seconds(join(lib, x))}));
    if (flag('json')) console.log(JSON.stringify(rows, null, 1));
    else for (const t of rows) console.log(`${t.file}  ${Math.floor(t.seconds / 60)}:${String(t.seconds % 60).padStart(2, '0')}  ${t.licence ?? '(licence not noted: ask the owner where it came from)'}${t.credit ? `  credit: ${t.credit}` : ''}${t.mood ? `  · ${t.mood}` : ''}`);
  },
};
