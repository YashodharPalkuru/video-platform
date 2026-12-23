/** HTTP for every route: answers, request bodies, files with seeking. A thrown HttpError becomes its status and message. */
import {createReadStream, existsSync, statSync} from 'node:fs';
import {IncomingMessage, ServerResponse} from 'node:http';
import {extname} from 'node:path';

export class HttpError extends Error { constructor(public code: number, msg: string) { super(msg); } }
export const SLUG = /^[a-z0-9][a-z0-9-]*$/;

/** Answers a request. True, so a route can `return send(...)`: it was handled. */
export const send = (res: ServerResponse, code: number, body: unknown, type = 'application/json'): true => {
  res.writeHead(code, {'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff'});
  res.end(type === 'application/json' ? JSON.stringify(body) : (body as string));
  return true;
};

export const readBody = async (req: IncomingMessage) => {
  let s = '';
  for await (const c of req) { s += c; if (s.length > 1e6) throw new HttpError(413, 'body too large'); }
  if (!s) return {};
  let v: unknown;
  try { v = JSON.parse(s); } catch { throw new HttpError(400, 'the request body is not valid JSON'); }
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new HttpError(400, 'the request body must be a JSON object');
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return v as any;
};

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
  '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.ogg': 'audio/ogg', '.opus': 'audio/ogg', '.flac': 'audio/flac', '.pdf': 'application/pdf',
  '.md': 'text/plain; charset=utf-8', '.srt': 'text/plain; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.json': 'application/json', '.log': 'text/plain; charset=utf-8',
};

/** Files with HTTP Range support (video seeking, audio scrubbing). */
export const serveFile = (req: IncomingMessage, res: ServerResponse, file: string): true => {
  if (!existsSync(file) || !statSync(file).isFile()) return send(res, 404, {error: 'not found'});
  const size = statSync(file).size;
  const type = MIME[extname(file).toLowerCase()] ?? 'application/octet-stream';
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
  if (m && (m[1] || m[2])) {
    const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
    const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (start >= size || start > end) { res.writeHead(416, {'content-range': `bytes */${size}`}); res.end(); return true; }
    res.writeHead(206, {'content-type': type, 'content-length': end - start + 1, 'content-range': `bytes ${start}-${end}/${size}`, 'accept-ranges': 'bytes', 'cache-control': 'no-cache'});
    createReadStream(file, {start, end}).pipe(res);
    return true;
  }
  res.writeHead(200, {'content-type': type, 'content-length': size, 'accept-ranges': 'bytes', 'cache-control': 'no-cache'});
  createReadStream(file).pipe(res);
  return true;
};
