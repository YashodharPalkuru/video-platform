/**
 * Google OAuth for one person's own YouTube channel (installed-app flow: loopback redirect + PKCE).
 * Secrets never live in a channel repo:
 *   client  ~/.config/video-platform/youtube/client_secret.json   (or YOUTUBE_CLIENT_SECRET_FILE) — the owner's own Desktop OAuth client
 *   tokens  ~/.config/video-platform/youtube/tokens/<account>.json (chmod 600)
 * VP_CONFIG_DIR moves the whole folder (tests use it). Setup: docs/youtube.md.
 */
import {createHash, randomBytes} from 'node:crypto';
import {chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {homedir} from 'node:os';
import {join} from 'node:path';

export type Fetch = typeof fetch;

/** Smallest scopes per job. force-ssl covers upload, thumbnails, captions and playlists (captions need it). */
export const SCOPES = {
  publish: ['https://www.googleapis.com/auth/youtube.force-ssl'],
  analytics: ['https://www.googleapis.com/auth/yt-analytics.readonly', 'https://www.googleapis.com/auth/youtube.readonly'],
} as const;
export type Purpose = keyof typeof SCOPES;
/** youtube.force-ssl also allows what youtube.readonly allows. */
const IMPLIES: Record<string, string[]> = {'https://www.googleapis.com/auth/youtube.force-ssl': ['https://www.googleapis.com/auth/youtube.readonly', 'https://www.googleapis.com/auth/youtube.upload']};

const AUTH_URI = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URI = 'https://oauth2.googleapis.com/token';
const REVOKE_URI = 'https://oauth2.googleapis.com/revoke';

export type Client = {clientId: string; clientSecret?: string};
export type Token = {accessToken: string; refreshToken?: string; expiresAt: number; scopes: string[]; channelId?: string; channelTitle?: string; handle?: string; picture?: string; signedInAt?: string};

export const configDir = () => process.env.VP_CONFIG_DIR ?? join(process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config'), 'video-platform', 'youtube');
export const clientFile = () => process.env.YOUTUBE_CLIENT_SECRET_FILE ?? join(configDir(), 'client_secret.json');
export const tokenFile = (account: string) => {
  if (!/^[\w.-]+$/.test(account)) throw new Error(`bad account name "${account}" (letters, digits, . _ -)`);
  return join(configDir(), 'tokens', `${account}.json`);
};

/** The JSON Google Cloud gives for a Desktop OAuth client ({installed: {client_id, client_secret}}). */
export const loadClient = (file = clientFile()): Client => {
  if (!existsSync(file)) throw new Error(`no OAuth client at ${file}. Create a Desktop OAuth client in your own Google Cloud project and save its JSON there (docs/youtube.md).`);
  const j = JSON.parse(readFileSync(file, 'utf8'));
  const c = j.installed ?? j.web ?? j;
  if (!c.client_id) throw new Error(`${file} has no client_id (download the JSON of a Desktop OAuth client)`);
  return {clientId: c.client_id, clientSecret: c.client_secret};
};

export const loadToken = (account: string): Token | null => {
  const f = tokenFile(account);
  return existsSync(f) ? (JSON.parse(readFileSync(f, 'utf8')) as Token) : null;
};
export const saveToken = (account: string, t: Token) => {
  const f = tokenFile(account);
  mkdirSync(join(configDir(), 'tokens'), {recursive: true, mode: 0o700});
  // Written aside, then renamed over: the account check re-saves while pages read it, and a reader must never see half a file.
  const tmp = `${f}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(t, null, 2) + '\n', {mode: 0o600});
  chmodSync(tmp, 0o600);
  renameSync(tmp, f);
};
export const deleteToken = (account: string) => rmSync(tokenFile(account), {force: true});

export const hasScopes = (t: Token, need: readonly string[]) => {
  const have = new Set(t.scopes.flatMap((s) => [s, ...(IMPLIES[s] ?? [])]));
  return need.every((s) => have.has(s));
};

const b64url = (b: Buffer) => b.toString('base64url');
export const pkce = () => {
  const verifier = b64url(randomBytes(32));
  return {verifier, challenge: b64url(createHash('sha256').update(verifier).digest())};
};

export const authorizeUrl = (c: Client, o: {redirectUri: string; scopes: readonly string[]; state: string; challenge: string; loginHint?: string}) => {
  const q = new URLSearchParams({
    client_id: c.clientId, redirect_uri: o.redirectUri, response_type: 'code', scope: o.scopes.join(' '),
    access_type: 'offline', prompt: 'select_account consent', include_granted_scopes: 'true', state: o.state, code_challenge: o.challenge, code_challenge_method: 'S256',
  });
  if (o.loginHint) q.set('login_hint', o.loginHint);
  return `${AUTH_URI}?${q}`;
};

const tokenRequest = async (f: Fetch, body: Record<string, string>) => {
  const r = await f(TOKEN_URI, {method: 'POST', headers: {'content-type': 'application/x-www-form-urlencoded'}, body: new URLSearchParams(body).toString()});
  const j = (await r.json().catch(() => ({}))) as Record<string, any>;
  if (!r.ok) {
    const hint = j.error === 'invalid_grant' ? ' The sign-in expired or was revoked (an OAuth app in "Testing" status gets 7-day refresh tokens): run `vp youtube login` again.' : '';
    throw new Error(`Google token endpoint: ${j.error ?? r.status} ${j.error_description ?? ''}.${hint}`.trim());
  }
  return j;
};

export const exchangeCode = async (f: Fetch, c: Client, code: string, verifier: string, redirectUri: string): Promise<Token> => {
  const j = await tokenRequest(f, {code, client_id: c.clientId, ...(c.clientSecret ? {client_secret: c.clientSecret} : {}), redirect_uri: redirectUri, grant_type: 'authorization_code', code_verifier: verifier});
  return {accessToken: j.access_token, refreshToken: j.refresh_token, expiresAt: Date.now() + (j.expires_in ?? 3600) * 1000, scopes: String(j.scope ?? '').split(' ').filter(Boolean)};
};

export const refreshToken = async (f: Fetch, c: Client, t: Token): Promise<Token> => {
  if (!t.refreshToken) throw new Error('no refresh token saved: run `vp youtube login` again');
  const j = await tokenRequest(f, {client_id: c.clientId, ...(c.clientSecret ? {client_secret: c.clientSecret} : {}), refresh_token: t.refreshToken, grant_type: 'refresh_token'});
  return {...t, accessToken: j.access_token, expiresAt: Date.now() + (j.expires_in ?? 3600) * 1000, scopes: j.scope ? String(j.scope).split(' ') : t.scopes};
};

export const revoke = async (f: Fetch, t: Token) => { await f(`${REVOKE_URI}?token=${encodeURIComponent(t.refreshToken ?? t.accessToken)}`, {method: 'POST'}); };

/** Access-token source for the API client: refreshes a minute before expiry and saves the new token. */
export const tokenSource = (f: Fetch, c: Client, account: string, purpose: Purpose) => async () => {
  let t = loadToken(account);
  if (!t) throw new Error(`not signed in (account "${account}"): run \`vp youtube login --for ${purpose}\``);
  if (!hasScopes(t, SCOPES[purpose])) throw new Error(`the saved sign-in for "${account}" lacks the ${purpose} scopes: run \`vp youtube login --for ${purpose}\``);
  if (t.expiresAt - Date.now() < 60_000) { t = await refreshToken(f, c, t); saveToken(account, t); }
  return t.accessToken;
};

/**
 * Interactive sign-in: a one-shot server on 127.0.0.1 (random port) receives Google's redirect.
 * `onUrl` shows the consent URL (the CLI prints it and tries to open the browser). Rejects after `timeoutMs`.
 */
export const loopbackLogin = (f: Fetch, c: Client, scopes: readonly string[], onUrl: (url: string) => void, timeoutMs = 5 * 60_000) =>
  new Promise<Token>((resolve, reject) => {
    const {verifier, challenge} = pkce();
    const state = b64url(randomBytes(16));
    let redirectUri = '';
    const done = (err: Error | null, t?: Token) => { clearTimeout(timer); server.close(); err ? reject(err) : resolve(t!); };
    const server = createServer(async (req, res) => {
      const u = new URL(req.url ?? '/', redirectUri);
      if (u.pathname !== '/callback') { res.writeHead(404).end(); return; }
      const page = (msg: string) => res.writeHead(200, {'content-type': 'text/html; charset=utf-8'}).end(`<!doctype html><title>vp</title><p style="font:16px system-ui;margin:3rem">${msg}</p>`);
      if (u.searchParams.get('state') !== state) { page('Sign-in failed: state mismatch. Close this tab.'); return done(new Error('OAuth state mismatch')); }
      const code = u.searchParams.get('code');
      if (!code) { page('Sign-in cancelled. Close this tab.'); return done(new Error(`sign-in cancelled: ${u.searchParams.get('error') ?? 'no code'}`)); }
      try { const t = await exchangeCode(f, c, code, verifier, redirectUri); page('Signed in. You can close this tab and go back to the terminal.'); done(null, t); }
      catch (e) { page('Sign-in failed. See the terminal.'); done(e as Error); }
    });
    const timer = setTimeout(() => done(new Error('sign-in timed out')), timeoutMs);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      redirectUri = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}/callback`;
      onUrl(authorizeUrl(c, {redirectUri, scopes, state, challenge}));
    });
  });
