/**
 * Media search across free and open sources. Each provider = a URL builder + a parser to one `Hit` shape, so the
 * parsers are tested on saved responses (test/media.test.ts) and the network is only touched by `search`.
 *
 * Keys come from the environment: PEXELS_API_KEY, PIXABAY_API_KEY. NASA, Met, Commons and LoC need none.
 * Rate limits (12 Dec 2026): Pexels 200/h and 20k/month; Pixabay 100 per 60 s and results must be cached 24 h, never
 * hotlinked (we download, so fine). Envato has no API and forbids automated access: not a provider here.
 */
import {normaliseLicence, type Licence} from './licence';

export type MediaKind = 'photo' | 'video';
export type Hit = {
  provider: ProviderId; id: string; kind: MediaKind; title: string;
  /** Page a person opens to check the item. */
  page: string;
  /** File to download (largest sensible size). */
  download: string;
  thumb?: string; author?: string; licence: Licence; licenceUrl?: string; width?: number; height?: number;
};

export type Fetcher = (url: string, init?: {headers?: Record<string, string>}) => Promise<{ok: boolean; status: number; json(): Promise<unknown>}>;
export type SearchOpts = {kind?: MediaKind; limit?: number; env?: Record<string, string | undefined>; fetch?: Fetcher};

type J = any; // provider JSON: parsed defensively below
const enc = encodeURIComponent;
const strip = (html: unknown) => String(html ?? '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim() || undefined;

type Provider = {
  title: string; kinds: MediaKind[]; key?: string; licenceNote: string;
  url: (q: string, o: Required<Pick<SearchOpts, 'kind' | 'limit'>>, key?: string) => string;
  headers?: (key: string) => Record<string, string>;
  parse: (json: J, kind: MediaKind) => Hit[];
  /** Second step for providers whose search returns ids only (Met). */
  expand?: (json: J, o: {limit: number; fetch: Fetcher}) => Promise<Hit[]>;
};

export type ProviderId = 'nasa' | 'met' | 'commons' | 'loc' | 'pexels' | 'pixabay';
export const PROVIDERS: Record<ProviderId, Provider> = {
  nasa: {
    title: 'NASA Image and Video Library', kinds: ['photo', 'video'], licenceNote: 'generally not copyrighted; no endorsement, no NASA logos',
    url: (q, o) => `https://images-api.nasa.gov/search?q=${enc(q)}&media_type=${o.kind === 'video' ? 'video' : 'image'}&page_size=${o.limit}`,
    parse: (j, kind) => (j?.collection?.items ?? []).map((it: J): Hit => {
      const d = it.data?.[0] ?? {}; const id = String(d.nasa_id);
      return {provider: 'nasa', id, kind, title: d.title ?? id, page: `https://images.nasa.gov/details/${enc(id)}`,
        download: kind === 'video' ? `https://images-assets.nasa.gov/video/${enc(id)}/${enc(id)}~orig.mp4` : `https://images-assets.nasa.gov/image/${enc(id)}/${enc(id)}~orig.jpg`,
        thumb: it.links?.[0]?.href, author: d.photographer ?? d.center, licence: 'NASA', licenceUrl: 'https://www.nasa.gov/nasa-brand-center/images-and-media/'};
    }),
  },
  met: {
    title: 'The Met Open Access', kinds: ['photo'], licenceNote: 'public-domain works are CC0',
    url: (q) => `https://collectionapi.metmuseum.org/public/collection/v1/search?hasImages=true&q=${enc(q)}`,
    parse: (j: J) => (j?.primaryImage ? [metHit(j)] : []),
    expand: async (j, {limit, fetch}) => {
      const ids: number[] = (j?.objectIDs ?? []).slice(0, limit);
      const objs = await Promise.all(ids.map(async (id) => { const r = await fetch(`https://collectionapi.metmuseum.org/public/collection/v1/objects/${id}`); return r.ok ? r.json() : null; }));
      return objs.filter((o: J) => o?.primaryImage).map(metHit);
    },
  },
  commons: {
    title: 'Wikimedia Commons', kinds: ['photo'], licenceNote: 'per file: PD, CC0, CC BY, CC BY-SA (pause) and worse (block)',
    url: (q, o) => `https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=${o.limit}&gsrsearch=${enc(q + ' filetype:bitmap')}&prop=imageinfo&iiprop=url|size|extmetadata&iiurlwidth=640`,
    parse: (j) => Object.values(j?.query?.pages ?? {}).map((p: J): Hit | null => {
      const ii = p.imageinfo?.[0]; if (!ii) return null; const m = ii.extmetadata ?? {};
      return {provider: 'commons', id: String(p.pageid), kind: 'photo', title: strip(m.ObjectName?.value) ?? String(p.title).replace(/^File:/, ''), page: ii.descriptionurl, download: ii.url, thumb: ii.thumburl,
        author: strip(m.Artist?.value), licence: normaliseLicence(m.LicenseShortName?.value), licenceUrl: m.LicenseUrl?.value, width: ii.width, height: ii.height};
    }).filter((h): h is Hit => h != null),
  },
  loc: {
    title: 'Library of Congress', kinds: ['photo'], licenceNote: 'rights vary per item: every hit is rights-check until a person sets the licence',
    url: (q, o) => `https://www.loc.gov/photos/?q=${enc(q)}&fo=json&c=${o.limit}`,
    parse: (j) => (j?.results ?? []).filter((r: J) => r.image_url?.length).map((r: J): Hit => ({
      provider: 'loc', id: String(r.id).replace(/\/$/, '').split('/').pop()!, kind: 'photo', title: r.title ?? 'untitled', page: r.url ?? r.id,
      download: String(r.image_url[r.image_url.length - 1]).split('#')[0], thumb: r.image_url[0], licence: 'rights-check'})),
  },
  pexels: {
    title: 'Pexels', kinds: ['photo', 'video'], key: 'PEXELS_API_KEY', licenceNote: 'free commercial use; API terms ask for a credit link to Pexels and the photographer',
    url: (q, o) => o.kind === 'video' ? `https://api.pexels.com/videos/search?query=${enc(q)}&per_page=${o.limit}` : `https://api.pexels.com/v1/search?query=${enc(q)}&per_page=${o.limit}`,
    headers: (key) => ({Authorization: key}),
    parse: (j, kind) => kind === 'video'
      ? (j?.videos ?? []).map((v: J): Hit => {
        const files = [...(v.video_files ?? [])].filter((f: J) => (f.width ?? 0) <= 1920).sort((a: J, b: J) => (b.width ?? 0) - (a.width ?? 0));
        return {provider: 'pexels', id: String(v.id), kind, title: v.url?.split('/').filter(Boolean).pop() ?? String(v.id), page: v.url, download: files[0]?.link ?? '', thumb: v.image, author: v.user?.name, licence: 'Pexels', licenceUrl: 'https://www.pexels.com/license/', width: files[0]?.width, height: files[0]?.height};
      })
      : (j?.photos ?? []).map((p: J): Hit => ({provider: 'pexels', id: String(p.id), kind, title: p.alt || String(p.id), page: p.url, download: p.src?.original, thumb: p.src?.medium,
        author: p.photographer, licence: 'Pexels', licenceUrl: 'https://www.pexels.com/license/', width: p.width, height: p.height})),
  },
  pixabay: {
    title: 'Pixabay', kinds: ['photo', 'video'], key: 'PIXABAY_API_KEY', licenceNote: 'free commercial use, credit optional; cache results 24 h, no hotlinking',
    url: (q, o, key) => `https://pixabay.com/api/${o.kind === 'video' ? 'videos/' : ''}?key=${enc(key ?? '')}&q=${enc(q)}&per_page=${Math.max(3, o.limit)}&safesearch=true`,
    parse: (j, kind) => (j?.hits ?? []).map((h: J): Hit => ({provider: 'pixabay', id: String(h.id), kind, title: h.tags || String(h.id), page: h.pageURL,
      download: kind === 'video' ? (h.videos?.large?.url || h.videos?.medium?.url) : h.largeImageURL, thumb: kind === 'video' ? h.videos?.tiny?.thumbnail : h.previewURL,
      author: h.user, licence: 'Pixabay', licenceUrl: 'https://pixabay.com/service/license-summary/', width: h.imageWidth ?? h.videos?.large?.width, height: h.imageHeight ?? h.videos?.large?.height})),
  },
};
export const PROVIDER_IDS = Object.keys(PROVIDERS) as ProviderId[];

function metHit(o: J): Hit {
  return {provider: 'met', id: String(o.objectID), kind: 'photo', title: o.title || String(o.objectID), page: o.objectURL, download: o.primaryImage, thumb: o.primaryImageSmall,
    author: o.artistDisplayName || undefined, licence: o.isPublicDomain ? 'CC0' : 'unknown', licenceUrl: o.isPublicDomain ? 'https://www.metmuseum.org/policies/image-resources' : undefined};
}

export type SearchResult = {hits: Hit[]; skipped: Array<{provider: ProviderId; reason: string}>};

/** Search providers in order; a provider that fails or lacks a key is skipped with the reason (never fatal). */
export async function search(q: string, providers: ProviderId[], o: SearchOpts = {}): Promise<SearchResult> {
  const kind = o.kind ?? 'photo'; const limit = o.limit ?? 8; const env = o.env ?? process.env; const fetch = o.fetch ?? (globalThis.fetch as unknown as Fetcher);
  const out: SearchResult = {hits: [], skipped: []};
  for (const id of providers) {
    const p = PROVIDERS[id];
    if (!p.kinds.includes(kind)) { out.skipped.push({provider: id, reason: `no ${kind} search`}); continue; }
    const key = p.key ? env[p.key] : undefined;
    if (p.key && !key) { out.skipped.push({provider: id, reason: `set ${p.key}`}); continue; }
    try {
      const r = await fetch(p.url(q, {kind, limit}, key), {headers: key && p.headers ? p.headers(key) : undefined});
      if (!r.ok) { out.skipped.push({provider: id, reason: `HTTP ${r.status}${r.status === 403 ? ' (blocked by a network proxy? run on a machine that can reach the host)' : ''}`}); continue; }
      const j = await r.json();
      const hits = p.expand ? await p.expand(j, {limit, fetch}) : p.parse(j, kind);
      out.hits.push(...hits.filter((h) => h.download).slice(0, limit));
    } catch (e) { const c = (e as {cause?: {code?: string; message?: string}}).cause; out.skipped.push({provider: id, reason: [(e as Error).message.split('\n')[0], c?.code ?? c?.message].filter(Boolean).join(': ')}); }
  }
  return out;
}
