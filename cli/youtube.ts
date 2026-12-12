/**
 * vp youtube login [--for publish|analytics|all]   sign in with your own Google OAuth client (browser, loopback)
 * vp youtube status                                which account, channel and scopes are saved for this channel
 * vp youtube logout [--revoke]                       delete the saved token (and revoke it at Google)
 * Client JSON: ~/.config/video-platform/youtube/client_secret.json (or YOUTUBE_CLIENT_SECRET_FILE). Tokens: .../tokens/<account>.json.
 * Setup: docs/youtube.md.
 */
import {spawn} from 'node:child_process';
import {loadChannel} from './channel';
import {accountFor} from './youtube-session';
import {SCOPES, clientFile, deleteToken, hasScopes, loadClient, loadToken, loopbackLogin, revoke, saveToken, tokenFile, type Purpose} from '../src/youtube/auth';
import {YouTubeApi} from '../src/youtube/api';

const [cmd, ...rest] = process.argv.slice(2);
const arg = (k: string) => { const i = rest.indexOf(`--${k}`); return i >= 0 ? rest[i + 1] : undefined; };
const ch = loadChannel();
const account = accountFor(ch);

const openBrowser = (url: string) => {
  const bin = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open';
  try { spawn(bin, [url], {stdio: 'ignore', detached: true}).on('error', () => {}).unref(); } catch { /* the URL is printed anyway */ }
};

if (cmd === 'login') {
  const forArg = (arg('for') ?? 'all') as Purpose | 'all';
  if (!['publish', 'analytics', 'all'].includes(forArg)) { console.error('--for publish|analytics|all'); process.exit(2); }
  const scopes = forArg === 'all' ? [...SCOPES.publish, ...SCOPES.analytics] : [...SCOPES[forArg]];
  const client = loadClient();
  console.log(`Signing in "${account}" for ${forArg}. Pick the Google account that owns ${ch.name}'s YouTube channel.`);
  const t = await loopbackLogin(fetch, client, scopes, (url) => { console.log(`\nOpen this link if the browser does not open:\n${url}\n`); openBrowser(url); });
  const me = await new YouTubeApi(fetch, async () => t.accessToken).myChannel();
  if (ch.youtube.channelId && me.id !== ch.youtube.channelId) {
    console.error(`That account's channel is "${me.title}" (${me.id}), not channel.yaml youtube.channelId ${ch.youtube.channelId}. Nothing saved.`);
    await revoke(fetch, t).catch(() => {});
    process.exit(1);
  }
  saveToken(account, {...t, channelId: me.id, channelTitle: me.title});
  console.log(`signed in: ${me.title} (${me.id}) -> ${tokenFile(account)}${ch.youtube.channelId ? '' : `\nadd to channel.yaml:\n  youtube:\n    channelId: ${me.id}`}`);
} else if (cmd === 'status') {
  const t = loadToken(account);
  let client = 'missing';
  try { loadClient(); client = clientFile(); } catch { /* reported below */ }
  console.log(`account   ${account}\nclient    ${client}${client === 'missing' ? ` (expected ${clientFile()})` : ''}\ntoken     ${t ? tokenFile(account) : 'not signed in (vp youtube login)'}`);
  if (t) {
    console.log(`channel   ${t.channelTitle ?? '?'} (${t.channelId ?? '?'})${ch.youtube.channelId && t.channelId !== ch.youtube.channelId ? '  ≠ channel.yaml youtube.channelId!' : ''}`);
    for (const p of Object.keys(SCOPES) as Purpose[]) console.log(`${p.padEnd(10)}${hasScopes(t, SCOPES[p]) ? 'yes' : `no (vp youtube login --for ${p})`}`);
  }
} else if (cmd === 'logout') {
  const t = loadToken(account);
  if (t && rest.includes('--revoke')) await revoke(fetch, t).catch((e) => console.error(`revoke failed: ${e.message}`));
  deleteToken(account);
  console.log(t ? `signed out "${account}"${rest.includes('--revoke') ? ' and revoked the token' : ''}` : 'not signed in');
} else {
  console.error('usage: vp youtube login [--for publish|analytics|all] | status | logout [--revoke]');
  process.exit(2);
}
