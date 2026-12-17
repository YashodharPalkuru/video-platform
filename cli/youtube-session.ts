/** Shared by vp publish / analytics / youtube and the studio: which token profile, and an API client that refreshes it. */
import {YouTubeApi} from '../src/youtube/api';
import {loadClient, tokenSource, type Purpose} from '../src/youtube/auth';
import {spend} from '../src/youtube/quota';
import type {Channel} from '../src/schema/channel';

/** Token profile for this channel: channel.yaml youtube.account, else the handle or name made file-safe. */
export const accountFor = (ch: Channel) => ch.youtube.account ?? (ch.handle ?? ch.name).replace(/^@/, '').toLowerCase().replace(/[^\w.-]+/g, '-');

/** Every priced call is counted in the account's quota file (src/youtube/quota.ts), so the studio can show what is left. */
export const apiFor = (ch: Channel, purpose: Purpose, f: typeof fetch = fetch) =>
  new YouTubeApi(f, tokenSource(f, loadClient(), accountFor(ch), purpose), 1000, (m) => spend(accountFor(ch), m));
