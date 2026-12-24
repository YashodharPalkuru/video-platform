/** Tells the owner's devices when a video waits for them (src/studio/notify.ts decides what and when). */
import {createHash} from 'node:crypto';
import {listVideos, loadChannelAt} from '../../src/studio/channels';
import {Notifier, notifyFile, type Send, type Waiting} from '../../src/studio/notify';
import {videoSummary} from './video';
import {channels, WS_DIR} from './workspace';

/** Who the push services may write to about these pushes; they refuse localhost. No one's own address goes out. */
const SUBJECT = 'mailto:vp-studio@example.com';
const send: Send = async (sub, push, keys) => {
  const webpush = await import('web-push');
  // topic: a newer message about the same video replaces one the phone has not fetched yet.
  return webpush.sendNotification(sub, JSON.stringify(push), {TTL: 12 * 3600, urgency: 'high', timeout: 15_000,
    topic: createHash('sha256').update(push.tag).digest('base64url').slice(0, 32), vapidDetails: {subject: SUBJECT, ...keys}});
};
export const notifier = new Notifier({file: notifyFile(WS_DIR), send, makeKeys: async () => (await import('web-push')).generateVAPIDKeys()});

/** Every video of every channel that waits for the owner. */
export const waitingNow = (): Waiting[] => channels().flatMap((c) => {
  try {
    const ch = loadChannelAt(c.root);
    return listVideos(c.root, ch).flatMap((slug) => {
      const v = videoSummary(c.id, c.root, ch, slug);
      return v.need && !v.dropped ? [{channel: c.id, slug, title: v.title, need: v.need}] : [];
    });
  } catch { return []; /* a broken channel */ }
});
