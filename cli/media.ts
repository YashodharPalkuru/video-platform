/**
 * vp media: real photos, footage and GIFs, each with a licence record next to the file.
 *   vp media search "<query>" [--provider nasa,met] [--kind photo|video] [--limit 8] [--json]
 *   vp media get <n|provider:id> [--as name] [--people] [--logos]     download a hit from the last search
 *   vp media add <file> --licence L [--as name] [--source url] [--provider p] [--author A] [--title T]
 *                [--service S --plan P] [--ai tool [--realistic]] [--people] [--logos] [--cutout] [--from parent.jpg]
 *   vp media clear <file> --by NAME [--note "..."]                     a person cleared a pause (people, logos, BY-SA...)
 *   vp media check <video> [--json]        gate: exit 1 when a file is missing, unrecorded or blocked; 3 when one needs a person
 *   vp media credits <video> [--all] [--json]   credit lines for the description and the Sources card
 *   vp media list [--json]
 *   vp media inbox --licence paid --service S [--plan P]   record every unrecorded file dropped in <media.dir>/inbox/
 *   vp media ai-brief "<subject>" [--style engraving|sticker|flat|blueprint]   prompt for a non-realistic AI prop
 *   vp media cutout <file> [--as name]       subject cut out (macOS Vision) to a transparent PNG; licence carried from the parent
 *   vp media capture <url> --as name [--width 1600 --height 1000]   real screenshot of a page (headless Chrome), licence "screenshot"
 *   vp media shots <video> [--json]          gate for the Media step: the shot list covers the video and every pick is cleared
 *   vp media sheet <video>                   contact sheet of the picks -> videos/<slug>/media/sheet.png
 *   vp media wants <video> [--json]          pictures the video's style scenes need (src/styles/scene-media.ts): what to
 *                                            find for each, and which shots still lack them; exit 1 when a required one is missing
 * Files live in <remotion.publicDir>/<media.dir>/ (default public/media); storyboards refer to them as "media/<file>".
 */
import {createHash} from 'node:crypto';
import {copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync} from 'node:fs';
import {basename, dirname, extname, join, relative, resolve} from 'node:path';
import {loadChannel, storyboardPath} from './channel';
import {loadStoryboard} from './remotion';
import {MediaRecord, checkMedia, creditLine, kindOfFile, mediaRefs, MEDIA_EXT} from '../src/media/record';
import {LICENCES, Licence, classify} from '../src/media/licence';
import {PROVIDERS, PROVIDER_IDS, search, type Hit, type ProviderId} from '../src/media/providers';
import {AI_STYLES, aiPrompt, checkAiPrompt, type AiStyle} from '../src/media/ai';
import {renameSync} from 'node:fs';
import {capture, cutout, sheet} from './media-tools';
import {checkShots, ShotList} from '../src/media/shots';
import {mediaGiven, mediaMet, sceneMedia} from '../src/styles/scene-media';

const [cmd, ...args] = process.argv.slice(2);
const VALUED = new Set(['--style', '--provider', '--kind', '--limit', '--as', '--licence', '--source', '--author', '--title', '--service', '--plan', '--ai', '--by', '--note', '--from']);
const opt = (k: string) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : undefined; };
const flag = (k: string) => args.includes(`--${k}`);
const positional = args.filter((a, i) => !a.startsWith('--') && !VALUED.has(args[i - 1]));
const fail = (msg: string, code = 2): never => { console.error(msg); process.exit(code); };
const json = flag('json');

const ch = loadChannel();
const publicDir = resolve(ch.remotion.publicDir);
const cfg = (ch as unknown as {media: {dir: string; providers: ProviderId[]; limit: number}}).media;
const dir = join(publicDir, cfg.dir);
const lastSearch = join(dir, '.last-search.json');
/** Every hit of recent searches by provider:id, so `vp media get provider:id` works after a later search too. */
const seenHits = join(dir, '.search-hits.json');
const readSeen = (): Record<string, Hit> => { try { return JSON.parse(readFileSync(seenHits, 'utf8')); } catch { return {}; } };
const recordPath = (file: string) => join(dir, basename(file, extname(file)) + '.json');
const slug = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-').slice(0, 60) || 'media';
const sha = (f: string) => createHash('sha256').update(readFileSync(f)).digest('hex');
const now = () => new Date().toISOString();
const relativeTo = (p: string) => relative(process.cwd(), p).split('\\').join('/');

function readRecord(file: string): {record?: MediaRecord; error?: string} {
  const p = recordPath(file); if (!existsSync(p)) return {};
  const r = MediaRecord.safeParse(JSON.parse(readFileSync(p, 'utf8')));
  return r.success ? {record: r.data} : {error: `${basename(p)}: ${r.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}`};
}
function writeRecord(rec: MediaRecord) {
  mkdirSync(dir, {recursive: true});
  writeFileSync(recordPath(rec.file), JSON.stringify(MediaRecord.parse(rec), null, 2) + '\n');
}
const showVerdict = (rec: MediaRecord) => { const v = classify(rec); return `${v.status.toUpperCase()}${v.reasons.length ? ': ' + v.reasons.join('; ') : ''}`; };

/** Scene ids of a video: the storyboard's when it exists, else beats.md (one scene per line, id first), else script.md. */
function sceneIdsOf(videoDir: string): string[] {
  const sb = join(videoDir, 'storyboard.json');
  if (existsSync(sb)) { try { return (JSON.parse(readFileSync(sb, 'utf8')).scenes ?? []).map((s: {id: string}) => s.id); } catch { /* fall through */ } }
  for (const f of ['beats.md', 'script.md']) {
    const p = join(videoDir, f); if (!existsSync(p)) continue;
    const ids = [...new Set([...readFileSync(p, 'utf8').matchAll(/\b([a-z]+-\d{2})\b/g)].map((m) => m[1]))];
    if (ids.length) return ids;
  }
  return [];
}

async function main() {
  switch (cmd) {
    case 'search': {
      const q = positional.join(' ') || fail('usage: vp media search "<query>" [--provider nasa,met] [--kind photo|video]');
      const providers = (opt('provider')?.split(',') ?? cfg.providers) as ProviderId[];
      for (const p of providers) if (!PROVIDER_IDS.includes(p)) fail(`unknown provider ${p} (${PROVIDER_IDS.join(', ')})`);
      const kind = (opt('kind') ?? 'photo') as 'photo' | 'video';
      const r = await search(q, providers, {kind, limit: Number(opt('limit') ?? cfg.limit)});
      mkdirSync(dir, {recursive: true}); writeFileSync(lastSearch, JSON.stringify({q, kind, at: now(), hits: r.hits}, null, 2));
      const seen = {...readSeen(), ...Object.fromEntries(r.hits.map((h) => [`${h.provider}:${h.id}`, h]))};
      writeFileSync(seenHits, JSON.stringify(Object.fromEntries(Object.entries(seen).slice(-600))));
      if (json) { console.log(JSON.stringify(r, null, 2)); break; }
      r.hits.forEach((h, i) => { const v = classify({licence: h.licence}); console.log(`${String(i + 1).padStart(2)}  ${h.provider}:${h.id}  ${v.status === 'ok' ? '' : `[${v.status}] `}${h.title.slice(0, 70)}${h.author ? ` · ${h.author.slice(0, 30)}` : ''}  (${h.licence}${h.width ? `, ${h.width}x${h.height}` : ''})\n    ${h.page}`); });
      for (const s of r.skipped) console.log(`skipped ${s.provider}: ${s.reason}`);
      if (!r.hits.length) console.log('no hits');
      else console.log(`\nvp media get <n> --as <name> downloads one with its licence record.`);
      break;
    }

    case 'get': {
      const ref = positional[0] ?? fail('usage: vp media get <n|provider:id> [--as name]');
      const byRow = /^\d+$/.test(ref);
      if (!existsSync(lastSearch) && (byRow || !existsSync(seenHits))) fail('no search yet: vp media search "<query>"');
      const hits: Hit[] = existsSync(lastSearch) ? JSON.parse(readFileSync(lastSearch, 'utf8')).hits : [];
      // A row number is from the last search; provider:id is any hit of a recent search.
      const hit = byRow ? hits[Number(ref) - 1] : hits.find((h) => `${h.provider}:${h.id}` === ref) ?? readSeen()[ref];
      if (!hit) return fail(byRow ? `no row ${ref} in the last search (${hits.length} hits)` : `no hit ${ref} in recent searches: search for it again, then vp media get ${ref}`);
      const v = classify({licence: hit.licence});
      if (v.status === 'block') fail(`refusing ${hit.provider}:${hit.id}: ${v.reasons.join('; ')}`, 1);
      const ext = (extname(new URL(hit.download).pathname) || (hit.kind === 'video' ? '.mp4' : '.jpg')).toLowerCase();
      const file = `${slug(opt('as') ?? hit.title)}${ext}`;
      const res = await fetch(hit.download);
      if (!res.ok) fail(`download failed: HTTP ${res.status} ${hit.download}`, 1);
      mkdirSync(dir, {recursive: true}); const target = join(dir, file);
      writeFileSync(target, Buffer.from(await res.arrayBuffer()));
      const rec: MediaRecord = {file, kind: ext === '.gif' ? 'gif' : hit.kind, title: hit.title, source: {provider: hit.provider, id: hit.id, url: hit.page}, author: hit.author,
        licence: hit.licence, licenceUrl: hit.licenceUrl, people: flag('people') || undefined, logos: flag('logos') || undefined, fetchedAt: now(), sha256: sha(target)};
      writeRecord(rec);
      console.log(`saved ${cfg.dir}/${file}  ${showVerdict(rec)}\nuse it as src="${cfg.dir}/${file}" (Photo, Broll, Gif, Cutout)`);
      break;
    }

    case 'cutout': {
      const src = positional[0] ?? fail('usage: vp media cutout <file> [--as name]');
      const from = existsSync(src) ? src : join(dir, basename(src));
      if (!existsSync(from)) fail(`no file ${src}`);
      const parent = readRecord(from).record ?? fail(`${basename(from)} has no licence record: get it with vp media get, or vp media add first`);
      const file = `${slug(opt('as') ?? `${basename(from, extname(from))}-cut`)}.png`;
      const target = join(dir, file);
      console.log(cutout(from, target));
      const rec: MediaRecord = {...parent, file, kind: 'cutout', derivedFrom: parent.file, fetchedAt: now(), sha256: sha(target)};
      writeRecord(rec);
      console.log(`saved ${cfg.dir}/${file}  ${showVerdict(rec)}\nuse it as a Cutout (sticker border) or on any ground`);
      break;
    }

    case 'capture': {
      const url = positional[0] ?? fail('usage: vp media capture <url> --as name [--width 1600 --height 1000]');
      const name = opt('as') ?? fail('--as <name> is required');
      const file = `${slug(name)}.png`;
      const target = join(dir, file);
      mkdirSync(dir, {recursive: true});
      capture(url, target, {width: Number(opt('width') ?? 1600), height: Number(opt('height') ?? 1000)});
      const host = new URL(url).hostname.replace(/^www\./, '');
      const rec: MediaRecord = {file, kind: 'photo', title: `${host} (screenshot)`, source: {provider: 'capture', url}, author: host, licence: 'screenshot',
        credit: `Screenshot: ${host}`, people: flag('people') || undefined, logos: flag('logos') || undefined, fetchedAt: now(), sha256: sha(target)};
      writeRecord(rec);
      console.log(`saved ${cfg.dir}/${file}  ${showVerdict(rec)}\nshow it inside the kit's Browser frame (shot: "${cfg.dir}/${file}")`);
      break;
    }

    case 'shots':
    case 'sheet': {
      const v = positional[0] ?? fail(`usage: vp media ${cmd} <video>`);
      const sbFile = storyboardPath(v);
      const videoDir = dirname(sbFile);
      const shotsFile = join(videoDir, 'media', 'shots.json');
      if (!existsSync(shotsFile)) fail(`no shot list: ${relativeTo(shotsFile)} (the Media step writes it)`, 1);
      const list = ShotList.parse(JSON.parse(readFileSync(shotsFile, 'utf8')));
      const scenes = sceneIdsOf(videoDir);
      const look = (f: string) => { const p = join(publicDir, f); const r = existsSync(p) ? readRecord(p) : {}; return {exists: existsSync(p), record: r.record, error: r.error}; };
      if (cmd === 'sheet') {
        const tiles = list.shots.flatMap((s) => (s.pick ? [s.pick] : s.candidates.slice(0, 1)).filter((f) => look(f).exists).map((f) => ({file: join(publicDir, f), label: `${s.scene} · ${basename(f)}`})));
        const out = join(videoDir, 'media', 'sheet.png');
        sheet(tiles, out);
        console.log(`${tiles.length} picks -> ${relativeTo(out)}`);
        break;
      }
      const r = checkShots(list, scenes, (f) => { const l = look(f); return {exists: l.exists, status: l.record ? classify(l.record).status : l.error ? 'invalid' : 'unrecorded'}; });
      if (json) { console.log(JSON.stringify(r, null, 2)); process.exit(r.ok ? 0 : 1); }
      console.log(`shots: ${r.stats.shots} for ${r.stats.scenesCovered} of ${r.stats.scenes} scenes (${Math.round(r.stats.coverage * 100)}%), ${r.stats.files} files, sections ${r.stats.sectionsCovered}/${r.stats.sections}  ${r.ok ? 'PASS' : 'FAIL'}`);
      for (const f of r.fails) console.log(`  - ${f}`);
      process.exit(r.ok ? 0 : 1);
    }

    case 'wants': {
      const v = positional[0] ?? fail('usage: vp media wants <video>');
      const videoDir = dirname(storyboardPath(v));
      const readJson = (f: string) => { try { return JSON.parse(readFileSync(join(videoDir, f), 'utf8')); } catch { return undefined; } };
      const lib = readJson('style.json')?.library as {style: string; scenes?: string[]} | undefined;
      const shots = ((readJson('shots.json')?.shots ?? []) as {id: string; library?: {scene: string; props?: {images?: string[]; hero?: string}}}[]).filter((s) => s.library);
      type Props = {images?: string[]; hero?: string};
      const uses: {scene: string; shot: string | null; props?: Props}[] = [
        ...(lib?.scenes ?? []).map((sc) => `${lib!.style}/${sc}`).filter((sc) => !shots.some((s) => s.library!.scene === sc)).map((scene) => ({scene, shot: null})),
        ...shots.map((s) => ({scene: s.library!.scene, shot: s.id, props: s.library!.props})),
      ];
      const rows = uses.flatMap((u) => { const m = sceneMedia(u.scene); return m ? [{scene: u.scene, shot: u.shot, ...m, given: mediaGiven(m, u.props), met: u.shot !== null && mediaMet(m, u.props)}] : []; });
      const missing = rows.filter((r) => r.shot && r.need === 'required' && !r.met);
      if (json) { console.log(JSON.stringify(rows, null, 2)); process.exit(missing.length ? 1 : 0); }
      if (!rows.length) { console.log(lib ? `${lib.style}: no scene in this video needs pictures` : 'no style.json with a library: nothing to fetch'); break; }
      for (const r of rows) console.log(`${r.met ? 'ok  ' : r.need === 'required' ? 'NEED' : 'want'} ${r.scene}${r.shot ? ` (shot ${r.shot})` : ' (not in a shot yet)'}: ${r.prop}, ${r.what}${r.min ? `, at least ${r.min}` : ''}${r.shot ? `; given ${r.given}` : ''}`);
      process.exit(missing.length ? 1 : 0);
    }

    case 'add': {
      const src = positional[0] ?? fail('usage: vp media add <file> --licence <L> [--source url] ...');
      if (!existsSync(src)) fail(`no file ${src}`);
      if (!MEDIA_EXT.test(src)) fail(`${src}: not an image, GIF or video file`);
      const licence = Licence.safeParse(opt('licence'));
      if (!licence.success) fail(`--licence must be one of ${LICENCES.join(', ')}`);
      const ext = extname(src).toLowerCase(); const file = `${slug(opt('as') ?? basename(src, ext))}${ext}`;
      const target = join(dir, file); mkdirSync(dir, {recursive: true});
      if (resolve(src) !== target) copyFileSync(src, target);
      const parent = opt('from') ? readRecord(opt('from')!).record : undefined;
      if (opt('from') && !parent) fail(`--from ${opt('from')}: no record`);
      const rec: MediaRecord = {
        file, kind: flag('cutout') ? 'cutout' : kindOfFile(file), title: opt('title') ?? parent?.title ?? basename(src, ext),
        source: parent?.source ?? {provider: opt('provider') ?? (opt('ai') ? 'ai' : opt('service') ? opt('service')!.toLowerCase() : 'own'), url: opt('source')},
        author: opt('author') ?? parent?.author, licence: parent?.licence ?? licence.data!, licenceUrl: parent?.licenceUrl,
        people: flag('people') || parent?.people || undefined, logos: flag('logos') || parent?.logos || undefined,
        ai: opt('ai') ? {tool: opt('ai')!, realistic: flag('realistic')} : parent?.ai,
        paid: opt('service') ? {service: opt('service')!, plan: opt('plan'), licensedAt: now().slice(0, 10)} : parent?.paid,
        derivedFrom: parent ? parent.file : undefined, fetchedAt: now(), sha256: sha(target),
      };
      writeRecord(rec);
      console.log(`recorded ${cfg.dir}/${file}  ${showVerdict(rec)}`);
      break;
    }

    case 'clear': {
      const file = positional[0] ?? fail('usage: vp media clear <file> --by NAME [--note "..."]');
      const by = opt('by') ?? fail('--by is required: the person who checked it');
      const {record, error} = readRecord(basename(file)); if (!record) fail(error ?? `no record for ${file}`);
      const v = classify(record!); if (v.status === 'block') fail(`cannot clear a blocked file: ${v.reasons.join('; ')}`, 1);
      writeRecord({...record!, cleared: {by, at: now(), note: opt('note')}});
      console.log(`cleared ${record!.file} by ${by}`);
      break;
    }

    case 'check':
    case 'credits': {
      const video = positional[0] ?? fail(`usage: vp media ${cmd} <video>`);
      const sb = loadStoryboard(storyboardPath(video));
      const refs = mediaRefs(sb);
      const r = checkMedia(refs, (p) => {
        const abs = join(publicDir, p); if (!existsSync(abs)) return {exists: false};
        return {exists: true, ...readRecord(basename(p))};
      });
      if (cmd === 'credits') {
        const lines = flag('all') ? [...new Set(refs.map((x) => readRecord(basename(x.path)).record).filter((x): x is MediaRecord => !!x).map((x) => creditLine(x, true)))] : r.credits;
        if (json) console.log(JSON.stringify({credits: lines, aiDisclosure: r.aiDisclosure}, null, 2));
        else { console.log(lines.length ? lines.map((l) => `• ${l}`).join('\n') : '(no credits needed)'); if (r.aiDisclosure) console.log('\nAI: realistic synthetic media used. Tick YouTube\'s "altered or synthetic content" box.'); }
        break;
      }
      if (json) console.log(JSON.stringify(r, null, 2));
      else {
        if (!refs.length) console.log('no media in this storyboard');
        for (const i of r.items) console.log(`${i.status.toUpperCase().padEnd(9)} ${i.path}  (${i.scene})${i.reasons.length ? '\n          ' + i.reasons.join('\n          ') : ''}`);
        if (r.aiDisclosure) console.log('AI disclosure needed on upload (realistic synthetic media).');
        console.log(!r.ok ? 'FAILED' : r.needsPerson ? 'NEEDS A PERSON: check the paused files, then vp media clear <file> --by <name>' : 'OK');
      }
      process.exit(!r.ok ? 1 : r.needsPerson ? 3 : 0);
    }

    case 'list': {
      const files = existsSync(dir) ? readdirSync(dir).filter((f) => MEDIA_EXT.test(f)).sort() : [];
      const rows = files.map((f) => { const {record, error} = readRecord(f); return {file: f, record, error, verdict: record ? classify(record) : undefined}; });
      if (json) { console.log(JSON.stringify(rows, null, 2)); break; }
      for (const r of rows) console.log(`${(r.verdict?.status ?? (r.error ? 'invalid' : 'no-record')).padEnd(9)} ${r.file}${r.record ? `  ${r.record.licence} · ${r.record.source.provider}` : ''}`);
      if (!rows.length) console.log(`no media in ${cfg.dir}/ yet (vp media search "<query>")`);
      break;
    }

    case 'inbox': {
      // Paid stock (Storyblocks, Adobe Stock...) is downloaded by a person in the browser: no API, and Envato forbids
      // automation. Drop the files in <media.dir>/inbox/, then record them all under the plan they were licensed with.
      const inbox = join(dir, 'inbox');
      const files = existsSync(inbox) ? readdirSync(inbox).filter((f) => MEDIA_EXT.test(f)) : [];
      if (!files.length) { console.log(`inbox empty: drop licensed files in ${relativeTo(inbox)}`); break; }
      const licence = Licence.safeParse(opt('licence') ?? (opt('service') ? 'paid' : undefined));
      if (!licence.success) fail(`--licence (or --service for paid stock) is required: ${LICENCES.join(', ')}`);
      if (licence.data === 'paid' && !opt('service')) fail('--service is required for paid stock (e.g. Storyblocks)');
      for (const f of files) {
        const ext = extname(f).toLowerCase(); const file = `${slug(basename(f, ext))}${ext}`;
        if (existsSync(join(dir, file))) { console.log(`skip ${f}: ${cfg.dir}/${file} exists`); continue; }
        renameSync(join(inbox, f), join(dir, file));
        const rec: MediaRecord = {file, kind: kindOfFile(file), title: basename(f, ext), source: {provider: (opt('service') ?? 'own').toLowerCase(), url: opt('source')}, licence: licence.data!,
          paid: opt('service') ? {service: opt('service')!, plan: opt('plan'), licensedAt: now().slice(0, 10)} : undefined, fetchedAt: now(), sha256: sha(join(dir, file))};
        writeRecord(rec); console.log(`recorded ${cfg.dir}/${file}  ${showVerdict(rec)}`);
      }
      break;
    }

    case 'ai-brief': {
      const subject = positional.join(' ') || fail('usage: vp media ai-brief "<subject>" [--style engraving|sticker|flat|blueprint]');
      const style = (opt('style') ?? 'engraving') as AiStyle;
      if (!(style in AI_STYLES)) fail(`--style must be one of ${Object.keys(AI_STYLES).join(', ')}`);
      const p = aiPrompt(subject, style); const issues = checkAiPrompt(subject);
      if (issues.length) fail(`not a prop: ${issues.join('; ')}`, 1);
      console.log(p + `\n\nAfter generating: vp media add <file> --licence AI --ai <tool> --as <name>  (cut it out first for a Cutout; record the cutout with --from)`);
      break;
    }

    case 'providers': {
      for (const id of PROVIDER_IDS) { const p = PROVIDERS[id] as {title: string; kinds: string[]; key?: string; licenceNote: string}; console.log(`${id.padEnd(8)} ${p.title} (${p.kinds.join(', ')})${p.key ? ` needs ${p.key}` : ''}\n         ${p.licenceNote}`); }
      break;
    }

    default:
      console.log(readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(1, 13).map((l) => l.replace(/^ \* ?/, '')).join('\n'));
      if (cmd && cmd !== '--help' && cmd !== 'help') process.exit(2);
  }
}

main().catch((e) => fail((e as Error).message, 1));
