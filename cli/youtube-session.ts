/** Shared by vp publish / analytics / youtube: which token profile, and an API client that refreshes it. */
import {YouTubeApi} from '../src/youtube/api';
import {loadClient, tokenSource, type Purpose} from '../src/youtube/auth';
import type {Channel} from '../src/schema/channel';

/** Token profile for this channel: channel.yaml youtube.account, else the handle or name made file-safe. */
export const accountFor = (ch: Channel) => ch.youtube.account ?? (ch.handle ?? ch.name).replace(/^@/, '').toLowerCase().replace(/[^\w.-]+/g, '-');

export const apiFor = (ch: Channel, purpose: Purpose, f: typeof fetch = fetch) => new YouTubeApi(f, tokenSource(f, loadClient(), accountFor(ch), purpose));
