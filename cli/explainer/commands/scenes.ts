/** The 3D and code-drawn scenes, rendered by the channel's Remotion project. */
import {spawnSync} from 'node:child_process';
import {existsSync, readdirSync, renameSync, rmSync, statSync} from 'node:fs';
import {join, relative, resolve} from 'node:path';
import {PUBLIC} from '../../channel';
import {sceneKey} from '../../../src/explainer/freshness';
import {sceneNamed} from '../../../src/explainer/scene-code';
import type {Alignment} from '../../../src/explainer/timing';
import {browserReady, libraryEntry, linkSceneMedia, scenesDir} from '../../../src/scaffold/scenes';
import {RUNTIME_MARK} from '../../../src/store/runtime';
import {layoutOf, ON_THE_RIGHT} from '../../../src/explainer/host';
import {readHost} from '../../../src/explainer/host-take';
import type {SongFile} from '../../../src/notes/lesson';
import {paceFor, sceneContract} from '../../../src/styles/scene-contract';
import {ownRenderTmp} from '../../render-tmp';
import {type Command, die, readJson} from '../command';
import {idOf} from '../video';

export const scenes: Command = {
  name: 'scenes',
  valued: ['only', 'since'],
  usage: [
    'vp explainer scenes <slug> [--only a,b] [--since <time>]   render shots\' 3D scenes (shot "scene": a composition in the channel\'s Remotion project scenes/) to frames',
  ],
  run: async (c) => {
    const {arg, ch, slug, f, shotList, needVoice, noteMade} = c;
    // Each shot with a "scene" is rendered by the channel's Remotion project (scenes/, or channel.yaml explainer.scenes)
    // to PNG frames the build plays as that shot's picture. The composition gets {shot, duration, words} as props
    // (words: [word, seconds into the shot]) and should take its length from duration (calculateMetadata).
    const s = shotList(); needVoice();
    const only = arg('only')?.split(',').map((x) => x.trim()).filter(Boolean);
    const todo = s.shots.filter((x) => x.scene && (!only || only.includes(x.id) || only.includes(x.scene!)));
    const since = arg('since') ? Date.parse(arg('since')!) : 0;
    if (Number.isNaN(since)) die(`--since ${arg('since')}: not a time (ISO, e.g. 2026-12-21T04:10:00Z)`);
    if (!todo.length) die(only ? `no shot with a scene matches ${only.join(',')}` : 'no shot has a "scene" yet');
    const proj = scenesDir(process.cwd(), ch);
    if (!existsSync(join(proj, 'package.json'))) die(`no Remotion project at ${proj} (package.json): vp scenes setup makes one, or set explainer.scenes in channel.yaml`);
    const bin = join(proj, 'node_modules', '.bin', process.platform === 'win32' ? 'remotion.cmd' : 'remotion');
    // A channel folder from the store (vp pull) has the scene code but no install: render with the platform's Remotion.
    const platformRuntime = !existsSync(bin) && existsSync(join(proj, 'node_modules', RUNTIME_MARK));
    if (!existsSync(bin) && !platformRuntime) die(`Remotion is not installed in ${proj}: vp scenes setup`);
    if (!browserReady(proj)) console.log("Remotion's browser is not downloaded yet: this first render downloads it (about 460 MB). vp scenes setup does it ahead.");
    ownRenderTmp();
    const entry = ['src/index.ts', 'src/index.tsx', 'src/index.js'].find((e) => existsSync(join(proj, e))) ?? die(`no src/index.ts in ${proj}`);
    const kitEntry = todo.some((x) => x.library) ? libraryEntry(proj) ?? die(`a shot uses the style library, but the video kit is not installed in ${proj}: vp scenes setup --kit`) : entry;
    // A shot's own photos ("media/<file>" in images or hero) come from the channel's media folder.
    const linked = linkSceneMedia(proj, PUBLIC(), (ch as unknown as {media?: {dir?: string}}).media?.dir ?? 'media');
    if (linked === 'linked' || linked === 'copied') console.log(`channel media ${linked} into ${relative(process.cwd(), join(proj, 'public'))}`);
    const times = new Map((readJson(f.times) as [string, number, number][]).map(([id, a, b]) => [id, [a, b] as const]));
    const words: [string, number][] = [];
    if (existsSync(f.alignment)) {
      const al = readJson(f.alignment) as Alignment;
      let cur = '', t0 = 0;
      al.characters.forEach((c, i) => {
        if (/\s/.test(c)) { if (cur) words.push([cur, t0]); cur = ''; return; }
        if (!cur) t0 = al.character_start_times_seconds[i];
        cur += c;
      });
      if (cur) words.push([cur, t0]);
    }
    // A song scene draws the notes of the video's own voice, from the song's clock: neighbouring shots join without a jump.
    const sings = (x: (typeof todo)[number]) => !!x.library && !!sceneContract(x.library.scene)?.song, singer = readHost(f);
    const song = todo.some(sings) ? (existsSync(f.notes) ? readJson(f.notes) as SongFile : die(`${todo.find(sings)!.library!.scene} draws the notes of a sung voice, and this video has none: vp explainer sing ${slug} <recording>`)) : undefined;
    const songProps = (x: (typeof todo)[number], from: number, length: number) => ({song: {...song, from, length, beside: !!singer && ON_THE_RIGHT.includes(layoutOf(singer, x, s.shots))}});
    // A scene nobody has written stops here, all of them named at once, not one by one after the others have rendered.
    const named = sceneNamed(proj), unsure = todo.filter((x) => !x.library && !named(x.scene!));
    if (unsure.length) {
      const props = {shot: unsure[0].id, duration: 5, words: []};
      const ids = platformRuntime
        ? await import('../../scene-runtime').then((r) => r.sceneIds(proj, entry, props)).catch(() => undefined)
        : (() => { const r = spawnSync(bin, ['compositions', entry, '--quiet', `--props=${JSON.stringify(props)}`], {cwd: proj, encoding: 'utf8'}); return r.status === 0 ? r.stdout.split(/\s+/).filter(Boolean) : undefined; })();
      const gone = ids ? unsure.filter((x) => !ids.includes(x.scene!)) : [];
      if (gone.length) die(`nothing rendered: ${gone.length} of ${todo.length} scenes have no code in ${relative(process.cwd(), proj) || '.'}/src: ${gone.map((x) => `${x.scene} (shot ${x.id})`).join(', ')}. Write them, or give their shots a library scene; the others can render now with --only`);
    }
    for (const sh of todo) {
      const span = times.get(sh.id) ?? die(`shot ${sh.id} has no timing: vp explainer times ${slug}`);
      const duration = Math.round((span[1] - span[0]) * 1000) / 1000;
      const props = {shot: sh.id, duration, words: words.filter(([, t]) => t >= span[0] && t < span[1]).map(([w, t]) => [w, Math.round((t - span[0]) * 1000) / 1000]),
        // A library scene plays at the pace that fills its line (its own length over the shot's) unless the shot sets one.
        ...(sings(sh) ? {scene: sh.library!.scene, props: {...sh.library!.props, ...songProps(sh, span[0], duration)}}
          : sh.library ? {scene: sh.library.scene, props: {...(paceFor(sh.library.scene, duration) ? {pace: paceFor(sh.library.scene, duration)} : {}), ...(sh.library.props ?? {})}} : {})};
      // A library scene renders through the kit's one composition (vp scenes setup --kit); its frames go to scenes/<scene>.
      const comp = sh.library ? 'StyleScene' : sh.scene!, from = sh.library ? kitEntry : entry;
      // Remotion refuses a sequence folder whose name looks like it has an extension (x.rendering): a plain suffix.
      const out = resolve(f.dir, 'scenes', sh.scene!), tmp = `${out}-rendering`;
      // --since <time> (the studio resuming a render a restart stopped): a scene whose frames were finished after that
      // time is kept; the one it was half way through starts over (its -rendering folder is dropped).
      if (since && existsSync(out) && statSync(out).mtimeMs >= since && readdirSync(out).some((x) => x.endsWith('.png'))) { console.log(`== ${sh.scene}: already rendered by this run, kept`); continue; }
      rmSync(tmp, {recursive: true, force: true});
      console.log(`== ${sh.scene}${sh.library ? ` = ${sh.library.scene}` : ''} (shot ${sh.id}, ${duration.toFixed(1)} s)`);
      const r = platformRuntime
        ? await import('../../scene-runtime').then(({renderSceneSequence}) => renderSceneSequence({proj, entry: from, comp, outDir: tmp, props})).then(() => ({status: 0}), (e) => { console.error(String(e?.message ?? e)); return {status: 1}; })
        : spawnSync(bin, ['render', from, comp, tmp, '--sequence', '--image-format=png', '--gl=angle', '--concurrency=4', `--props=${JSON.stringify(props)}`], {cwd: proj, stdio: 'inherit'});
      if (r.status !== 0) { rmSync(tmp, {recursive: true, force: true}); die(`Remotion could not render ${sh.scene} (exit ${r.status})`); }
      // Swap in only when the whole render worked: a stopped render keeps the old frames.
      rmSync(out, {recursive: true, force: true});
      renameSync(tmp, out);
      noteMade(f.scenesMade, sh.scene!, sceneKey(sh, idOf(f.style)));
      console.log(`  ${readdirSync(out).filter((x) => x.endsWith('.png')).length} frames -> ${relative(process.cwd(), out)}`);
    }
    console.log(`ok ${todo.length} scene${todo.length > 1 ? 's' : ''} rendered`);
  },
};
