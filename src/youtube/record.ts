/**
 * What has been sent to YouTube for a video: videos/<slug>/publish/youtube.json (commit it; it holds no secrets).
 * `vp publish` reads it to never upload the same file twice, to resume a broken upload, and to run only the steps
 * still missing. `vp analytics` reads the video ids from it.
 */
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname} from 'node:path';
import {z} from 'zod';

export const UploadRecord = z.object({
  /** sha256 of the uploaded file: a different file needs --new-upload (a second video), never a silent re-upload. */
  sha256: z.string(),
  file: z.string(),
  bytes: z.number().int(),
  channelId: z.string().optional(),
  /** Resumable session URL while the upload is unfinished. */
  session: z.string().optional(),
  sessionStartedAt: z.string().optional(),
  videoId: z.string().optional(),
  privacy: z.enum(['private', 'unlisted']),
  publishAt: z.string().optional(),
  uploadedAt: z.string().optional(),
  thumbnail: z.object({file: z.string(), sha256: z.string(), at: z.string()}).optional(),
  captions: z.record(z.string(), z.object({id: z.string(), file: z.string(), sha256: z.string(), at: z.string()})).default({}),
  playlists: z.record(z.string(), z.object({itemId: z.string(), at: z.string()})).default({}),
});
export type UploadRecord = z.infer<typeof UploadRecord>;

export const PublishRecord = z.object({
  version: z.literal(1),
  /** One entry per language upload. `previous` keeps superseded uploads (after --new-upload). */
  uploads: z.record(z.string(), UploadRecord).default({}),
  previous: z.array(UploadRecord.extend({lang: z.string()})).default([]),
});
export type PublishRecord = z.infer<typeof PublishRecord>;

export const readRecord = (file: string): PublishRecord =>
  existsSync(file) ? PublishRecord.parse(JSON.parse(readFileSync(file, 'utf8'))) : {version: 1, uploads: {}, previous: []};

export const writeRecord = (file: string, r: PublishRecord) => {
  mkdirSync(dirname(file), {recursive: true});
  writeFileSync(file, JSON.stringify(r, null, 2) + '\n');
};

export const videoUrl = (id: string) => `https://youtu.be/${id}`;
export const studioUrl = (id: string) => `https://studio.youtube.com/video/${id}/edit`;
