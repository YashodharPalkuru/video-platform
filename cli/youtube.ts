/**
 * vp youtube login [--for publish|analytics|all]   sign in with your own Google OAuth client (browser, loopback)
 * vp youtube status                                which account, channel and scopes are saved for this channel
 * vp youtube logout [--revoke]                       delete the saved token (and revoke it at Google)
 * vp youtube dub <slug> --lang <l>                  the <l> render's sound as a WAV, ready for YouTube Studio's
 *                                                   Languages > Add audio track (no API can add audio tracks)
 * Client JSON: ~/.config/video-platform/youtube/client_secret.json (or YOUTUBE_CLIENT_SECRET_FILE). Tokens: .../tokens/<account>.json.
 * Setup: docs/youtube.md.
 */
import {spawn, spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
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
} else if (cmd === 'dub') {
  const slug = rest[0]; const lang = arg('lang');
  if (!slug || !/^[a-z0-9][a-z0-9-]*$/.test(slug) || !lang || !ch.languages.includes(lang)) { console.error(`usage: vp youtube dub <slug> --lang <${ch.languages.join('|')}>`); process.exit(2); }
  const render = join(ch.paths.out, slug, lang, `${slug}-${lang}.mp4`);
  if (!existsSync(render)) { console.error(`no render at ${render}: build the ${lang} video first`); process.exit(1); }
  const out = join(ch.paths.out, slug, lang, `${slug}-${lang}.dub.wav`);
  // Same length as the main video by construction (same visuals, only the voice differs), 48 kHz stereo PCM.
  const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', render, '-vn', '-ac', '2', '-ar', '48000', '-c:a', 'pcm_s16le', out], {stdio: 'inherit'});
  if (r.status !== 0) { console.error('ffmpeg failed'); process.exit(1); }
  console.log(`${out}\nIn YouTube Studio: the video > Languages > ${lang} > Add audio track, then pick this file.`);
} else {
  console.error('usage: vp youtube login [--for publish|analytics|all] | status | logout [--revoke] | dub <slug> --lang <l>');
  process.exit(2);
}
