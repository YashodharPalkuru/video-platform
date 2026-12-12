// Line-art asset generator: SVG checker/normaliser, kit part format, store, missing refs, sheet.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, writeFileSync, existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {checkSvg} from '../src/assets/check';
import {formatPart, partsToSvg, readPart} from '../src/assets/parts';
import {DEFAULT_STYLE, AssetsConfig, styleFor} from '../src/assets/style';
import {brief} from '../src/assets/brief';
import {assetRefs, missingAssets} from '../src/assets/missing';
import {contactSheet} from '../src/assets/sheet';
import {AssetStore} from '../src/assets/store';
import {Channel} from '../src/schema/channel';

const icon = DEFAULT_STYLE.icon;
const svg = (body: string, attrs = 'fill="none"') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" ${attrs} stroke="currentColor">${body}</svg>`;
const codes = (r: ReturnType<typeof checkSvg>) => r.issues.map((i) => `${i.level}:${i.code}`);

test('the brief example passes, and the brief carries the style numbers', () => {
  const b = brief('icon', icon);
  const ex = b.slice(b.indexOf('```svg') + 6, b.lastIndexOf('```'));
  const r = checkSvg(ex, icon);
  assert.equal(r.ok, true, JSON.stringify(r.issues));
  assert.equal(r.title, 'Kettle');
  assert.equal(r.stats.accent, 1);
  assert.match(b, /x 4–44, y 4–44/);
  assert.match(brief('diagram', DEFAULT_STYLE.diagram), /viewBox="0 0 480 270"/);
});

test('normalises elements to kit parts: lines, polygons, relative paths, H/V, dots, groups', () => {
  const r = checkSvg(svg(`
    <line x1="8" y1="40" x2="40" y2="40"/>
    <polygon points="12,36 24,10 36,36"/>
    <path d="m 10 10 h 4 v 4 z"/>
    <g transform="translate(2 0)" class="accent"><circle cx="22" cy="26" r="2" fill="currentColor"/></g>
    <rect x="16" y="28" width="16" height="6" rx="2"/>`), icon);
  assert.equal(r.ok, true, JSON.stringify(r.issues));
  assert.deepEqual(r.parts, [
    'M 8 40 L 40 40',
    'M 12 36 L 24 10 L 36 36 Z',
    'M 10 10 L 14 10 L 14 14 Z',
    '{translate(2 0)}!d 22 26',
    'r 16 28 16 6 2',
  ]);
});

test('normalising is idempotent: the saved SVG checks to the same parts', () => {
  const first = checkSvg(svg('<path d="M 6 24 A 18 18 0 0 1 42 24"/><circle cx="24" cy="30" r="8"/><ellipse class="accent" cx="24" cy="30" rx="3" ry="2"/>'), icon);
  assert.equal(first.ok, true, JSON.stringify(first.issues));
  const again = checkSvg(partsToSvg(first.parts), icon);
  assert.deepEqual(again.parts, first.parts);
  assert.deepEqual(again.issues, []);
});

test('rejects what the renderer cannot draw or the style forbids', () => {
  assert.ok(codes(checkSvg(svg('<text x="10" y="20">Hi</text>'), icon)).includes('error:ELEMENT'));
  assert.ok(codes(checkSvg(svg('<image href="x.png"/>'), icon)).includes('error:ELEMENT'));
  assert.ok(codes(checkSvg(svg('<path d="M 8 8 L 40 40" opacity="0.5"/>'), icon)).includes('error:ATTRIBUTE'));
  assert.ok(codes(checkSvg(svg('<path d="M 8 8 L 40 40" stroke-dasharray="2 2"/>'), icon)).includes('error:ATTRIBUTE'));
  assert.ok(codes(checkSvg(svg('<path d="M 8 8 L 40 40"/>').replace('0 0 48 48', '0 0 24 24'), icon)).includes('error:VIEWBOX'));
  assert.ok(codes(checkSvg('<svg viewBox="0 0 48 48"><path d="M 8 8 L 40 40"></svg>', icon)).includes('error:PARSE'));
  assert.ok(codes(checkSvg(svg('<path d="M 8 8 Q"/>'), icon)).includes('error:GEOMETRY'));
});

test('fills: SVG default fill is black, so a file without fill="none" is reported; big filled circles are not dots', () => {
  const r = checkSvg(svg('<rect x="8" y="8" width="32" height="32"/>', ''), icon);
  assert.ok(codes(r).includes('error:FILL'));
  assert.match(r.issues[0].fix!, /fill="none"/);
  assert.ok(codes(checkSvg(svg('<circle cx="24" cy="24" r="8" fill="currentColor"/>'), icon)).includes('error:FILL'));
  assert.equal(checkSvg(svg('<circle cx="24" cy="24" r="8" fill="currentColor"/>'), {...icon, fills: 'any'}).ok, true);
});

test('live area and clipping follow geometry, transforms and arcs', () => {
  assert.ok(codes(checkSvg(svg('<path d="M 2 24 H 30"/>'), icon)).includes('error:LIVE_AREA'));
  assert.ok(codes(checkSvg(svg('<g transform="translate(10 0)"><path d="M 20 24 H 40"/></g>'), icon)).includes('error:LIVE_AREA'));
  // an arc whose endpoints are inside but whose large bulge leaves the live area
  assert.ok(codes(checkSvg(svg('<path d="M 8 24 A 16 16 0 0 1 40 24 A 22 22 0 1 1 8 24"/>'), icon)).includes('error:LIVE_AREA'));
  // curve control points may leave the live area as long as the curve does not
  assert.equal(checkSvg(svg('<path d="M 8 30 C 8 0 40 0 40 30"/>'), icon).ok, true);
});

test('accent count, tiny details, colours and duplicates', () => {
  const r = checkSvg(svg('<path class="accent" d="M 8 8 H 40"/><path class="accent" d="M 8 40 H 40"/>'), icon);
  assert.ok(codes(r).includes('error:ACCENT'));
  const w = checkSvg(svg('<path d="M 20 20 H 21"/><path d="M 8 30 H 40" stroke="#ff0000"/><path d="M 8 36 H 40"/><path d="M 8 36 H 40"/>'), icon);
  assert.equal(w.ok, true);
  assert.deepEqual(codes(w).sort(), ['warn:COLOUR', 'warn:DUPLICATE', 'warn:TINY']);
});

test('part format matches the video-core kit (fixtures copied from its library)', () => {
  const kit = ['r 14 6 20 36 3', '!M 20 6 A 4 4 0 0 0 28 6', '!d 24 24', '{rotate(-45 24 24)}r 4 18 20 12 6', 'c 24 30 3', 'e 24 12 10 4'];
  for (const k of kit) assert.equal(formatPart(readPart(k)), k);
  assert.match(partsToSvg(['!d 24 24']), /<circle cx="24" cy="24" r="2.4" class="accent" fill="#D02A06" stroke="none"\/>/);
});

test('store: new draft -> check -> save writes svg, metadata, index; errors block the save', () => {
  const root = mkdtempSync(join(tmpdir(), 'assets-'));
  const store = new AssetStore(root, AssetsConfig.parse({}), () => '2026-12-12T00:00:00.000Z');
  assert.throws(() => store.newDraft({name: 'Bad-Name', kind: 'icon', description: 'x', tags: []}), /camelCase/);
  const f = store.newDraft({name: 'kettle', kind: 'icon', description: 'Electric kettle, side view', tags: ['kitchen'], author: 'claude'});
  assert.equal(store.save('kettle').result.ok, false); // empty canvas
  writeFileSync(f.svg, svg('<path d="M 12 40 H 36 L 33 18 H 15 Z"/><path class="accent" d="M 19 32 H 29"/><path fill="black" d="M 8 8 H 9"/>'));
  assert.equal(store.save('kettle').result.ok, false); // filled path
  writeFileSync(f.svg, svg('<title>Kettle</title><path d="M 12 40 H 36 L 33 18 H 15 Z"/><path class="accent" d="M 19 32 H 29"/>'));
  const s = store.save('kettle');
  assert.equal(s.result.ok, true);
  assert.equal(s.meta!.licence.startsWith('Own work'), true);
  assert.equal(s.meta!.author, 'claude');
  assert.equal(s.meta!.title, 'Kettle');
  assert.equal(existsSync(join(root, 'drafts', 'kettle.svg')), false);
  assert.deepEqual(store.index(), {kettle: {kind: 'icon', box: [48, 48], parts: ['M 12 40 L 36 40 L 33 18 L 15 18 Z', '!M 19 32 L 29 32']}});
  assert.match(readFileSync(join(root, 'icons', 'kettle.svg'), 'utf8'), /^<svg[^>]+viewBox="0 0 48 48"[^>]*><title>Kettle<\/title>/);
  assert.throws(() => store.newDraft({name: 'kettle', kind: 'icon', description: 'again', tags: []}), /already saved/);
  assert.equal(store.list().length, 1);
});

test('channel style overrides merge over the platform defaults', () => {
  const ch = Channel.parse({version: 1, name: 'X', assets: {style: {icon: {maxAccent: 0, live: 2}}}});
  const s = styleFor('icon', ch.assets);
  assert.equal(s.maxAccent, 0); assert.equal(s.live, 2); assert.equal(s.stroke, 3);
  assert.equal(Channel.parse({version: 1, name: 'Y'}).assets.dir, 'assets');
  assert.equal(checkSvg(svg('<path class="accent" d="M 8 8 H 40"/>'), s).ok, false);
});

test('missing: icon names in props (any depth, arrays, Component.prop) that nothing provides', () => {
  const sb = {scenes: [
    {id: 's1', component: 'Icon', props: {name: 'kettle', at: '@m'}},
    {id: 's2', component: 'Grid', props: {items: [{icon: 'gear', label: '$text.a'}, {icon: 'toaster'}], icons: ['plug', 'kettle']}},
    {id: 's3', component: 'Title', props: {name: 'notAnIcon'}},
  ]};
  const refs = assetRefs(sb, ['icon', 'icons', 'Icon.name']);
  assert.deepEqual(refs.map((r) => r.name), ['kettle', 'gear', 'toaster', 'plug', 'kettle']);
  assert.deepEqual(missingAssets(refs, new Set(['kettle', 'gear', 'plug'])).map((m) => `${m.scene}:${m.path}`), ['s2:items[1].icon']);
});

test('contact sheet: one SVG with every name, both grounds', () => {
  const out = contactSheet([{name: 'kettle', kind: 'icon', parts: ['r 10 10 28 28 4', '!d 24 24'], box: [48, 48], stroke: 3, live: 4}, {name: 'flow', kind: 'diagram', parts: ['r 20 20 100 60 8'], box: [480, 270], stroke: 3, live: 12, note: 'draft'}], {title: 'T'});
  assert.match(out, /^<svg/);
  assert.ok(out.includes('>kettle<') && out.includes('>flow<') && out.includes('#111111') && out.includes('#F2F2F2'));
});
