/**
 * Studio panels for YouTube: what was uploaded (videos/<slug>/publish/youtube.json), the latest analytics pulls
 * (videos/<slug>/performance/), and buttons for `vp publish` (dry run first, upload behind a confirm) and
 * `vp analytics`. Uploads are always private or unlisted: the owner makes a video public from the studio (Manage on YouTube, Releases).
 */
import {existsSync, readdirSync} from 'node:fs';
import {join} from 'node:path';
import {defineExtension, type PanelContext, type Section} from '../studio/extension';
import {readRecord, studioUrl, videoUrl} from './record';

const recordFile = ({root, channel}: PanelContext, slug: string) => join(root, channel.paths.videos, slug, 'publish', 'youtube.json');
const perfFiles = ({channel}: PanelContext, root: string, slug: string) => {
  const rel = join(channel.paths.videos, slug, 'performance');
  return existsSync(join(root, rel)) ? readdirSync(join(root, rel)).filter((f) => f.endsWith('.md')).sort().map((f) => join(rel, f)) : [];
};
const day = (iso?: string) => (iso ? iso.slice(0, 16).replace('T', ' ') : '-');

const videoView = (ctx: PanelContext): Section[] => {
  const slug = ctx.slug!;
  const rec = readRecord(recordFile(ctx, slug));
  const langs = Object.keys(rec.uploads);
  const rows = langs.map((lang) => {
    const u = rec.uploads[lang];
    return {lang, state: u.videoId ? (u.publishAt ? `scheduled ${day(u.publishAt)}` : u.privacy) : 'upload unfinished', uploaded: day(u.uploadedAt), thumbnail: u.thumbnail ? 'yes' : 'no', captions: Object.keys(u.captions).join(', ') || '-', link: u.videoId ? videoUrl(u.videoId) : '-'};
  });
  const perf = perfFiles(ctx, ctx.root, slug);
  const sections: Section[] = [];
  sections.push(langs.length
    ? {kind: 'table', title: 'On YouTube', caption: 'Uploads of this video', columns: [{key: 'lang', label: 'Language'}, {key: 'state', label: 'State'}, {key: 'uploaded', label: 'Uploaded (UTC)'}, {key: 'thumbnail', label: 'Thumbnail'}, {key: 'captions', label: 'Captions'}, {key: 'link', label: 'Link'}], rows}
    : {kind: 'alert', variant: 'info', text: 'Not uploaded yet. Start with a dry run: it lists what would be sent, the blockers and the quota, and sends nothing.'});
  const studio = langs.map((l) => rec.uploads[l].videoId).filter(Boolean).map((id) => `[YouTube Studio](${studioUrl(id!)})`);
  if (studio.length) sections.push({kind: 'markdown', text: `Make it public in ${studio.join(', ')} after checking it there. The studio never publishes a video.`});
  sections.push({kind: 'actions', items: [
    {id: 'dry-run', label: 'Publish dry run', vp: ['publish', slug], primary: !langs.length},
    {id: 'upload', label: langs.length ? 'Upload missing steps (private)' : 'Upload as private', vp: ['publish', slug, '--upload'],
      confirm: 'Uploads this video to YouTube as private (or unlisted, per channel.yaml), then thumbnail, captions and playlist. Run the dry run first. Sign in with `vp youtube login --for publish` on this computer.'},
    {id: 'analytics', label: 'Pull analytics', vp: ['analytics', slug], disabled: langs.some((l) => rec.uploads[l].videoId) ? undefined : 'Nothing uploaded yet', primary: !!langs.length},
  ]});
  if (perf.length) sections.push({kind: 'files', title: 'Analytics pulls', items: perf.slice(-8).reverse().map((p) => ({label: p.split('/').at(-1)!, path: p, kind: 'md' as const}))});
  return sections;
};

const channelView = (ctx: PanelContext): Section[] => {
  const {root, channel} = ctx;
  const vdir = join(root, channel.paths.videos);
  const slugs = existsSync(vdir) ? readdirSync(vdir).filter((s) => existsSync(recordFile(ctx, s))) : [];
  const rows = slugs.flatMap((slug) => Object.entries(readRecord(recordFile(ctx, slug)).uploads).map(([lang, u]) => ({
    video: slug, lang, state: u.videoId ? u.privacy : 'unfinished', uploaded: day(u.uploadedAt), pulls: perfFiles(ctx, root, slug).filter((f) => f.endsWith(`-${lang}.md`)).length,
  })));
  const history = join(channel.paths.performance, 'history.csv');
  return [
    {kind: 'stats', items: [{label: 'Videos uploaded', value: slugs.length}, {label: 'Uploads', value: rows.length, hint: 'one per language'}]},
    {kind: 'table', title: 'Uploads', caption: 'Videos on YouTube', columns: [{key: 'video', label: 'Video'}, {key: 'lang', label: 'Language'}, {key: 'state', label: 'State'}, {key: 'uploaded', label: 'Uploaded (UTC)'}, {key: 'pulls', label: 'Analytics pulls', numeric: true}], rows, empty: 'Nothing uploaded yet'},
    {kind: 'actions', items: [
      {id: 'analytics-all', label: 'Pull analytics for every upload', vp: ['analytics', '--all'], primary: true, disabled: rows.length ? undefined : 'Nothing uploaded yet'},
      {id: 'status', label: 'Check YouTube sign-in', vp: ['youtube', 'status']},
    ]},
    ...(existsSync(join(root, history)) ? [{kind: 'files', title: 'History', items: [{label: 'history.csv', path: history, kind: 'text'}]} as Section] : []),
    {kind: 'markdown', text: 'Sign in once on this computer: `vp youtube login --for publish` and `--for analytics` (docs/youtube.md). Tokens stay in `~/.config/video-platform/youtube/`, never in the channel repo.'},
  ];
};

export const youtube = defineExtension({
  id: 'youtube',
  description: 'YouTube: upload as private, analytics pulls, sign-in status',
  panels: [
    {id: 'publish', title: 'YouTube', icon: 'upload', scope: 'video', order: 60, at: 'publish'},
    {id: 'channel', title: 'YouTube', icon: 'upload', scope: 'channel', order: 60},
  ],
  view: (panel, ctx) => ({sections: panel === 'publish' ? videoView(ctx) : channelView(ctx)}),
});
