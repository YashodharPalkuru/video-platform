/** The painted pictures, on the owner's own plan. */
import {existsSync, mkdirSync, renameSync} from 'node:fs';
import {basename, dirname, join} from 'node:path';
import {imageKey} from '../../../src/explainer/freshness';
import {type Command, die, readJson} from '../command';
import {paint} from '../paint';

export const image: Command = {
  name: 'image',
  valued: ['out', 'prompt', 'ref'],
  usage: [
    'vp explainer image <slug> --out <rel.png> --prompt "..." [--ref <rel.png>]...   one image (owner\'s plan: Codex, or agy per explainer.images)',
  ],
  run: (c) => {
    const {arg, f, many, noteMade} = c;
    const out = arg('out') ?? die('--out <path in the video folder, e.g. look/blueprint.png>');
    const prompt = arg('prompt') ?? die('--prompt "<what the picture shows>"');
    paint(c, out, prompt, many('ref'));
    if (/^images\//.test(out)) noteMade(f.imagesMade, out); // painted from its own words: nothing to compare it with
  },
};

export const images: Command = {
  name: 'images',
  valued: ['only', 'redo', 'note'],
  usage: [
    'vp explainer images <slug> [--only <id,id>]  every shot image that is missing (from shots.json picture + look)',
    'vp explainer images <slug> --redo <image> --note "<what to change>"   repaint one image (the old one goes to images/.old/)',
  ],
  run: (c) => {
    const {arg, f, shotList, noteMade} = c;
    const s = shotList();
    const look = existsSync(f.look) ? readJson(f.look) : {};
    const only = arg('only')?.split(',');
    const todo = new Map<string, {prompt: string; refs: string[]; key: string}>();
    const redo = arg('redo');
    if (redo) {
      // One image again, with the owner's note: the old one is kept in images/.old/ (the board shows it as earlier).
      const sh = s.shots.find((x) => x.image === redo || x.reveal?.image === redo) ?? die(`no shot uses ${redo}`);
      if (!sh.picture) die(`shot ${sh.id} has no "picture" to paint from`);
      const note = (arg('note') ?? '').trim();
      const old = join(f.dir, redo);
      let keep = '';
      if (existsSync(old)) {
        keep = join(f.dir, 'images', '.old', `${basename(redo).replace(/\.[^.]+$/, '')}-${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}${redo.match(/\.[^.]+$/)?.[0] ?? '.png'}`);
        mkdirSync(dirname(keep), {recursive: true});
        renameSync(old, keep);
      }
      const style = redo === sh.reveal?.image ? look.reveal ?? look.style : look.style;
      try { paint(c, redo, `${look.prompt ? `${look.prompt} ` : ''}${sh.picture}${note ? ` The owner's note on the last version, follow it: ${note}` : ''}`, [style, ...(sh.refs ?? [])].filter(Boolean)); }
      catch (e) { if (keep && !existsSync(old)) renameSync(keep, old); die(`✗ ${redo}: ${(e as Error).message} (the old image is back in place)`); }
      noteMade(f.imagesMade, redo, imageKey(sh, redo, look));
      console.log(`ok repainted ${redo}`);
      return;
    }
    for (const sh of s.shots) {
      if (only && !only.includes(sh.id)) continue;
      if (sh.scene && !only) continue; // a scene draws its own picture: paint its backdrop only when asked by shot id
      for (const img of [sh.image, sh.reveal?.image]) {
        if (!img || img === 'grid' || img.startsWith('#') || existsSync(join(f.dir, img)) || todo.has(img)) continue;
        if (!sh.picture) { console.log(`skip ${img}: shot ${sh.id} has no "picture" to paint from`); continue; }
        const style = img === sh.reveal?.image ? look.reveal ?? look.style : look.style;
        todo.set(img, {prompt: `${look.prompt ? `${look.prompt} ` : ''}${sh.picture}`, refs: [style, ...(sh.refs ?? [])].filter(Boolean), key: imageKey(sh, img, look)});
      }
    }
    if (!todo.size) { console.log('every shot image exists'); return; }
    console.log(`${todo.size} image(s) to paint, about 2-3 minutes each`);
    let failed = 0;
    for (const [img, t] of todo) { try { paint(c, img, t.prompt, t.refs); noteMade(f.imagesMade, img, t.key); } catch (e) { failed++; console.log(`✗ ${img}: ${(e as Error).message}`); } }
    if (failed) die(`${failed} image(s) failed: run again to retry only those`);
  },
};
