import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {listTemplates, markdownOnly, readTemplate, saveTemplate, startFrom, templateId, videoMaterial, videoTemplate} from '../src/templates/templates';
import {planArchive} from '../src/archive/archive';
import {directorPrompt} from '../src/studio/director';

test('templates: save, list, read, use on a new video', () => {
  const ws = mkdtempSync(join(tmpdir(), 'tpl-'));
  const id = templateId(ws, 'Comic book explainer!');
  assert.equal(id, 'comic-book-explainer');
  saveTemplate(ws, id, '---\ntitle: Comic book explainer\nsummary: Panels as code.\n---\n# Comic\n\n## Look\nCream paper.');
  assert.equal(templateId(ws, 'Comic book explainer'), 'comic-book-explainer-2');
  const [t] = listTemplates(ws);
  assert.equal(t.title, 'Comic book explainer');
  assert.equal(t.summary, 'Panels as code.');
  const v = join(ws, 'ch', 'videos', 'x');
  startFrom(ws, v, {template: id});
  assert.equal(videoTemplate(v), id);
  assert.match(readFileSync(join(v, 'template.md'), 'utf8'), /Cream paper/);
  assert.equal(readTemplate(ws, 'nope'), null);
  assert.throws(() => readTemplate(ws, '../x'));
});

test('templates: a video\'s material carries the chat with its picks', () => {
  const d = mkdtempSync(join(tmpdir(), 'tplv-'));
  writeFileSync(join(d, 'story.md'), 'The story');
  const chat = join(d, 'chat.json');
  writeFileSync(chat, JSON.stringify({messages: [{role: 'you', text: 'make it calm'}, {role: 'claude', text: 'pick a look', blocks: [{kind: 'pick', options: ['comic', 'paper'], picked: 'comic'}]}]}));
  const m = videoMaterial({root: d, vdir: d, chatFile: chat});
  assert.match(m, /OWNER: make it calm/);
  assert.match(m, /chose "comic"/);
  assert.match(m, /The story/);
  assert.equal(markdownOnly('Here:\n```markdown\n---\ntitle: A\n---\n```'), '---\ntitle: A\n---');
});

test('director: a video from a template reads it first', () => {
  const p = directorPrompt({slug: 's', videosDir: 'videos', outDir: 'out', platform: '/p', vp: 'vp', text: 'hi', first: true, now: 'now', files: [], template: 'videos/s/template.md'});
  assert.match(p, /follows the template in videos\/s\/template\.md/);
});

test('archive plan: renders move, music and voice stay (copied), without git', () => {
  const r = mkdtempSync(join(tmpdir(), 'arc-'));
  const v = join(r, 'videos', 's');
  for (const [f, n] of [['scenes/a/1.png', 100], ['voice/voice.mp3', 50], ['music/m.mp3', 30], ['story.md', 5]] as const) { mkdirSync(join(v, f, '..'), {recursive: true}); writeFileSync(join(v, f), 'x'.repeat(n)); }
  mkdirSync(join(r, 'out', 's'), {recursive: true}); writeFileSync(join(r, 'out', 's', 'final.mp4'), 'x'.repeat(200));
  const p = planArchive(r, {videos: 'videos', out: 'out'}, 's');
  assert.equal(p.moveBytes, 300);
  assert.equal(p.copyBytes, 80);
  assert.ok(!p.files.some((f) => f.path.endsWith('story.md')));
});
