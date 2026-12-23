/** Making a channel: a draft from the owner's words, then the channel itself. */
import {spawnSync} from 'node:child_process';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {basename, join} from 'node:path';
import {ChannelAnswers, platformPins, renderChannel, suggestedDir, writeChannel} from '../../../src/scaffold/channel';
import {importChannel} from '../../../src/store/import';
import {keys} from '../../../src/store/model';
import type {NewChannel} from '../../../src/studio/api-types';
import {loadChannelAt} from '../../../src/studio/channels';
import {channelDraftPrompt, claudeOnce, jsonFrom, toDraft} from '../../../src/studio/onboard';
import {claudeRun} from '../agents';
import {withSection} from '../channel-text';
import {HttpError, readBody, send} from '../http';
import {addChannel, channels, PLATFORM, SYNC, WS_DIR} from '../workspace';
import type {Request, Route} from './table';

export const newChannelRoutes: Route<Request>[] = [
  {path: 'channel-draft', handle: async ({req, res}) => {
    // New channel from the owner's own words: Claude drafts name, audience and instructions; nothing is written yet.
    if (req.method === 'POST') {
      const b = await readBody(req);
      const brief = typeof b.brief === 'string' ? b.brief.trim() : '';
      if (brief.length < 20) throw new HttpError(400, 'say a little more about the channel (a few sentences)');
      const text = await claudeOnce(claudeRun(), channelDraftPrompt(brief), WS_DIR).catch((e) => { throw new HttpError(502, (e as Error).message); });
      try { return send(res, 200, {draft: toDraft(jsonFrom(text))}); } catch (e) { throw new HttpError(502, `Claude's draft could not be read: ${(e as Error).message}`); }
    }
    return false;
  }},
];

/** POST /api/channels: writes the channel, puts it in git or in the store, and lists it in the workspace. */
export const createChannel = async ({req, res}: Request) => {
  const b = (await readBody(req)) as NewChannel;
  const a = ChannelAnswers.safeParse(Object.fromEntries(Object.entries({...b, folder: undefined, instructions: undefined, country: b.country?.toUpperCase()}).filter(([, v]) => v !== undefined && v !== '')));
  if (!a.success) throw new HttpError(400, a.error.issues.map((i) => `${i.path.join('.') || 'answers'}: ${i.message}`).join('; '));
  let folder = (b.folder?.trim() || suggestedDir(a.data)).replace(/[^\w.-]/g, '-');
  // A suggested name that is taken (two names with no Latin letters both suggest "channel") gets a number.
  const same = channels().find((c) => { try { return loadChannelAt(c.root).name === a.data.name; } catch { return false; } });
  if (same) throw new HttpError(409, `${a.data.name} is already a channel here (${same.id})`);
  // On the store a channel lives in its cache folder (no repo); otherwise it is a folder of the workspace.
  const home = (f: string) => SYNC ? SYNC.root(f) : join(WS_DIR, f);
  if (!b.folder?.trim()) for (let n = 2, base = folder; existsSync(home(folder)); n++) folder = `${base}-${n}`;
  if (!/^[\w][\w.-]*$/.test(folder)) throw new HttpError(400, 'folder: letters, digits, dot, dash');
  const dir = home(folder);
  if (channels().some((c) => c.root === dir)) throw new HttpError(409, `${folder} is already a channel here`);
  if (SYNC && await SYNC.stores.docs.get(keys.channel(folder).pk, keys.channel(folder).sk)) throw new HttpError(409, `${folder} is already a channel in the store: add it to workspace.yaml instead`);
  try { writeChannel(dir, renderChannel(a.data, PLATFORM)); } catch (e) { throw new HttpError(409, (e as Error).message); }
  if (b.instructions?.trim()) writeFileSync(join(dir, 'CLAUDE.md'), withSection(readFileSync(join(dir, 'CLAUDE.md'), 'utf8'), b.instructions));
  // The owner's own words stay with the channel: a later rewrite of the instructions starts from them.
  if (typeof b.brief === 'string' && b.brief.trim()) writeFileSync(join(dir, 'brief.md'), `# What the owner said about this channel\n\n${b.brief.trim().slice(0, 20000)}\n`);
  // On the store there is no git: the store keeps every version. Without it the channel starts as a repo.
  const g = (...x: string[]) => spawnSync('git', x, {cwd: dir, stdio: 'ignore'}).status === 0;
  const git = !SYNC && g('init', '-q') && g('add', '-A') && g('commit', '-q', '-m', `New channel: ${a.data.name} (video-platform ${platformPins(PLATFORM).vp_version})`);
  // On the store: the new channel goes into the store and the studio works on its cache folder, like the others.
  if (SYNC) {
    try { await importChannel({repo: dir, ch: folder, stores: SYNC.stores}); await SYNC.prepare([folder]); } catch (e) { throw new HttpError(500, `channel made in ${dir}, but not put in the store: ${(e as Error).message}`); }
  }
  addChannel(folder);
  return send(res, 200, {ok: true, id: basename(dir), dir, git});
};
