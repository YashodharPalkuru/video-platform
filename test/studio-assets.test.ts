// Studio asset panels: library + drafts on the channel, missing icon names per video.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parse} from 'yaml';
import {readFileSync} from 'node:fs';
import {Channel} from '../src/schema/channel';
import {assets} from '../src/studio/extensions/assets';

const repo = fileURLToPath(new URL('..', import.meta.url));

test('asset panels: library, draft check results, save actions only for passing drafts, missing names', async () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-assets-'));
  try {
    cpSync(join(repo, 'examples/minimal'), root, {recursive: true});
    const channel = Channel.parse(parse(readFileSync(join(root, 'channel.yaml'), 'utf8')));
    mkdirSync(join(root, 'assets/drafts'), {recursive: true});
    const head = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" fill="none">';
    writeFileSync(join(root, 'assets/drafts/goodOne.svg'), `${head}<path d="M 8 24 H 40"/></svg>`);
    writeFileSync(join(root, 'assets/drafts/goodOne.json'), JSON.stringify({name: 'goodOne', kind: 'icon', description: 'a line', tags: []}));
    writeFileSync(join(root, 'assets/drafts/badOne.svg'), `${head}<text>x</text></svg>`);
    writeFileSync(join(root, 'assets/drafts/badOne.json'), JSON.stringify({name: 'badOne', kind: 'icon', description: 'text', tags: []}));
    const ctx = {root, channel, channelId: 'c', platform: repo};
    const lib = await assets.view('library', ctx);
    const stats = lib.sections.find((s) => s.kind === 'stats') as any;
    assert.deepEqual(stats.items.map((i: any) => i.value), [11, 2, 2]);
    const drafts = lib.sections.find((s) => s.kind === 'table' && s.title === 'Drafts') as any;
    assert.deepEqual(drafts.rows.map((r: any) => `${r.name}:${r.result}`), ['badOne:1 error', 'goodOne:pass']);
    const acts = (lib.sections.find((s) => s.kind === 'actions') as any).items.map((a: any) => a.vp.join(' '));
    assert.ok(acts.includes('asset save goodOne') && !acts.includes('asset save badOne'));
    assert.ok(lib.sections.some((s) => s.kind === 'files' && s.items.some((f) => f.path === 'assets/sheet.svg')));

    mkdirSync(join(root, 'videos/icons'), {recursive: true});
    writeFileSync(join(root, 'videos/icons/storyboard.json'), JSON.stringify({scenes: [{id: 's1', component: 'Icon', props: {name: 'kettle'}}, {id: 's2', component: 'X', props: {icon: 'blender'}}]}));
    const v = await assets.view('missing', {...ctx, slug: 'icons'});
    const table = v.sections.find((s) => s.kind === 'table') as any;
    assert.deepEqual(table.rows.map((r: any) => r.name), ['blender']);
    assert.ok(v.sections.some((s) => s.kind === 'alert'), 'kit names unknown is said');
  } finally { rmSync(root, {recursive: true}); }
});
