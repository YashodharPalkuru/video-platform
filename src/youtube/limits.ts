/**
 * YouTube Data API limits and quota costs used by `vp publish`. Checked 2026-12-11; re-check the sources when they age.
 * Sources: https://developers.google.com/youtube/v3/determine_quota_cost (updated 2026-12-03),
 * https://developers.google.com/youtube/v3/docs/videos/insert (updated 2026-10-15),
 * https://developers.google.com/youtube/v3/revision_history (2025-12-04 upload cost, 2026-06-01 buckets, 2026-11-02 private lock lifted).
 */

/** Quota per call. Uploads have their own bucket (100 calls a day); everything else shares 10,000 units a day. Reset: midnight Pacific. */
export const QUOTA = {
  'videos.insert': {units: 1, bucket: 'uploads (100 calls/day)'},
  'thumbnails.set': {units: 50, bucket: 'default (10,000/day)'},
  'captions.insert': {units: 400, bucket: 'default (10,000/day)'},
  'playlistItems.insert': {units: 50, bucket: 'default (10,000/day)'},
  'playlists.insert': {units: 50, bucket: 'default (10,000/day)'},
  'videos.list': {units: 1, bucket: 'default (10,000/day)'},
  'channels.list': {units: 1, bucket: 'default (10,000/day)'},
  'videos.update': {units: 50, bucket: 'default (10,000/day)'},
  'videos.delete': {units: 50, bucket: 'default (10,000/day)'},
  'captions.list': {units: 50, bucket: 'default (10,000/day)'},
  'captions.update': {units: 450, bucket: 'default (10,000/day)'},
  'captions.delete': {units: 50, bucket: 'default (10,000/day)'},
  'playlists.list': {units: 1, bucket: 'default (10,000/day)'},
  'playlists.update': {units: 50, bucket: 'default (10,000/day)'},
  'playlists.delete': {units: 50, bucket: 'default (10,000/day)'},
  'playlistItems.list': {units: 1, bucket: 'default (10,000/day)'},
  'playlistItems.update': {units: 50, bucket: 'default (10,000/day)'},
  'playlistItems.delete': {units: 50, bucket: 'default (10,000/day)'},
  'channels.update': {units: 50, bucket: 'default (10,000/day)'},
  'channelBanners.insert': {units: 50, bucket: 'default (10,000/day)'},
  'watermarks.set': {units: 50, bucket: 'default (10,000/day)'},
  'watermarks.unset': {units: 50, bucket: 'default (10,000/day)'},
  'commentThreads.list': {units: 1, bucket: 'default (10,000/day)'},
  'comments.insert': {units: 50, bucket: 'default (10,000/day)'},
  'comments.update': {units: 50, bucket: 'default (10,000/day)'},
  'comments.setModerationStatus': {units: 50, bucket: 'default (10,000/day)'},
  'comments.delete': {units: 50, bucket: 'default (10,000/day)'},
} as const;
/** Units a day in the shared bucket (uploads have their own 100 calls). */
export const DAILY_UNITS = 10_000;
export const DAILY_UPLOADS = 100;
export type ApiMethod = keyof typeof QUOTA;

export const LIMITS = {titleChars: 100, descriptionBytes: 5000, tagChars: 500, tagMaxChars: 100, thumbnailBytes: 50 * 1024 * 1024};

/** Tags as the API counts them: separators count, a tag with a space is quoted (+2). */
export const tagCost = (tags: string[]) => tags.reduce((n, t) => n + t.length + (t.includes(' ') ? 2 : 0), 0) + Math.max(0, tags.length - 1);

/** Category names (as in YouTube Studio) to the ids the API needs (videoCategories.list, region US). */
export const CATEGORY_IDS: Record<string, string> = {
  'film & animation': '1', 'autos & vehicles': '2', music: '10', 'pets & animals': '15', sports: '17', 'travel & events': '19',
  gaming: '20', 'people & blogs': '22', comedy: '23', entertainment: '24', 'news & politics': '25', 'howto & style': '26',
  education: '27', 'science & technology': '28', 'nonprofits & activism': '29',
};
export const categoryId = (c: string) => (/^\d+$/.test(c) ? c : CATEGORY_IDS[c.trim().toLowerCase()]);

/** Chapter lines in a description: first at 0:00, at least 3, ascending, each at least 10 s (support.google.com/youtube/answer/9884579). None = no problem (Shorts have none). */
export const chapterProblems = (description: string) => {
  const ts = description.split('\n').map((l) => /^(\d{1,2}(?::\d{2}){1,2})\s+\S/.exec(l.trim())?.[1]).filter((x): x is string => !!x)
    .map((s) => s.split(':').reduce((v, p) => v * 60 + Number(p), 0));
  if (!ts.length) return [];
  const p: string[] = [];
  if (ts[0] !== 0) p.push('first chapter must be 0:00');
  if (ts.length < 3) p.push(`need at least 3 chapters, have ${ts.length}`);
  ts.slice(1).forEach((b, i) => { if (b <= ts[i]) p.push(`chapters not ascending at ${b}s`); else if (b - ts[i] < 10) p.push(`chapter at ${ts[i]}s shorter than 10 s`); });
  return p;
};

/** Problems with title, description and tags that the API would reject or YouTube would ignore. */
export const metadataProblems = (m: {title: string; description: string; tags: string[]}) => {
  const p: string[] = [];
  if (!m.title.trim()) p.push('title is empty');
  if ([...m.title].length > LIMITS.titleChars) p.push(`title ${[...m.title].length} chars > ${LIMITS.titleChars}`);
  if (/[<>]/.test(m.title + m.description)) p.push('title or description contains < or >');
  const bytes = new TextEncoder().encode(m.description).length;
  if (bytes > LIMITS.descriptionBytes) p.push(`description ${bytes} bytes > ${LIMITS.descriptionBytes}`);
  if (/PENDING|\[VERIFY|TODO/.test(m.title + m.description)) p.push('unresolved PENDING / [VERIFY] / TODO in title or description');
  const cost = tagCost(m.tags);
  if (cost > LIMITS.tagChars) p.push(`tags ${cost} chars > ${LIMITS.tagChars} (API count)`);
  for (const t of m.tags) if (t.length > LIMITS.tagMaxChars) p.push(`tag over ${LIMITS.tagMaxChars} chars: ${t.slice(0, 30)}...`);
  return [...p, ...chapterProblems(m.description)];
};
