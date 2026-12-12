/** Reference extension: every file a video has, in the video folder and in the output folder. */
import {existsSync, readdirSync, statSync} from 'node:fs';
import {extname, join} from 'node:path';
import {defineExtension, FileRef} from '../extension';

const KIND: Record<string, FileRef['kind']> = {'.png': 'image', '.jpg': 'image', '.jpeg': 'image', '.webp': 'image', '.mp4': 'video', '.wav': 'audio', '.mp3': 'audio', '.m4a': 'audio', '.md': 'md', '.json': 'json', '.srt': 'text', '.txt': 'text'};
const walk = (root: string, dir: string, depth = 4): string[] =>
  !existsSync(join(root, dir)) || depth < 0 ? [] : readdirSync(join(root, dir), {withFileTypes: true}).filter((e) => !e.name.startsWith('.'))
    .flatMap((e) => (e.isDirectory() ? walk(root, join(dir, e.name), depth - 1) : [join(dir, e.name)]));

export const files = defineExtension({
  id: 'files',
  description: 'All files of a video: its folder and its renders',
  panels: [{id: 'files', title: 'Files', icon: 'folder', scope: 'video', order: 90}],
  view: (_panel, {root, channel, slug}) => {
    const mine = walk(root, join(channel.paths.videos, slug!));
    const out = walk(root, join(channel.paths.out, slug!), 2).filter((f) => !/\/stills\//.test(f));
    const size = (f: string) => { const b = statSync(join(root, f)).size; return b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.ceil(b / 1e3)} KB`; };
    const row = (f: string) => ({file: f, type: extname(f).slice(1), size: size(f), changed: new Date(statSync(join(root, f)).mtimeMs).toISOString().slice(0, 16).replace('T', ' ')});
    return {sections: [
      {kind: 'stats', items: [{label: 'Video folder', value: mine.length, hint: 'files'}, {label: 'Outputs', value: out.length, hint: 'files, stills not counted'}]},
      {kind: 'table', title: 'Video folder', caption: 'Files in the video folder', columns: [{key: 'file', label: 'File'}, {key: 'type', label: 'Type'}, {key: 'size', label: 'Size', numeric: true}, {key: 'changed', label: 'Changed (UTC)'}], rows: mine.map(row)},
      {kind: 'table', title: 'Outputs', caption: 'Render outputs', columns: [{key: 'file', label: 'File'}, {key: 'type', label: 'Type'}, {key: 'size', label: 'Size', numeric: true}, {key: 'changed', label: 'Changed (UTC)'}], rows: out.map(row), empty: 'No outputs yet'},
      {kind: 'files', title: 'Open', items: [...mine, ...out].filter((f) => KIND[extname(f).toLowerCase()]).slice(0, 60).map((f) => ({label: f.split('/').slice(-2).join('/'), path: f, kind: KIND[extname(f).toLowerCase()]}))},
    ]};
  },
});
