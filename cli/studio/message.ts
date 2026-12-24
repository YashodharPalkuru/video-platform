/** What the owner sends with a message: the words, and the files that waited for it. */
import {join} from 'node:path';
import type {Channel} from '../../src/schema/channel';
import type {ChatFile} from '../../src/studio/api-types';
import {attach, giveBack} from '../../src/studio/uploads';
import {type Ctx, MAX_TEXT} from '../studio-chat';
import {HttpError} from './http';

export const uploadsDir = (root: string, ch: Channel) => join(root, ch.paths.out, 'studio', 'uploads');

/** The owner's words, never cut without telling them. */
export const message = (text: unknown) => {
  const t = String(text ?? '').trim();
  if (t.length > MAX_TEXT) throw new HttpError(413, `the message is ${t.length.toLocaleString('en-US')} characters, and ${MAX_TEXT.toLocaleString('en-US')} fit: attach the long part as a text file`);
  return t;
};
/** Moves the files of this message into its video, then sends it. When it cannot go, the files wait again for the next try. */
export const withAttached = <T>(c: Ctx, asked: unknown, go: (files: ChatFile[]) => T): T => {
  const ids = Array.isArray(asked) ? asked.map(String) : [], dir = uploadsDir(c.root, c.ch), vdir = join(c.root, c.ch.paths.videos, c.slug);
  let files: ChatFile[];
  try { files = attach(dir, ids, vdir); } catch (e) { throw new HttpError((e as {code?: unknown}).code === 400 ? 400 : 500, (e as Error).message); }
  try { return go(files); } catch (e) { giveBack(dir, ids, vdir, files); throw e; }
};
