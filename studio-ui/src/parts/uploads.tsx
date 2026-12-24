/**
 * Files on the next message. They upload as soon as they are picked, dropped or pasted, and wait on the studio computer
 * until the message goes. The list outlives the page: opening another video does not stop an upload.
 */
import {useMemo, useSyncExternalStore} from 'react';
import type {ChatFile, Upload} from '../../../src/studio/api-types';
import {api} from '../api';
import {bytes, clock} from '../format';
import {Icon} from '../icons';

export const MAX_FILES = 10;
export const ACCEPT = 'video/*,audio/*,image/png,image/jpeg,image/webp,image/gif,.mkv,.m4a,.pdf,.txt,.md,.csv,.tsv,.srt,.json,.docx';
type Item = {key: number; name: string; bytes: number; done: number; up?: Upload; error?: string; stop: () => void; picture?: string};
const boxes = new Map<string, Item[]>(), heard = new Set<() => void>(), NONE: Item[] = [];
let next = 0;
const set = (box: string, items: Item[]) => { if (items.length) boxes.set(box, items); else boxes.delete(box); heard.forEach((f) => f()); };
const change = (box: string, key: number, c: Partial<Item>) => set(box, (boxes.get(box) ?? NONE).map((x) => (x.key === key ? {...x, ...c} : x)));
const listen = (f: () => void) => { heard.add(f); return () => { heard.delete(f); }; };
if (typeof window !== 'undefined') addEventListener('beforeunload', (e) => { if ([...boxes.values()].flat().some((x) => !x.up && !x.error)) e.preventDefault(); });

export type Uploads = {items: Item[]; add: (files: Iterable<File>) => void; remove: (key: number) => void; ids: string[]; /** The message went: the list is empty again. */ sent: () => void; waiting: boolean; failed: boolean};
export function useUploads(channel: string, box: string): Uploads {
  const id = `${channel}/${box}`;
  const items = useSyncExternalStore(listen, () => boxes.get(id) ?? NONE);
  return useMemo(() => {
    const drop = (x: Item) => { if (x.picture) URL.revokeObjectURL(x.picture); };
    return {
      items, ids: items.flatMap((x) => (x.up ? [x.up.id] : [])), waiting: items.some((x) => !x.up && !x.error), failed: items.some((x) => x.error),
      add: (files) => {
        for (const f of files) {
          const key = ++next, have = boxes.get(id) ?? NONE, base = {key, name: f.name, bytes: f.size, done: 0, stop: () => {}};
          if (have.length >= MAX_FILES) return;
          const {sent, stop} = api.upload(channel, f, (done) => change(id, key, {done}));
          set(id, [...have, {...base, stop, ...(/^image\/(png|jpeg|webp|gif)$/.test(f.type) ? {picture: URL.createObjectURL(f)} : {})}]);
          sent.then((up) => change(id, key, {up, done: 1}), (e: Error) => change(id, key, {error: e.message}));
        }
      },
      remove: (key) => { const x = items.find((y) => y.key === key); if (!x) return; if (x.up) void api.dropUpload(channel, x.up.id).catch(() => {}); else x.stop(); drop(x); set(id, items.filter((y) => y !== x)); },
      sent: () => { items.forEach(drop); set(id, []); },
    };
  }, [items, id, channel]);
}

const about = (f: {kind: string; seconds?: number; bytes: number}) => [f.seconds ? clock(f.seconds) : '', bytes(f.bytes)].filter(Boolean).join(' · ');

/** In the message box: what goes with the next message, how far each upload is, and a way to take it off. */
export function Attached({u}: {u: Uploads}) {
  return (
    <ul className="attached" aria-label="Files on this message">
      {u.items.map((x) => (
        <li key={x.key} className={x.error ? 'bad' : undefined}>
          {x.picture ? <img src={x.picture} alt="" /> : <span className="kind"><Icon name={x.up?.kind === 'video' ? 'film' : x.up?.kind === 'audio' ? 'sound' : 'doc'} size={16} /></span>}
          <span className="t"><b>{x.name}</b><span role={x.error ? 'alert' : undefined}>{x.error ?? (x.up ? about(x.up) : x.done >= 1 ? 'Checking the file…' : `Uploading ${Math.floor(x.done * 100)}% of ${bytes(x.bytes)}`)}</span></span>
          <button type="button" aria-label={`Take off ${x.name}`} title="Take off" onClick={() => u.remove(x.key)}><Icon name="x" size={14} /></button>
          {!x.up && !x.error ? <span className="bar" style={{width: `${x.done * 100}%`}} /> : null}
        </li>
      ))}
    </ul>
  );
}

/** On a sent message: pictures and players, documents as links. */
export function Files({files, src, zoom}: {files: ChatFile[]; src: (path: string) => string; zoom: (u: string) => void}) {
  return (
    <div className={`msg-files${files.length > 1 ? ' many' : ''}`}>
      {files.map((f) => {
        const u = src(f.path);
        return (
          <figure key={f.path}>
            {f.kind === 'image' ? <button className="pic" aria-label={`Open picture: ${f.name}`} onClick={() => zoom(u)}><img src={u} alt="" loading="lazy" /></button>
              : f.kind === 'video' ? <video src={u} controls preload="metadata" playsInline aria-label={f.name} style={f.width && f.height ? {aspectRatio: `${f.width} / ${f.height}`} : undefined} />
              : f.kind === 'audio' ? <audio src={u} controls preload="metadata" aria-label={f.name} /> : null}
            <figcaption>{f.kind === 'document' ? <a href={u} target="_blank" rel="noreferrer">{f.name}</a> : f.name} <span className="muted">{about(f)}</span></figcaption>
          </figure>
        );
      })}
    </div>
  );
}
