/** What the studio does by itself on a timer. */
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {archiveNote, planArchive} from '../../src/archive/archive';
import {scout as scoutIdeas} from '../../src/ideas/scout';
import {listVideos, loadChannelAt} from '../../src/studio/channels';
import {readConfig as readStudioConfig} from '../../src/studio/workspaces';
import {LAUNCHER_ENV} from '../studio-launcher';
import {claudeRun} from './agents';
import {tools} from './jobs';
import {chat} from './lead';
import {bench} from './plugins';
import {notifier, waitingNow} from './notify';
import {archiveJob} from './storage';
import {videoSummary} from './video';
import {channels, PLATFORM} from './workspace';

// A video that starts to wait for the owner is told to their devices (Settings > Phones and talking turns that on).
let telling = false;
setInterval(() => void (async () => {
  if (telling) return;
  telling = true;
  try { await notifier.tick(waitingNow()); } catch (e) { console.log(`  notifications: ${(e as Error).message}`); } finally { telling = false; }
})(), 6000).unref();

// Published videos go to the drive by themselves when that is switched on (one at a time, every 15 minutes).
setInterval(() => {
  const a = readStudioConfig().archive;
  if (!a?.auto || !existsSync(a.dir)) return;
  for (const c of channels()) {
    try {
      const ch = loadChannelAt(c.root);
      for (const slug of listVideos(c.root, ch)) {
        if (archiveNote(c.root, ch.paths.videos, slug) || !videoSummary(c.id, c.root, ch, slug).published) continue;
        if (planArchive(c.root, {videos: ch.paths.videos, out: ch.paths.out}, slug).moveBytes < 100e6) continue;
        try { archiveJob(c.id, c.root, ch, slug, false); return; } catch { /* busy: next time */ }
      }
    } catch { /* a broken channel */ }
  }
}, 15 * 60e3).unref();

setInterval(() => void (async () => {
  if (chat.busyAny() || tools.active) return;
  for (const c of channels()) { try { if (await bench.night({channel: c.id, root: c.root, ch: loadChannelAt(c.root)})) return; } catch { /* a broken channel or no sign-in: the next turn */ } }
})(), 20 * 60e3).unref();

// Viewer numbers for the next hook and story (read-only, YouTube's own quota): a few looks per video, see `vp analytics --due`.
// A channel without uploads or a YouTube sign-in ends at once and changes nothing.
const viewerNumbers = async () => {
  for (const c of channels()) await new Promise<void>((done) => {
    const kid = spawn(process.execPath, [join(PLATFORM, 'cli', 'vp.mjs'), '--channel', c.root, 'analytics', '--all', '--due'], {stdio: 'ignore'});
    kid.on('close', () => done()); kid.on('error', () => done());
  });
};
setTimeout(() => void viewerNumbers(), 5 * 60e3).unref();
setInterval(() => void viewerNumbers(), 12 * 3600e3).unref();

// The idea scout's run times (channel.yaml ideas.times, default 8:00 once a day). Under the always-on launcher, the
// launcher keeps this timer (it runs while the studio is stopped too); a studio started on its own keeps it here.
if (!process.env[LAUNCHER_ENV]) {
  const tick = async () => {
    for (const c of channels()) {
      try { const ch = loadChannelAt(c.root); await scoutIdeas(c.root, ch, claudeRun(c.root), {ifDue: true, by: 'schedule'}); } catch { /* not signed in or a broken channel: next tick */ }
    }
  };
  setTimeout(() => void tick(), 60e3).unref();
  setInterval(() => void tick(), 10 * 60e3).unref();
}
