/**
 * Runs a publish plan against YouTube. Every finished step is written to youtube.json at once, so a crash or a
 * quota error loses nothing: the next run resumes the upload session and does only the missing steps.
 */
import {statSync} from 'node:fs';
import type {Channel} from '../schema/channel';
import type {UploadProgress, YouTubeApi} from './api';
import type {PublishPlan} from './plan';
import {readRecord, writeRecord, type UploadRecord} from './record';

export type PublishResult = {videoId: string; done: string[]; skipped: string[]};

export const executePlan = async (plan: PublishPlan, api: YouTubeApi, ch: Channel, log: (s: string) => void = () => {}, onProgress?: UploadProgress): Promise<PublishResult> => {
  if (plan.blockers.length) throw new Error(`not publishing: ${plan.blockers.length} blocker(s)`);
  if (!plan.video || !plan.files.video || !plan.sha256.video) throw new Error('plan has no video');
  const now = () => new Date().toISOString();
  const rec = readRecord(plan.files.record);
  const save = (u: UploadRecord) => { rec.uploads[plan.lang] = u; writeRecord(plan.files.record, rec); };

  // Right account? Checked before any write.
  const me = await api.myChannel();
  if (ch.youtube.channelId && me.id !== ch.youtube.channelId) throw new Error(`signed in to "${me.title}" (${me.id}), but channel.yaml youtube.channelId is ${ch.youtube.channelId}. Sign in with the right account: vp youtube login`);
  if (!ch.youtube.channelId) log(`signed in as "${me.title}" (${me.id}); add youtube.channelId: ${me.id} to channel.yaml to lock it`);

  let u: UploadRecord;
  const prev = rec.uploads[plan.lang];
  const resume = prev && prev.sha256 === plan.sha256.video && !(plan.newUpload && prev.videoId);
  if (resume) u = prev;
  else {
    if (prev?.videoId) rec.previous.push({...prev, lang: plan.lang});
    u = {sha256: plan.sha256.video, file: plan.files.video, bytes: statSync(plan.files.video).size, channelId: me.id, privacy: plan.video.status.privacyStatus === 'public' ? 'private' : plan.video.status.privacyStatus, publishAt: plan.video.status.publishAt, captions: {}, playlists: {}};
  }
  const done: string[] = []; const skipped: string[] = [];

  if (!u.videoId) {
    // A session older than 6 days may have expired; start a new one (YouTube keeps them about a week).
    const stale = u.sessionStartedAt && Date.now() - Date.parse(u.sessionStartedAt) > 6 * 86400_000;
    if (!u.session || stale) {
      u.session = await api.startUpload(plan.video, u.bytes, {notifySubscribers: plan.notifySubscribers});
      u.sessionStartedAt = now();
      save(u);
      log(`upload session started (${(u.bytes / 1e6).toFixed(1)} MB)`);
    } else log('resuming the unfinished upload');
    u.videoId = await api.uploadFile(u.session, plan.files.video, onProgress);
    u.uploadedAt = now(); delete u.session; delete u.sessionStartedAt;
    save(u); done.push('upload');
    log(`uploaded ${u.videoId} as ${u.privacy}`);
  } else skipped.push('upload');

  const vid = u.videoId;
  const step = async (id: string, run: boolean, fn: () => Promise<void>) => {
    if (!run) { skipped.push(id); return; }
    try { await fn(); save(u); done.push(id); }
    catch (e) { save(u); throw new Error(`${id} failed after the upload (video ${vid} is safe; run vp publish again to retry the rest): ${(e as Error).message}`); }
  };
  const {thumbnail, captions} = plan.files;
  await step('thumbnail', !!thumbnail && u.thumbnail?.sha256 !== plan.sha256.thumbnail, async () => {
    await api.setThumbnail(vid, thumbnail!); u.thumbnail = {file: thumbnail!, sha256: plan.sha256.thumbnail!, at: now()}; log('thumbnail set');
  });
  await step('captions', !!captions && u.captions[plan.lang]?.sha256 !== plan.sha256.captions, async () => {
    const id = await api.insertCaption(vid, plan.lang, plan.lang, captions!); u.captions[plan.lang] = {id, file: captions!, sha256: plan.sha256.captions!, at: now()}; log(`captions uploaded (${plan.lang})`);
  });
  await step('playlist', !!plan.playlist && !u.playlists[plan.playlist], async () => {
    const itemId = await api.addToPlaylist(plan.playlist!, vid); u.playlists[plan.playlist!] = {itemId, at: now()}; log(`added to playlist ${plan.playlist}`);
  });
  return {videoId: vid, done, skipped};
};
