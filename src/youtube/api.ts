/**
 * The few YouTube calls the platform makes, over plain fetch (no Google SDK). `fetch` and the token source are injected,
 * so tests run against a fake server and nothing here reads files except the bytes it uploads.
 * Reference: https://developers.google.com/youtube/v3/docs, https://developers.google.com/youtube/analytics/reference/reports/query
 */
import {openSync, readSync, closeSync, readFileSync, statSync} from 'node:fs';
import type {Fetch} from './auth';

const DATA = 'https://www.googleapis.com/youtube/v3';
const UPLOAD = 'https://www.googleapis.com/upload/youtube/v3';
const ANALYTICS = 'https://youtubeanalytics.googleapis.com/v2/reports';
/** Resumable chunks must be multiples of 256 KiB. */
export const CHUNK = 32 * 256 * 1024; // 8 MiB

export class YouTubeError extends Error {
  constructor(public status: number, public reason: string, message: string) { super(message); }
}

export type VideoResource = {
  snippet: {title: string; description: string; tags: string[]; categoryId: string; defaultLanguage?: string; defaultAudioLanguage?: string};
  status: {privacyStatus: 'private' | 'unlisted'; publishAt?: string; selfDeclaredMadeForKids: boolean; containsSyntheticMedia: boolean; license: 'youtube' | 'creativeCommon'; embeddable: boolean};
  paidProductPlacementDetails?: {hasPaidProductPlacement: boolean};
};

export type UploadProgress = (sent: number, total: number) => void;

export class YouTubeApi {
  /** `retryMs` = first backoff wait for upload chunks (doubles, 4 tries); tests pass 0. */
  constructor(private f: Fetch, private token: () => Promise<string>, private retryMs = 1000) {}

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
  async myChannel(): Promise<{id: string; title: string}> {
    const j = await this.json(`${DATA}/channels?part=snippet&mine=true`);
    const c = j.items?.[0];
    if (!c) throw new Error('this Google account has no YouTube channel');
    return {id: c.id, title: c.snippet.title};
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
    const j = await this.json(`${UPLOAD}/captions?uploadType=multipart&part=snippet`, {method: 'POST', headers: {'content-type': `multipart/related; boundary=${boundary}`}, body});
    return j.id as string;
  }

  /** playlistItems.insert (50 units). */
  async addToPlaylist(playlistId: string, videoId: string) {
    const j = await this.json(`${DATA}/playlistItems?part=snippet`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({snippet: {playlistId, resourceId: {kind: 'youtube#video', videoId}}})});
    return j.id as string;
  }

  /** playlists.insert (50 units): a new playlist on the signed-in channel. Returns its id. */
  async createPlaylist(title: string, description: string, privacy: 'private' | 'unlisted' | 'public') {
    const j = await this.json(`${DATA}/playlists?part=snippet,status`, {method: 'POST', headers: {'content-type': 'application/json'},
      body: JSON.stringify({snippet: {title: title.slice(0, 150), description: description.slice(0, 5000)}, status: {privacyStatus: privacy}})});
    return j.id as string;
  }

  /** videos.list (1 unit for up to 50 ids): public stats, duration, publish time, privacy. */
  async videos(ids: string[]) {
    if (!ids.length) return [];
    const j = await this.json(`${DATA}/videos?part=snippet,statistics,contentDetails,status&id=${ids.map(encodeURIComponent).join(',')}`);
    return (j.items ?? []) as any[];
  }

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
