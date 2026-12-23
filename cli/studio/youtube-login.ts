/** Signing a channel in to YouTube, on this computer or from a phone. */
import {randomBytes} from 'node:crypto';
import {YouTubeApi} from '../../src/youtube/api';
import {authorizeUrl, exchangeCode, loadClient, loadToken, pkce, revoke, saveToken, SCOPES} from '../../src/youtube/auth';
import {accountFor} from '../youtube-session';
import {LISTEN_PORT} from './env';
import {HttpError} from './http';
import {channelById} from './workspace';

/** Uploads need this computer connected to YouTube: say so up front instead of failing inside the upload job. */
export const needYoutube = (ch: Parameters<typeof accountFor>[0]) => {
  const client = (() => { try { loadClient(); return true; } catch { return false; } })();
  const tok = (() => { try { return loadToken(accountFor(ch)); } catch { return null; } })();
  if (!client || !tok) throw new HttpError(409, 'YouTube is not connected yet. Open Settings › Profile, connect your channel once, then press Upload again.');
};

/**
 * YouTube sign-in that works from a phone too. The redirect is the studio's own loopback address (a Desktop OAuth client
 * allows any 127.0.0.1 port): on the studio computer Google lands on /youtube/callback; on a phone that address fails to
 * load, and the owner pastes it into Settings. Either way the code is exchanged here, with the PKCE verifier kept in memory.
 */
const ytLogins = new Map<string, {verifier: string; redirectUri: string; channel: string; at: number}>();

export const startYoutubeLogin = (channel: string) => {
  const c = loadClient();
  const {verifier, challenge} = pkce();
  const state = randomBytes(16).toString('base64url');
  const redirectUri = `http://127.0.0.1:${LISTEN_PORT}/youtube/callback`;
  for (const [k, v] of ytLogins) if (Date.now() - v.at > 15 * 60_000) ytLogins.delete(k);
  ytLogins.set(state, {verifier, redirectUri, channel, at: Date.now()});
  return authorizeUrl(c, {redirectUri, scopes: [...SCOPES.publish, ...SCOPES.analytics], state, challenge});
};

export const finishYoutubeLogin = async (pasted: string) => {
  let u: URL;
  try { u = new URL(pasted.trim()); } catch { throw new HttpError(400, 'paste the whole address from the page Google opened (it starts with http://127.0.0.1)'); }
  const state = u.searchParams.get('state') ?? '';
  const s = ytLogins.get(state);
  if (!s || Date.now() - s.at > 15 * 60_000) throw new HttpError(400, 'this sign-in is old or from another start: press Sign in to YouTube again');
  if (u.searchParams.get('error')) throw new HttpError(400, `Google said: ${u.searchParams.get('error')}`);
  const code = u.searchParams.get('code');
  if (!code) throw new HttpError(400, 'that address has no sign-in code');
  ytLogins.delete(state);
  const {ch} = channelById(s.channel);
  const t = await exchangeCode(fetch, loadClient(), code, s.verifier, s.redirectUri);
  const me = await new YouTubeApi(fetch, async () => t.accessToken).myChannel();
  if (ch.youtube.channelId && me.id !== ch.youtube.channelId) {
    await revoke(fetch, t).catch(() => {});
    throw new HttpError(409, `that Google account's channel is "${me.title}", not the one in channel.yaml (${ch.youtube.channelId}). Nothing saved.`);
  }
  saveToken(accountFor(ch), {...t, channelId: me.id, channelTitle: me.title});
  return {channelTitle: me.title, channelId: me.id};
};
