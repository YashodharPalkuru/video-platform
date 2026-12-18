// Translate on request for YouTube comments: which text gets a button, one Claude look per comment (cached), and the
// studio routes for comments, the reply's English and writing a reply in English.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {Channel} from '../src/schema/channel';
import {ownerReads} from '../src/youtube/lang';
import {parseJson, translateComment} from '../src/youtube/translate';
import {youtubeRoutes} from '../cli/studio-youtube';

test('ownerReads: Telugu and Hindi script and emoji need no button; Latin text keeps it', () => {
  assert.equal(ownerReads('GPU లు ఎందుకు CPU కంటే వేగంగా ఉంటాయి?'), true);
  assert.equal(ownerReads('बहुत बढ़िया! लेकिन 3D animation कैसे बनाते हो?'), true);
  assert.equal(ownerReads('🔥🔥 10/10 https://example.com/abc'), true);
  assert.equal(ownerReads('¡Muy buena explicación! ¿Harás uno sobre transformers?'), false);
  assert.equal(ownerReads('anna super explanation, kani music ekkuva aindi'), false, 'Telugu in English letters: only Claude can tell');
  assert.equal(ownerReads('Великолепно'), false);
});

test('translateComment: one Claude call per comment, cached by id and text; bad answers are an error', async () => {
  const cacheFile = join(mkdtempSync(join(tmpdir(), 'vp-tr-')), 'out/studio/comment-translations.json');
  const prompts: string[] = [];
  const claude = async (p: string) => { prompts.push(p); return '```json\n{"lang": "ES", "name": "Spanish", "english": "Great explanation!"}\n```'; };
  const a = await translateComment({id: 'c1', text: '¡Gran explicación!', cacheFile, claude});
  assert.deepEqual(a, {lang: 'es', name: 'Spanish', english: 'Great explanation!'});
  await translateComment({id: 'c1', text: '¡Gran explicación!', cacheFile, claude});
  assert.equal(prompts.length, 1, 'second click is free');
  await translateComment({id: 'c1', text: '¡Gran explicación! (edited)', cacheFile, claude});
  assert.equal(prompts.length, 2, 'an edited comment is asked again');
  await assert.rejects(translateComment({id: 'c2', text: 'x y', cacheFile, claude: async () => 'sorry'}), /did not return/);
  assert.equal(parseJson('noise {"a":1} tail').a, 1);
});

class Http extends Error { constructor(public code: number, m: string) { super(m); } }

test('studio routes: translate a comment, the reply in English, and an English reply into their language', async () => {
  process.env.VP_CONFIG_DIR = mkdtempSync(join(tmpdir(), 'vp-rt-'));
  mkdirSync(join(process.env.VP_CONFIG_DIR, 'tokens'), {recursive: true});
  writeFileSync(join(process.env.VP_CONFIG_DIR, 'client_secret.json'), JSON.stringify({installed: {client_id: 'x.apps.googleusercontent.com'}}));
  writeFileSync(join(process.env.VP_CONFIG_DIR, 'tokens', 't.json'), JSON.stringify({accessToken: 'a', expiresAt: 0, scopes: []}));
  const dir = mkdtempSync(join(tmpdir(), 'vp-studio-tr-'));
  const ch = Channel.parse({version: 1, name: 'T', languages: ['en'], paths: {videos: 'videos', out: 'out', ledger: 'l', lessons: 'l', performance: 'perf'}});
  const prompts: string[] = [];
  const sent: {code: number; body: any}[] = [];
  const routes = youtubeRoutes({HttpError: Http as any, send: (_r, code, body) => { sent.push({code, body}); }, readBody: async (req) => { let s = ''; for await (const c of req) s += c; return s ? JSON.parse(s) : {}; },
    claude: async (_root, p) => { prompts.push(p); return p.startsWith('Translate this YouTube comment') ? '{"lang":"de","name":"German","english":"Thanks!"}' : '"Gracias por verlo"'; },
    startJob: () => ({})});
  const run = async (parts: string[], body: unknown) => {
    const req = Readable.from([Buffer.from(JSON.stringify(body))]) as any; req.method = 'POST'; req.headers = {};
    try { assert.ok(await routes.channel(req, {} as any, new URL('http://x/'), parts, dir, ch)); return sent.at(-1)!; }
    catch (e) { return {code: (e as Http).code, body: {error: (e as Error).message}}; }
  };
  const c = ['api', 'channels', 'c', 'youtube', 'comments'];
  const t = await run([...c, 'translate'], {id: 'Ugx123abc', text: 'Danke!'});
  assert.deepEqual(t.body, {lang: 'de', name: 'German', english: 'Thanks!'});
  assert.equal((await run([...c, 'translate'], {id: 'Ugx123abc'})).code, 400);
  const m = await run([...c, 'meaning'], {text: 'Gracias por verlo'});
  assert.equal(m.body.text, 'Gracias por verlo');
  assert.match(prompts.at(-1)!, /into plain English/);
  const w = await run([...c, 'to-language'], {text: 'Thanks for watching', comment: '¡Me encantó!'});
  assert.equal(w.code, 200);
  assert.match(prompts.at(-1)!, /¡Me encantó!/);
  assert.equal(prompts.length, 3, 'nothing translated without a click');
});
