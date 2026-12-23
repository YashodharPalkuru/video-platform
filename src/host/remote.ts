/**
 * Phones, tablets and other computers using the studio: who may reach the server and how (docs/devices.md).
 * The studio's engine (Claude Code, Remotion, ffmpeg, voices) stays on one computer; other devices are browsers.
 *
 *   local      (default) 127.0.0.1 only. Same as before.
 *   tailscale  `vp studio --remote`: still binds 127.0.0.1. `tailscale serve` on this computer forwards
 *              https://<computer>.<tailnet>.ts.net to it, with HTTPS and the visitor's tailnet login, which we
 *              check against the allowed logins (default: the computer's owner). Works from anywhere, no open port.
 *   lan        `vp studio --lan`: binds every interface on the home Wi-Fi. Plain HTTP, so a device pairs once
 *              (QR code from the computer) and then carries an HttpOnly cookie. For a trusted network only.
 *
 * Every write still needs the x-vp-studio header (CSRF), in every mode.
 */
import {randomBytes, timingSafeEqual} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {networkInterfaces} from 'node:os';
import {dirname, join} from 'node:path';

export type RemoteMode =
  | {kind: 'local'}
  | {kind: 'tailscale'; host: string; users: string[]}
  | {kind: 'lan'; token: string};

export type AccessRequest = {host?: string; remoteAddress?: string; tsLogin?: string; cookie?: string};
export type Access = {ok: true; remote: false} | {ok: true; remote: true; who?: string} | {ok: false; code: 401 | 403; error: string};

export const COOKIE = 'vp_studio_pair';
const LOOPBACK_NAMES = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
/** Host header without the port ("[::1]:4318" -> "[::1]"). */
export const hostName = (h = '') => (h.startsWith('[') ? h.slice(0, h.indexOf(']') + 1) : h.replace(/:\d+$/, '')).toLowerCase();
export const isLoopbackAddr = (a = '') => a === '::1' || a.startsWith('127.') || a.startsWith('::ffff:127.');

const sameSecret = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};
export const readCookie = (header = '', name = COOKIE) => header.split(';').map((c) => c.trim().split('=')).find(([k]) => k === name)?.[1];

/**
 * May this request use the studio? Pure: the server passes in what it saw.
 * The loopback case is the old rule (Host must be localhost/127.0.0.1: no DNS rebinding) plus, when other interfaces
 * listen (lan), the socket must really be local, since a Wi-Fi device can write any Host header.
 */
export const checkAccess = (r: AccessRequest, mode: RemoteMode): Access => {
  const host = hostName(r.host);
  const local = LOOPBACK_NAMES.has(host) && (mode.kind !== 'lan' || isLoopbackAddr(r.remoteAddress));
  if (mode.kind === 'tailscale' && r.tsLogin !== undefined) {
    // Only tailscaled can send this header to a loopback-only server (it strips copies from visitors).
    if (host !== mode.host && !LOOPBACK_NAMES.has(host)) return {ok: false, code: 403, error: 'bad host'};
    const who = r.tsLogin.toLowerCase();
    if (!mode.users.some((u) => u.toLowerCase() === who)) return {ok: false, code: 403, error: `${r.tsLogin} may not use this studio (vp studio --remote --allow-user <login>)`};
    return {ok: true, remote: true, who: r.tsLogin};
  }
  if (local) return {ok: true, remote: false};
  if (mode.kind === 'lan') {
    const c = readCookie(r.cookie);
    if (c && sameSecret(c, mode.token)) return {ok: true, remote: true};
    return {ok: false, code: 401, error: 'This device is not paired: scan the QR code on the studio computer (Settings > Phones and talking)'};
  }
  return {ok: false, code: 403, error: 'bad host'};
};

/** Set-Cookie for a paired device: a year, this host only, never readable by scripts, never sent cross-site. */
export const pairCookie = (token: string) => `${COOKIE}=${token}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Strict`;
export const pairOk = (code: string | null, mode: RemoteMode) => mode.kind === 'lan' && !!code && sameSecret(code, mode.token);

/** The LAN pairing secret, kept per workspace so paired phones stay paired across restarts. `fresh` unpairs every device. */
export const lanToken = (file: string, fresh = false) => {
  if (!fresh && existsSync(file)) { try { const t = JSON.parse(readFileSync(file, 'utf8')).token; if (typeof t === 'string' && t.length >= 32) return t; } catch { /* new one */ } }
  const token = randomBytes(24).toString('base64url');
  mkdirSync(dirname(file), {recursive: true});
  writeFileSync(file, `${JSON.stringify({token, createdAt: new Date().toISOString(), note: 'LAN pairing secret for vp studio --lan. Delete (or vp studio --lan --new-pairing) to unpair every device.'}, null, 2)}\n`, {mode: 0o600});
  return token;
};
export const lanTokenFile = (ws: string) => join(ws, '.vp-studio', 'remote.json');

/** This computer's private IPv4 addresses (home Wi-Fi, Ethernet), for the LAN URLs. */
export const lanAddresses = () => Object.values(networkInterfaces()).flat()
  .filter((a): a is NonNullable<typeof a> => !!a && a.family === 'IPv4' && !a.internal)
  .map((a) => a.address).filter((a) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a));

// ---- Tailscale ----

export type TailscaleInfo = {bin: string; host: string; owner?: string; online: boolean; served?: string};

const TS_BINS = (env: NodeJS.ProcessEnv) => [env.TAILSCALE_BIN, 'tailscale', '/Applications/Tailscale.app/Contents/MacOS/Tailscale', env.ProgramFiles && join(env.ProgramFiles, 'Tailscale', 'tailscale.exe')].filter(Boolean) as string[];

/** `tailscale status --json` -> this computer's tailnet name and owner login. */
export const parseStatus = (json: string): {host: string; owner?: string; online: boolean} | null => {
  try {
    const s = JSON.parse(json);
    const host = String(s?.Self?.DNSName ?? '').replace(/\.$/, '').toLowerCase();
    if (!host) return null;
    const owner = s?.User?.[String(s?.Self?.UserID)]?.LoginName;
    return {host, owner: typeof owner === 'string' ? owner : undefined, online: s?.BackendState === 'Running'};
  } catch { return null; }
};

/** `tailscale serve status --json` -> the https URL that proxies to our port, if one does. */
export const parseServe = (json: string, port: number): string | undefined => {
  try {
    const web = JSON.parse(json)?.Web ?? {};
    for (const [hp, cfg] of Object.entries<any>(web)) {
      const handlers = Object.values<any>(cfg?.Handlers ?? {});
      if (handlers.some((h) => new RegExp(`^(https?://)?(127\\.0\\.0\\.1|localhost)?:?${port}/?$`).test(String(h?.Proxy ?? '')))) {
        const [h, p] = hp.split(':');
        return `https://${h}${p && p !== '443' ? `:${p}` : ''}`;
      }
    }
  } catch { /* not served */ }
  return undefined;
};

export const tailscaleInfo = (port: number, env = process.env): TailscaleInfo | null => {
  for (const bin of TS_BINS(env)) {
    const st = spawnSync(bin, ['status', '--json'], {encoding: 'utf8', timeout: 8000});
    if (st.error || st.status !== 0) continue;
    const s = parseStatus(st.stdout);
    if (!s) continue;
    const sv = spawnSync(bin, ['serve', 'status', '--json'], {encoding: 'utf8', timeout: 8000});
    return {bin, ...s, served: sv.status === 0 ? parseServe(sv.stdout, port) : undefined};
  }
  return null;
};

/** The one command that publishes the studio to the tailnet (HTTPS, tailnet only, survives restarts). */
export const serveCommand = (port: number) => `tailscale serve --bg ${port}`;
