// A fake YouTube + Google OAuth server behind an injected fetch: records every call, follows the resumable upload
// protocol (308 + Range), and can be told to fail a method once. No network.
export type Call = {method: string; url: URL; headers: Record<string, string>; body: Buffer | null};

export const fakeYouTube = (o: {fail503?: Record<string, number>; channelId?: string; videoId?: string; fail?: Record<string, number>; analytics?: (q: URLSearchParams) => unknown; videos?: unknown[]} = {}) => {
  const calls: Call[] = [];
  let received = 0; let total = 0;
  const fail = {...o.fail}; const fail503 = {...o.fail503};
  const res = (status: number, body?: unknown, headers: Record<string, string> = {}) =>
    new Response(status === 308 || body === undefined ? null : JSON.stringify(body), {status, headers: {'content-type': 'application/json', ...headers}});
  const f = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const headers = Object.fromEntries(Object.entries((init.headers ?? {}) as Record<string, string>).map(([k, v]) => [k.toLowerCase(), v]));
    const body = init.body == null ? null : Buffer.from(init.body as any);
    const method = init.method ?? 'GET';
    calls.push({method, url, headers, body});
    const key = `${method} ${url.pathname}`;
    if (fail503[key] && !(headers['content-range'] ?? '').startsWith('bytes */')) { fail503[key]--; return res(503, {error: {code: 503, message: 'backend error', errors: [{reason: 'backendError'}]}}); }
    if (fail[key]) { fail[key]--; return res(403, {error: {code: 403, message: 'forced failure', errors: [{reason: 'forbidden'}]}}); }
    if (url.host === 'oauth2.googleapis.com' && url.pathname === '/token') {
      const p = new URLSearchParams(body!.toString());
      if (p.get('grant_type') === 'refresh_token') return res(200, {access_token: 'fresh-token', expires_in: 3600});
      return res(200, {access_token: 'first-token', refresh_token: 'refresh-1', expires_in: 3600, scope: 'https://www.googleapis.com/auth/youtube.force-ssl'});
    }
    if (url.pathname === '/youtube/v3/channels') return res(200, {items: [{id: o.channelId ?? 'UCaaaaaaaaaaaaaaaaaaaaaa', snippet: {title: 'Test channel'}}]});
    if (url.pathname === '/upload/youtube/v3/videos' && method === 'POST') { total = Number(headers['x-upload-content-length']); received = 0; return res(200, {}, {location: 'https://www.googleapis.com/upload/session/abc'}); }
    if (url.pathname === '/upload/session/abc') {
      const cr = headers['content-range'] ?? '';
      if (cr.startsWith('bytes */')) return received >= total && total ? res(200, {id: o.videoId ?? 'vid123'}) : res(308, undefined, received ? {range: `bytes=0-${received - 1}`} : {});
      const [, a, b] = /bytes (\d+)-(\d+)\//.exec(cr)!.map(Number);
      if (a !== received) return res(400, {error: {message: `expected offset ${received}`}});
      received = b + 1;
      return received >= total ? res(200, {id: o.videoId ?? 'vid123'}) : res(308, undefined, {range: `bytes=0-${received - 1}`});
    }
    if (url.pathname === '/upload/youtube/v3/thumbnails/set') return res(200, {items: []});
    if (url.pathname === '/upload/youtube/v3/captions') return res(200, {id: 'cap1'});
    if (url.pathname === '/youtube/v3/playlistItems') return res(200, {id: 'pli1'});
    if (url.pathname === '/youtube/v3/videos') return res(200, {items: o.videos ?? []});
    if (url.host === 'youtubeanalytics.googleapis.com') return res(200, o.analytics?.(url.searchParams) ?? {columnHeaders: [], rows: []});
    return res(404, {error: {message: `fake: no route ${key}`}});
  }) as typeof fetch;
  return {f, calls, state: () => ({received, total}), setReceived: (n: number, t: number) => { received = n; total = t; }};
};
