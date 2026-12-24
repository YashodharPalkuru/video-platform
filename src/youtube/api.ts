/**
 * The few YouTube calls the platform makes, over plain fetch (no Google SDK). `fetch` and the token source are injected,
 * so tests run against a fake server and nothing here reads files except the bytes it uploads.
 * Reference: https://developers.google.com/youtube/v3/docs, https://developers.google.com/youtube/analytics/reference/reports/query
 */
import {openSync, readSync, closeSync, readFileSync, statSync} from 'node:fs';
import type {Fetch} from './auth';
import type {ApiMethod} from './limits';

const DATA = 'https://www.googleapis.com/youtube/v3';
const UPLOAD = 'https://www.googleapis.com/upload/youtube/v3';
const ANALYTICS = 'https://youtubeanalytics.googleapis.com/v2/reports';
const REPORTING = 'https://youtubereporting.googleapis.com/v1';
/** Resumable chunks must be multiples of 256 KiB. */
export const CHUNK = 32 * 256 * 1024; // 8 MiB

export class YouTubeError extends Error {
  constructor(public status: number, public reason: string, message: string) { super(message); }
}

export type VideoResource = {
  snippet: {title: string; description: string; tags: string[]; categoryId: string; defaultLanguage?: string; defaultAudioLanguage?: string};
  status: {privacyStatus: 'private' | 'unlisted' | 'public'; publishAt?: string; selfDeclaredMadeForKids: boolean; containsSyntheticMedia: boolean; license: 'youtube' | 'creativeCommon'; embeddable: boolean};
  paidProductPlacementDetails?: {hasPaidProductPlacement: boolean};
};

export type UploadProgress = (sent: number, total: number) => void;

export class YouTubeApi {
  /** `retryMs` = first backoff wait for upload chunks (doubles, 4 tries); tests pass 0. `meter` counts each priced call (quota.ts). */
  constructor(private f: Fetch, private token: () => Promise<string>, private retryMs = 1000, private meter: (m: ApiMethod) => void = () => {}) {}
  private spent = (m: ApiMethod) => { try { this.meter(m); } catch { /* counting never breaks a call */ } };

  private async call(url: string, init: RequestInit & {headers?: Record<string, string>} = {}, ok = (s: number) => s >= 200 && s < 300) {
    const r = await this.f(url, {...init, headers: {authorization: `Bearer ${await this.token()}`, ...init.headers}});
    if (!ok(r.status)) {
      const j = (await r.json().catch(() => null)) as any;
      const reason = j?.error?.errors?.[0]?.reason ?? j?.error?.status ?? String(r.status);
      const hint = reason === 'quotaExceeded' || reason === 'uploadLimitExceeded' ? ' (daily quota used up; it resets at midnight Pacific time)' : '';
      throw new YouTubeError(r.status, reason, `YouTube ${r.status} ${reason}: ${j?.error?.message ?? r.statusText}${hint}`);
    }
    return r;
  }
  private json = async (url: string, init?: RequestInit & {headers?: Record<string, string>}) => (await this.call(url, init)).json() as Promise<any>;

  /** The signed-in channel (channels.list mine=true, 1 unit). */
  async myChannel(): Promise<{id: string; title: string; handle?: string; picture?: string}> {
    this.spent('channels.list');
    const j = await this.json(`${DATA}/channels?part=snippet&mine=true`);
    const c = j.items?.[0];
    if (!c) throw new Error('this Google account has no YouTube channel');
    const {title, customUrl: handle, thumbnails} = c.snippet;
    const picture = thumbnails?.default?.url;
    return {id: c.id, title, ...(handle ? {handle} : {}), ...(picture ? {picture} : {})};
  }

  /** The signed-in channel's description, numbers and latest uploads (channels.list + playlistItems.list, 2 units). */
  async channelDetails(recent = 15): Promise<{id: string; title: string; description: string; subscribers?: number; videoCount?: number; recent: {title: string; description: string; publishedAt: string}[]}> {
    const j = await this.json(`${DATA}/channels?part=snippet,statistics,contentDetails&mine=true`);
    const c = j.items?.[0];
    if (!c) throw new Error('this Google account has no YouTube channel');
    const up = c.contentDetails?.relatedPlaylists?.uploads;
    const p = up ? await this.json(`${DATA}/playlistItems?part=snippet&maxResults=${Math.min(50, recent)}&playlistId=${encodeURIComponent(up)}`) : {items: []};
    return {id: c.id, title: c.snippet.title, description: c.snippet.description ?? '', subscribers: Number(c.statistics?.subscriberCount) || undefined, videoCount: Number(c.statistics?.videoCount) || undefined,
      recent: (p.items ?? []).map((i: any) => ({title: i.snippet.title, description: i.snippet.description ?? '', publishedAt: i.snippet.publishedAt ?? ''}))};
  }

  /** Starts a resumable upload session (videos.insert); returns the session URL. Keep it to resume after a crash (valid about a week). */
  async startUpload(video: VideoResource, bytes: number, opts: {notifySubscribers: boolean; contentType?: string}) {
    const parts = ['snippet', 'status', ...(video.paidProductPlacementDetails ? ['paidProductPlacementDetails'] : [])].join(',');
    this.spent('videos.insert');
    const r = await this.call(`${UPLOAD}/videos?uploadType=resumable&part=${parts}&notifySubscribers=${opts.notifySubscribers}`, {
      method: 'POST',
      headers: {'content-type': 'application/json; charset=UTF-8', 'x-upload-content-length': String(bytes), 'x-upload-content-type': opts.contentType ?? 'video/mp4'},
      body: JSON.stringify(video),
    });
    const loc = r.headers.get('location');
    if (!loc) throw new Error('YouTube did not return an upload session URL');
    return loc;
  }

  /** Bytes the server already has for a session (0 when none), or the finished video id. */
  async uploadStatus(session: string, total: number): Promise<{received: number; videoId?: string}> {
    const r = await this.call(session, {method: 'PUT', headers: {'content-range': `bytes */${total}`}}, (s) => s === 308 || s === 200 || s === 201);
    if (r.status !== 308) return {received: total, videoId: ((await r.json()) as any).id};
    const range = r.headers.get('range');
    return {received: range ? Number(range.split('-')[1]) + 1 : 0};
  }

  /** Sends the file in chunks from wherever the session stands. Returns the new video id. */
  async uploadFile(session: string, file: string, onProgress?: UploadProgress): Promise<string> {
    const total = statSync(file).size;
    let {received, videoId} = await this.uploadStatus(session, total);
    if (videoId) return videoId;
    const fd = openSync(file, 'r');
    let tries = 0;
    try {
      while (received < total) {
        const n = Math.min(CHUNK, total - received);
        const buf = Buffer.alloc(n);
        readSync(fd, buf, 0, n, received);
        let r: Response;
        try {
          r = await this.call(session, {method: 'PUT', headers: {'content-length': String(n), 'content-range': `bytes ${received}-${received + n - 1}/${total}`}, body: buf}, (s) => s === 308 || s === 200 || s === 201);
        } catch (e) {
          // 5xx and dropped connections: back off, ask YouTube how much it has, continue from there (Google's resumable-upload advice).
          const retryable = !(e instanceof YouTubeError) || e.status >= 500;
          if (!retryable || ++tries > 4) throw e;
          await new Promise((ok) => setTimeout(ok, this.retryMs * 2 ** (tries - 1)));
          const s = await this.uploadStatus(session, total);
          if (s.videoId) return s.videoId;
          received = s.received;
          continue;
        }
        tries = 0;
        if (r.status !== 308) { onProgress?.(total, total); return ((await r.json()) as any).id; }
        const range = r.headers.get('range');
        received = range ? Number(range.split('-')[1]) + 1 : received + n;
        onProgress?.(received, total);
      }
    } finally { closeSync(fd); }
    const s = await this.uploadStatus(session, total);
    if (!s.videoId) throw new Error('upload finished but YouTube returned no video id');
    return s.videoId;
  }

  /** thumbnails.set (50 units). PNG or JPEG, up to 50 MB. */
  async setThumbnail(videoId: string, file: string) {
    const type = /\.png$/i.test(file) ? 'image/png' : 'image/jpeg';
    this.spent('thumbnails.set');
    await this.call(`${UPLOAD}/thumbnails/set?videoId=${encodeURIComponent(videoId)}&uploadType=media`, {method: 'POST', headers: {'content-type': type}, body: readFileSync(file)});
  }

  /** captions.insert (400 units): one SRT track. */
  async insertCaption(videoId: string, language: string, name: string, srtFile: string) {
    const boundary = `vp${Date.now().toString(36)}`;
    const meta = JSON.stringify({snippet: {videoId, language, name, isDraft: false}});
    const body = Buffer.concat([
      Buffer.from(`--${boundary}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\ncontent-type: application/x-subrip\r\n\r\n`),
      readFileSync(srtFile), Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    this.spent('captions.insert');
    const j = await this.json(`${UPLOAD}/captions?uploadType=multipart&part=snippet`, {method: 'POST', headers: {'content-type': `multipart/related; boundary=${boundary}`}, body});
    return j.id as string;
  }

  /** playlistItems.insert (50 units). */
  async addToPlaylist(playlistId: string, videoId: string, position?: number) {
    this.spent('playlistItems.insert');
    const j = await this.json(`${DATA}/playlistItems?part=snippet`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({snippet: {playlistId, resourceId: {kind: 'youtube#video', videoId}, ...(position !== undefined ? {position} : {})}})});
    return j.id as string;
  }

  /** playlists.insert (50 units): a new playlist on the signed-in channel. Returns its id. */
  async createPlaylist(title: string, description: string, privacy: 'private' | 'unlisted' | 'public') {
    this.spent('playlists.insert');
    const j = await this.json(`${DATA}/playlists?part=snippet,status`, {method: 'POST', headers: {'content-type': 'application/json'},
      body: JSON.stringify({snippet: {title: title.slice(0, 150), description: description.slice(0, 5000)}, status: {privacyStatus: privacy}})});
    return j.id as string;
  }

  /** videos.list (1 unit for up to 50 ids): public stats, duration, publish time, privacy. */
  async videos(ids: string[]) {
    if (!ids.length) return [];
    const out: any[] = [];
    for (let i = 0; i < ids.length; i += 50) {
      this.spent('videos.list');
      const j = await this.json(`${DATA}/videos?part=snippet,statistics,contentDetails,status&id=${ids.slice(i, i + 50).map(encodeURIComponent).join(',')}`);
      out.push(...(j.items ?? []));
    }
    return out;
  }

  // ---- After upload: one video's details (videos.list + videos.update) -------------------------------------------

  /** Everything the studio can change about one video (videos.list, 1 unit). Null when YouTube has no such video. */
  async video(id: string): Promise<any | null> {
    this.spent('videos.list');
    const j = await this.json(`${DATA}/videos?part=snippet,status,localizations,recordingDetails,paidProductPlacementDetails,statistics,contentDetails&id=${encodeURIComponent(id)}`);
    return j.items?.[0] ?? null;
  }

  /** videos.update (50 units). Each part sent REPLACES that part on YouTube: send whole parts (manage.ts merges them). */
  async updateVideo(body: {id: string; snippet?: object; status?: object; localizations?: object; recordingDetails?: object; paidProductPlacementDetails?: object}) {
    const parts = Object.keys(body).filter((k) => k !== 'id');
    if (!parts.length) throw new Error('nothing to update');
    this.spent('videos.update');
    return this.json(`${DATA}/videos?part=${parts.join(',')}`, {method: 'PUT', headers: {'content-type': 'application/json'}, body: JSON.stringify(body)});
  }

  /** videos.delete (50 units). For good: YouTube has no undo. */
  async deleteVideo(id: string) {
    this.spent('videos.delete');
    await this.call(`${DATA}/videos?id=${encodeURIComponent(id)}`, {method: 'DELETE'});
  }

  /** One page (50) of the signed-in channel's uploads, newest first, with stats and privacy (2-3 units). */
  async uploads(pageToken?: string): Promise<{items: any[]; next?: string; total?: number}> {
    this.spent('channels.list');
    const c = (await this.json(`${DATA}/channels?part=contentDetails&mine=true`)).items?.[0];
    const up = c?.contentDetails?.relatedPlaylists?.uploads;
    if (!up) return {items: []};
    this.spent('playlistItems.list');
    const p = await this.json(`${DATA}/playlistItems?part=contentDetails&maxResults=50&playlistId=${encodeURIComponent(up)}${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`);
    const ids = ((p.items ?? []) as any[]).map((i) => i.contentDetails?.videoId).filter(Boolean);
    return {items: await this.videos(ids), next: p.nextPageToken, total: p.pageInfo?.totalResults};
  }

  // ---- Captions -----------------------------------------------------------------------------------------------

  /** captions.list (50 units): the tracks on a video. */
  async captions(videoId: string): Promise<{id: string; language: string; name: string; trackKind: string; isDraft: boolean}[]> {
    this.spent('captions.list');
    const j = await this.json(`${DATA}/captions?part=snippet&videoId=${encodeURIComponent(videoId)}`);
    return ((j.items ?? []) as any[]).map((i) => ({id: i.id, language: i.snippet.language, name: i.snippet.name, trackKind: i.snippet.trackKind, isDraft: !!i.snippet.isDraft}));
  }

  /** captions.update (450 units): new SRT for an existing track. */
  async updateCaption(id: string, srtFile: string) {
    const boundary = `vp${Date.now().toString(36)}`;
    const body = Buffer.concat([
      Buffer.from(`--${boundary}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({id, snippet: {isDraft: false}})}\r\n--${boundary}\r\ncontent-type: application/x-subrip\r\n\r\n`),
      readFileSync(srtFile), Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    this.spent('captions.update');
    await this.json(`${UPLOAD}/captions?uploadType=multipart&part=snippet`, {method: 'PUT', headers: {'content-type': `multipart/related; boundary=${boundary}`}, body});
    return id;
  }

  async deleteCaption(id: string) {
    this.spent('captions.delete');
    await this.call(`${DATA}/captions?id=${encodeURIComponent(id)}`, {method: 'DELETE'});
  }

  // ---- Playlists ----------------------------------------------------------------------------------------------

  /** The signed-in channel's playlists, all pages (1 unit a page). */
  async playlists(): Promise<{id: string; title: string; description: string; privacy: string; count: number; thumbnail?: string}[]> {
    const out: any[] = []; let page: string | undefined;
    do {
      this.spent('playlists.list');
      const j = await this.json(`${DATA}/playlists?part=snippet,status,contentDetails&mine=true&maxResults=50${page ? `&pageToken=${encodeURIComponent(page)}` : ''}`);
      out.push(...(j.items ?? [])); page = j.nextPageToken;
    } while (page && out.length < 500);
    return out.map((p) => ({id: p.id, title: p.snippet?.title ?? '', description: p.snippet?.description ?? '', privacy: p.status?.privacyStatus ?? 'private', count: p.contentDetails?.itemCount ?? 0,
      ...(p.snippet?.thumbnails?.medium?.url ? {thumbnail: p.snippet.thumbnails.medium.url} : {})}));
  }

  /** The items of one playlist in order, all pages (1 unit a page). */
  async playlistItems(playlistId: string): Promise<{id: string; videoId: string; title: string; position: number; privacy?: string; thumbnail?: string}[]> {
    const out: any[] = []; let page: string | undefined;
    do {
      this.spent('playlistItems.list');
      const j = await this.json(`${DATA}/playlistItems?part=snippet,status,contentDetails&maxResults=50&playlistId=${encodeURIComponent(playlistId)}${page ? `&pageToken=${encodeURIComponent(page)}` : ''}`);
      out.push(...(j.items ?? [])); page = j.nextPageToken;
    } while (page && out.length < 1000);
    return out.map((i) => ({id: i.id, videoId: i.contentDetails?.videoId ?? i.snippet?.resourceId?.videoId, title: i.snippet?.title ?? '', position: i.snippet?.position ?? 0,
      ...(i.status?.privacyStatus ? {privacy: i.status.privacyStatus} : {}), ...(i.snippet?.thumbnails?.default?.url ? {thumbnail: i.snippet.thumbnails.default.url} : {})}));
  }

  async updatePlaylist(id: string, p: {title: string; description: string; privacy: 'private' | 'unlisted' | 'public'}) {
    this.spent('playlists.update');
    await this.json(`${DATA}/playlists?part=snippet,status`, {method: 'PUT', headers: {'content-type': 'application/json'},
      body: JSON.stringify({id, snippet: {title: p.title.slice(0, 150), description: p.description.slice(0, 5000)}, status: {privacyStatus: p.privacy}})});
  }
  async deletePlaylist(id: string) { this.spent('playlists.delete'); await this.call(`${DATA}/playlists?id=${encodeURIComponent(id)}`, {method: 'DELETE'}); }
  /** Moves an item to a 0-based position (playlistItems.update, 50 units). */
  async movePlaylistItem(itemId: string, playlistId: string, videoId: string, position: number) {
    this.spent('playlistItems.update');
    await this.json(`${DATA}/playlistItems?part=snippet`, {method: 'PUT', headers: {'content-type': 'application/json'},
      body: JSON.stringify({id: itemId, snippet: {playlistId, resourceId: {kind: 'youtube#video', videoId}, position}})});
  }
  async removePlaylistItem(itemId: string) { this.spent('playlistItems.delete'); await this.call(`${DATA}/playlistItems?id=${encodeURIComponent(itemId)}`, {method: 'DELETE'}); }

  // ---- Channel page -------------------------------------------------------------------------------------------

  /** The signed-in channel's branding (channels.list, 1 unit). */
  async channelBranding(): Promise<any> {
    this.spent('channels.list');
    const c = (await this.json(`${DATA}/channels?part=snippet,brandingSettings,statistics&mine=true`)).items?.[0];
    if (!c) throw new Error('this Google account has no YouTube channel');
    return c;
  }
  /** channels.update brandingSettings (50 units): the whole part is replaced, so pass the merged settings. */
  async updateChannelBranding(id: string, brandingSettings: object) {
    this.spent('channels.update');
    await this.json(`${DATA}/channels?part=brandingSettings`, {method: 'PUT', headers: {'content-type': 'application/json'}, body: JSON.stringify({id, brandingSettings})});
  }
  /** channelBanners.insert (50 units): uploads the image; returns the URL to put in brandingSettings.image.bannerExternalUrl. */
  async uploadBanner(file: string): Promise<string> {
    this.spent('channelBanners.insert');
    const type = /\.png$/i.test(file) ? 'image/png' : 'image/jpeg';
    const j = await this.json(`${UPLOAD}/channelBanners/insert?uploadType=media`, {method: 'POST', headers: {'content-type': type}, body: readFileSync(file)});
    if (!j.url) throw new Error('YouTube returned no banner URL');
    return j.url as string;
  }
  /** watermarks.set (50 units): the branding badge on every video, shown for its last `seconds`. */
  async setWatermark(channelId: string, file: string, seconds = 15) {
    const boundary = `vp${Date.now().toString(36)}`;
    const type = /\.png$/i.test(file) ? 'image/png' : 'image/jpeg';
    const meta = {timing: {type: 'offsetFromEnd', offsetMs: seconds * 1000, durationMs: seconds * 1000}, position: {type: 'corner', cornerPosition: 'topRight'}};
    const body = Buffer.concat([
      Buffer.from(`--${boundary}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\ncontent-type: ${type}\r\n\r\n`),
      readFileSync(file), Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    this.spent('watermarks.set');
    await this.call(`${UPLOAD}/watermarks/set?channelId=${encodeURIComponent(channelId)}&uploadType=multipart`, {method: 'POST', headers: {'content-type': `multipart/related; boundary=${boundary}`}, body});
  }
  async unsetWatermark(channelId: string) { this.spent('watermarks.unset'); await this.call(`${DATA}/watermarks/unset?channelId=${encodeURIComponent(channelId)}`, {method: 'POST'}); }

  // ---- Comments -----------------------------------------------------------------------------------------------

  /** One page of comment threads on the channel's videos (or one video), newest first (1 unit). */
  async commentThreads(q: {channelId?: string; videoId?: string; status?: 'published' | 'heldForReview' | 'likelySpam'; pageToken?: string; max?: number}) {
    const p = new URLSearchParams({part: 'snippet,replies', maxResults: String(q.max ?? 50), order: 'time', textFormat: 'plainText'});
    if (q.videoId) p.set('videoId', q.videoId); else if (q.channelId) p.set('allThreadsRelatedToChannelId', q.channelId);
    if (q.status && q.status !== 'published') p.set('moderationStatus', q.status);
    if (q.pageToken) p.set('pageToken', q.pageToken);
    this.spent('commentThreads.list');
    const j = await this.json(`${DATA}/commentThreads?${p}`);
    return {items: (j.items ?? []) as any[], next: j.nextPageToken as string | undefined};
  }
  /** comments.insert (50 units): a reply under a top-level comment. */
  async reply(parentId: string, text: string): Promise<string> {
    this.spent('comments.insert');
    const j = await this.json(`${DATA}/comments?part=snippet`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({snippet: {parentId, textOriginal: text}})});
    return j.id as string;
  }
  /** comments.update (50 units): new text for a comment or reply the channel wrote. YouTube marks it edited. */
  async editComment(id: string, text: string): Promise<string> {
    this.spent('comments.update');
    const j = await this.json(`${DATA}/comments?part=snippet`, {method: 'PUT', headers: {'content-type': 'application/json'}, body: JSON.stringify({id, snippet: {textOriginal: text}})});
    return (j.snippet?.textOriginal as string | undefined) ?? text;
  }
  /** comments.setModerationStatus (50 units): publish a held comment, or reject it. */
  async moderate(ids: string[], status: 'published' | 'heldForReview' | 'rejected') {
    this.spent('comments.setModerationStatus');
    await this.call(`${DATA}/comments/setModerationStatus?id=${ids.map(encodeURIComponent).join(',')}&moderationStatus=${status}`, {method: 'POST'});
  }
  async deleteComment(id: string) { this.spent('comments.delete'); await this.call(`${DATA}/comments?id=${encodeURIComponent(id)}`, {method: 'DELETE'}); }

  // ---- Reporting API (bulk daily reports; impressions and CTR live only here). No Data API quota. -----------------

  async reportingJobs(): Promise<{id: string; reportTypeId: string; name: string; createTime: string}[]> {
    return ((await this.json(`${REPORTING}/jobs`)).jobs ?? []) as any[];
  }
  async createReportingJob(reportTypeId: string, name: string): Promise<{id: string; reportTypeId: string; createTime: string}> {
    return this.json(`${REPORTING}/jobs`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({reportTypeId, name})});
  }
  async reports(jobId: string): Promise<{id: string; startTime: string; endTime: string; createTime: string; downloadUrl: string}[]> {
    const out: any[] = []; let page: string | undefined;
    do {
      const j = await this.json(`${REPORTING}/jobs/${encodeURIComponent(jobId)}/reports${page ? `?pageToken=${encodeURIComponent(page)}` : ''}`);
      out.push(...(j.reports ?? [])); page = j.nextPageToken;
    } while (page && out.length < 2000);
    return out;
  }
  /** A report file (CSV) by its downloadUrl. */
  async download(url: string) { return (await this.call(url)).text(); }

  /** YouTube Analytics reports.query for the signed-in channel. Returns rows as objects keyed by column name. */
  async report(q: {startDate: string; endDate: string; metrics: string[]; dimensions?: string[]; filters?: string; sort?: string; maxResults?: number}) {
    const p = new URLSearchParams({ids: 'channel==MINE', startDate: q.startDate, endDate: q.endDate, metrics: q.metrics.join(',')});
    if (q.dimensions?.length) p.set('dimensions', q.dimensions.join(','));
    if (q.filters) p.set('filters', q.filters);
    if (q.sort) p.set('sort', q.sort);
    if (q.maxResults) p.set('maxResults', String(q.maxResults));
    const j = await this.json(`${ANALYTICS}?${p}`);
    const cols = ((j.columnHeaders ?? []) as {name: string}[]).map((c) => c.name);
    return ((j.rows ?? []) as unknown[][]).map((r) => Object.fromEntries(cols.map((c, i) => [c, r[i]]))) as Record<string, any>[];
  }
}
