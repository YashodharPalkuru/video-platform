/**
 * The hosts a video can pick from: the platform's (templates/hosts/<id>/{host.json, host.md, pictures/?}) and the
 * channel's own (<channel>/hosts/<name>/{host.json, pictures/?}), which wins on the same name. And the plans of where a
 * host sits (templates/host-plans/<id>.json), which go with any host. Node only (fs).
 */
import {copyFileSync, existsSync, readdirSync, readFileSync, rmSync} from 'node:fs';
import {join} from 'node:path';
import type {ExplainerFiles} from './files';
import {ChannelHost, HostEntry, hostFrom, HostPlan, KINDS, PICTURES, withPlan, type Host} from './host';
import {hostFolder, readHost, writeHost} from './host-take';

export type LibraryHost = {name: string; title: string; entry: HostEntry; own?: ChannelHost; /** Where a character's pictures are. */ pictures: string; problems: string[]};

const names = (dir: string) => (existsSync(dir) ? readdirSync(dir).sort().filter((d) => existsSync(join(dir, d, 'host.json'))) : []);
const parse = <T>(file: string, schema: {parse: (x: unknown) => T}): T => { try { return schema.parse(JSON.parse(readFileSync(file, 'utf8'))); } catch (e) { throw new Error(`${file}: ${(e as Error).message}`); } };
const missing = (dir: string) => PICTURES.filter((p) => !existsSync(join(dir, `${p}.png`)));

export const loadHosts = (platform: string, channel?: string): LibraryHost[] => {
  const root = join(platform, 'templates', 'hosts'), mine = channel ? join(channel, 'hosts') : '';
  const entries = new Map(names(root).map((id) => {
    const entry = parse(join(root, id, 'host.json'), HostEntry), pictures = join(root, id, 'pictures');
    return [id, {name: id, title: entry.title, entry, pictures, problems: [
      ...(entry.id !== id ? [`id "${entry.id}" is not its folder name "${id}"`] : []),
      ...(existsSync(join(root, id, 'host.md')) ? [] : ['host.md is missing']),
      ...(entry.kind === 'character' && !entry.needs.length ? missing(pictures).map((p) => `pictures/${p}.png is missing`) : []),
    ]} as LibraryHost];
  }));
  const out = new Map(entries);
  for (const name of channel ? names(mine) : []) {
    const own = parse(join(mine, name, 'host.json'), ChannelHost), base = entries.get(own.from);
    if (!base) throw new Error(`${join(mine, name, 'host.json')}: no platform host "${own.from}" (${[...entries.keys()].join(', ')})`);
    const dir = join(mine, name, 'pictures'), pictures = existsSync(dir) ? dir : base.pictures;
    out.set(name, {name, title: own.title, entry: base.entry, own, pictures, problems: base.entry.kind === 'character' ? missing(pictures).map((p) => `pictures/${p}.png is missing`) : []});
  }
  return [...out.values()].sort((a, b) => Number(!!b.own) - Number(!!a.own));
};

export const loadPlans = (platform: string): HostPlan[] => {
  const dir = join(platform, 'templates', 'host-plans');
  return (existsSync(dir) ? readdirSync(dir) : []).filter((x) => x.endsWith('.json')).sort().map((x) => {
    const p = parse(join(dir, x), HostPlan);
    if (`${p.id}.json` !== x) throw new Error(`${join(dir, x)}: id "${p.id}" is not its file name`);
    return p;
  });
};
/** Seats the video's host by a plan. */
export function usePlan(f: ExplainerFiles, p: HostPlan): Host {
  const h = readHost(f);
  if (!h) throw new Error('a plan says where a host sits, and this video is voice only: pick a host first (--use <name>)');
  const next = withPlan(h, p);
  writeHost(f, next);
  return next;
}

/** Puts a library host in a video (a plan the video had stays); voice only takes the host out. Returns what is still needed from the owner. */
export function useHost(f: ExplainerFiles, h: LibraryHost): {host?: Host; needs: string[]} {
  const kind = h.entry.kind;
  if (h.problems.length) throw new Error(`host ${h.name}: ${h.problems.join('; ')}`);
  if (kind === 'voice') { rmSync(f.host, {force: true}); return {needs: []}; }
  if (!KINDS[kind].drawn) throw new Error(`host ${h.name}: the studio cannot make ${KINDS[kind].says} yet`);
  const was = readHost(f), host = hostFrom(h.name, h.entry, h.own);
  if (was?.plan) Object.assign(host, {plan: was.plan, layout: was.layout, intents: was.intents, first: was.first, last: was.last});
  if (kind === 'character') {
    const lost = missing(h.pictures);
    if (lost.length) throw new Error(`host ${h.name} needs pictures/${lost.join('.png, ')}.png (docs/explainer.md, The host)`);
    const dir = hostFolder(f);
    for (const p of PICTURES) copyFileSync(join(h.pictures, `${p}.png`), join(dir, `${p}.png`));
  } else if (was?.take) Object.assign(host, {take: was.take, offset: was.offset, ...(was.matte ? {matte: was.matte, person: was.person, face: was.face, zoom: was.zoom} : {}), ...(was.ease ? {ease: true} : {})});
  writeHost(f, host);
  return {host, needs: kind === 'recording' && !host.take ? h.entry.needs : []};
}
