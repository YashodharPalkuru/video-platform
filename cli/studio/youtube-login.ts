/** Signing a channel in to YouTube, on this computer or from a phone. */
import {randomBytes} from 'node:crypto';
import {YouTubeApi} from '../../src/youtube/api';
import {authorizeUrl, deleteToken, exchangeCode, loadClient, loadToken, pkce, saveToken, SCOPES, type Token} from '../../src/youtube/auth';
import {readProfile, writeProfile} from '../../src/studio/profile';
import type {YouTubeAccount} from '../../src/studio/api-types';
import type {Channel} from '../../src/schema/channel';
import {accountFor, apiFor} from '../youtube-session';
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
const ytLogins = new Map<string, {verifier: string; redirectUri: string; channel: string; change: boolean; at: number}>();

/** `change`: the owner pressed Switch channel, so a channel.yaml lock moves to the channel they pick. */
export const startYoutubeLogin = (channel: string, change = false) => {
  const c = loadClient();
  const {verifier, challenge} = pkce();
  const state = randomBytes(16).toString('base64url');
  const redirectUri = `http://127.0.0.1:${LISTEN_PORT}/youtube/callback`;
  for (const [k, v] of ytLogins) if (Date.now() - v.at > 15 * 60_000) ytLogins.delete(k);
  ytLogins.set(state, {verifier, redirectUri, channel, change, at: Date.now()});
  return authorizeUrl(c, {redirectUri, scopes: [...SCOPES.publish, ...SCOPES.analytics], state, challenge});
};

export const finishYoutubeLogin = async (pasted: string): Promise<YouTubeAccount> => {
  let u: URL;
  try { u = new URL(pasted.trim()); } catch { throw new HttpError(400, 'paste the whole address from the page Google opened (it starts with http://127.0.0.1)'); }
  const state = u.searchParams.get('state') ?? '';
  const s = ytLogins.get(state);
  if (!s || Date.now() - s.at > 15 * 60_000) throw new HttpError(400, 'this sign-in is old or from another start: press Sign in to YouTube again');
  if (u.searchParams.get('error')) throw new HttpError(400, `Google said: ${u.searchParams.get('error')}`);
  const code = u.searchParams.get('code');
  if (!code) throw new HttpError(400, 'that address has no sign-in code');
  ytLogins.delete(state);
  const {ch, root} = channelById(s.channel);
  const t = await exchangeCode(fetch, loadClient(), code, s.verifier, s.redirectUri);
  const me = await new YouTubeApi(fetch, async () => t.accessToken).myChannel();
  if (ch.youtube.channelId && me.id !== ch.youtube.channelId) {
    // The new grant is only dropped, not revoked: Google may revoke every sign-in this account gave the studio with it.
    if (!s.change) throw new HttpError(409, `you picked "${me.title}"${me.handle ? ` (${me.handle})` : ''}, but ${ch.name} only accepts its own YouTube channel (${ch.youtube.channelId}). Nothing changed. To use another one, press Switch channel in Settings › Profile.`);
    const p = readProfile(root);
    const problems = writeProfile(root, {...p, youtube: {...p.youtube, channelId: me.id}});
    if (problems.length) throw new HttpError(400, `could not change the channel in channel.yaml: ${problems.join('; ')}. Nothing changed.`);
  }
  saveToken(accountFor(ch), {...t, ...tokenFields(me), signedInAt: new Date().toISOString()});
  return me;
};

const tokenFields = (me: YouTubeAccount): Partial<Token> => ({channelId: me.id, channelTitle: me.title, handle: me.handle, picture: me.picture});
export const savedAccount = (t: Token | null): YouTubeAccount | undefined =>
  t?.channelId ? {id: t.channelId, title: t.channelTitle ?? t.channelId, ...(t.handle ? {handle: t.handle} : {}), ...(t.picture ? {picture: t.picture} : {})} : undefined;

/** Asks YouTube which channel the saved sign-in is (1 quota unit): also proves the sign-in still works. */
export const checkYoutubeAccount = async (ch: Channel): Promise<YouTubeAccount> => {
  needYoutube(ch);
  const account = accountFor(ch);
  const asked = loadToken(account)?.signedInAt;
  const me = await apiFor(ch, 'publish').myChannel().catch((e: Error) => { throw new HttpError(502, e.message); });
  const t = loadToken(account);
  if (t && t.signedInAt === asked) saveToken(account, {...t, ...tokenFields(me)}); // not over a sign-in or sign-out made meanwhile
  return me;
};

/** Forgets the sign-in on this computer. Not revoked at Google: another studio channel may use the same Google account. */
export const signOutYoutube = (ch: Channel) => deleteToken(accountFor(ch));
