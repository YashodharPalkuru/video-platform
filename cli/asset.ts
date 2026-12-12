/**
 * vp asset: line-art icons and diagrams in the channel's style, written by a person or by Claude (skill video-assets),
 * checked and normalised here. No image APIs: the writer draws SVG, this command keeps it on-style.
 *   vp asset brief [--kind icon|diagram]               the drawing rules (from the style numbers)
 *   vp asset new <name> --desc "..." [--kind icon] [--tags a,b] [--cat c] [--title T] [--author A]
 *   vp asset check [name|file.svg ...] [--kind k] [--json]   drafts by default; exit 1 on errors
 *   vp asset save <name ...> [--force]                 normalise, write <dir>/<kind>s/, rebuild index.json
 *   vp asset list [--json]                             saved assets and drafts
 *   vp asset missing <video> [--json]                  names the storyboard uses that neither kit nor channel has
 *   vp asset sheet [name ...] [--drafts] [--out f.svg] contact sheet (light + dark, grid, 48/24 px)
 *   vp asset index                                     rebuild index.json from the saved files
 */
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {basename, dirname, relative} from 'node:path';
import {brief} from '../src/assets/brief';
import {assetRefs, missingAssets} from '../src/assets/missing';
import {contactSheet, type SheetItem} from '../src/assets/sheet';
import {KINDS, styleFor, type AssetKind} from '../src/assets/style';
import type {CheckResult} from '../src/assets/check';
import {loadChannel, storyboardPath} from './channel';
import {assetStore, knownAssetNames} from './assets-channel';

const [cmd, ...args] = process.argv.slice(2);
const opt = (k: string) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : undefined; };
const flag = (k: string) => args.includes(`--${k}`);
const VALUED = new Set(['--kind', '--desc', '--tags', '--cat', '--title', '--author', '--out']);
const positional = args.filter((a, i) => !a.startsWith('--') && !VALUED.has(args[i - 1]));
const fail = (msg: string, code = 2): never => { console.error(msg); process.exit(code); };
const kindOf = (k: string | undefined): AssetKind => {
  const v = (k ?? 'icon') as AssetKind;
  return KINDS.includes(v) ? v : fail(`--kind must be ${KINDS.join(' or ')}`);
};
const report = (label: string, r: CheckResult) => {
  console.log(`${r.ok ? 'OK    ' : 'FAILED'}  ${label}  (${r.stats.parts} parts, ${r.stats.accent} accent)`);
  for (const i of r.issues) console.log(`  ${i.level === 'error' ? 'ERROR' : 'warn '} ${i.code}${i.where ? ` ${i.where}` : ''}: ${i.msg}${i.fix ? `\n        fix: ${i.fix}` : ''}`);
};

const ch = loadChannel();
const store = assetStore();

try {
switch (cmd) {
  case 'brief': console.log(brief(kindOf(opt('kind')), styleFor(kindOf(opt('kind')), ch.assets))); break;

  case 'new': {
    const name = positional[0] ?? fail('usage: vp asset new <name> --desc "what it shows" [--kind icon|diagram]');
    const description = opt('desc') ?? fail('--desc is required: one line on what the asset shows (kept as its record)');
    const f = store.newDraft({name, kind: kindOf(opt('kind')), description, tags: (opt('tags') ?? '').split(',').map((t) => t.trim()).filter(Boolean), category: opt('cat'), title: opt('title'), author: opt('author')});
    console.log(`draft ${relative('.', f.svg)}\nDraw it there (rules: vp asset brief${opt('kind') ? ` --kind ${opt('kind')}` : ''}), then vp asset check ${name} and vp asset save ${name}.`);
    break;
  }

  case 'check': {
    const targets = positional.length ? positional : store.listDrafts().map((d) => d.name);
    if (!targets.length) { console.log('no drafts to check (vp asset new <name> starts one)'); break; }
    const results = targets.map((t) => {
      if (t.endsWith('.svg')) {
        if (!existsSync(t)) fail(`no file ${t}`);
        const kind = opt('kind') ? kindOf(opt('kind')) : basename(dirname(t)) === 'diagrams' ? 'diagram' : 'icon';
        return {name: t, result: store.check(readFileSync(t, 'utf8'), kind)};
      }
      const d = store.draft(t);
      return {name: t, result: store.check(d.svg, d.meta.kind)};
    });
    if (flag('json')) console.log(JSON.stringify(results.map(({name, result}) => ({name, ok: result.ok, issues: result.issues, stats: result.stats})), null, 1));
    else for (const {name, result} of results) report(name, result);
    process.exit(results.every((r) => r.result.ok) ? 0 : 1);
  }

  case 'save': {
    if (!positional.length) fail('usage: vp asset save <name ...> [--force]');
    let bad = 0;
    for (const name of positional) {
      const {result, file} = store.save(name, {force: flag('force')});
      report(name, result);
      if (file) console.log(`  saved ${relative('.', file)}`); else bad++;
    }
    if (!bad) console.log(`index ${relative('.', store.indexFile)} (${Object.keys(store.index()).length} assets)`);
    process.exit(bad ? 1 : 0);
  }

  case 'list': {
    const saved = store.list(); const drafts = store.listDrafts();
    if (flag('json')) { console.log(JSON.stringify({saved, drafts}, null, 1)); break; }
    for (const m of saved) console.log(`${m.kind.padEnd(8)} ${m.name.padEnd(24)} ${m.description}`);
    for (const d of drafts) console.log(`draft    ${d.name.padEnd(24)} ${d.description}`);
    console.log(`${saved.length} saved, ${drafts.length} drafts in ${relative('.', store.root) || '.'}/`);
    break;
  }

  case 'missing': {
    const video = positional[0] ?? fail('usage: vp asset missing <video>');
    const file = storyboardPath(video);
    if (!existsSync(file)) fail(`no storyboard ${file}`);
    const refs = assetRefs(JSON.parse(readFileSync(file, 'utf8')), ch.assets.refs);
    const {names, kit} = await knownAssetNames();
    const miss = missingAssets(refs, names);
    if (flag('json')) { console.log(JSON.stringify({video, refs: refs.length, kitKnown: kit, missing: miss}, null, 1)); }
    else {
      if (!kit) console.log('note: the registry does not export iconNames, so kit icons count as missing (export {ICON_NAMES as iconNames} from the kit)');
      for (const m of miss) console.log(`missing  ${m.name.padEnd(24)} scene ${m.scene} ${m.path}   -> vp asset new ${m.name} --desc "..."`);
      console.log(`${refs.length} asset references, ${miss.length} missing`);
    }
    process.exit(miss.length ? 1 : 0);
  }

  case 'sheet': {
    const index = store.index();
    const items: SheetItem[] = [];
    const names = positional.length ? positional : Object.keys(index);
    for (const n of names) {
      const e = index[n]; if (!e) { if (!flag('drafts')) fail(`no saved asset ${n}`); continue; }
      const s = styleFor(e.kind, ch.assets);
      items.push({name: n, kind: e.kind, parts: e.parts, box: e.box, stroke: s.stroke, live: s.live});
    }
    if (flag('drafts')) for (const d of store.listDrafts()) {
      if (positional.length && !positional.includes(d.name)) continue;
      const r = store.check(store.draft(d.name).svg, d.kind); const s = styleFor(d.kind, ch.assets);
      const w = r.issues.length;
      if (r.ok) items.push({name: d.name, kind: d.kind, parts: r.parts, box: s.box, stroke: s.stroke, live: s.live, note: w ? `draft · ${w} warning${w > 1 ? 's' : ''}` : 'draft'});
      else console.log(`skipped draft ${d.name}: ${r.issues.filter((i) => i.level === 'error').length} errors (vp asset check ${d.name})`);
    }
    if (!items.length) fail('nothing to show: save an asset first, or pass --drafts', 1);
    const out = opt('out') ?? `${store.root}/sheet.svg`;
    writeFileSync(out, contactSheet(items, {title: `${ch.name}: assets`}));
    console.log(`sheet ${relative('.', out)} (${items.length} assets; open it in a browser)`);
    break;
  }

  case 'index': console.log(`index ${relative('.', store.indexFile)} (${Object.keys(store.writeIndex()).length} assets)`); break;

  default: fail('usage: vp asset <brief|new|check|save|list|missing|sheet|index> (see cli/asset.ts)');
}
} catch (e) {
  // Expected failures (bad name, missing draft, unreadable registry) print one line, not a stack.
  fail(`error: ${(e as Error).message}`, 1);
}
