/**
 * Comment translation for the studio's YouTube comments, on request only: the owner clicks Translate on a comment or
 * on a reply. The owner reads English, Telugu and Hindi, so the button is hidden on text written in Telugu or
 * Devanagari script; Latin text keeps it (it may be Spanish, or Telugu typed in English letters). Claude names the
 * language and gives the English; answers are kept per comment (id + text), so a second click costs nothing.
 */
import {createHash} from 'node:crypto';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname} from 'node:path';

export type Translation = {lang: string; name: string; english: string};
type Cache = Record<string, Translation>;

const key = (id: string, text: string) => `${id}:${createHash('sha1').update(text).digest('hex').slice(0, 10)}`;
const loadCache = (file: string): Cache => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return {}; } };
const saveCache = (file: string, c: Cache) => { mkdirSync(dirname(file), {recursive: true}); writeFileSync(file, `${JSON.stringify(c)}\n`); };

export {ownerReads} from './lang';

/** Pulls the first JSON object out of a model answer (it may come in a code fence). */
export const parseJson = (s: string): any => { try { return JSON.parse(s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1)); } catch { return undefined; } };
export const cleanAnswer = (s: string) => s.trim().replace(/^"|"$/g, '').slice(0, 9000);

export const translatePrompt = (text: string) =>
  `Translate this YouTube comment into natural English for the channel owner. Keep the tone, the meaning of slang, and emoji; ` +
  `add nothing. Also name its language: an ISO 639-1 code and a short English name. Text written in English letters but in ` +
  `another language's words (Telugu or Hindi typed in English letters, for example) is that language: name it like ` +
  `"Telugu in English letters".\nAnswer with JSON only: {"lang": "es", "name": "Spanish", "english": "..."}\n\nComment:\n${text}`;

export const translateComment = async (o: {id: string; text: string; cacheFile: string; claude: (prompt: string) => Promise<string>}): Promise<Translation> => {
  const cache = loadCache(o.cacheFile);
  const k = key(o.id, o.text);
  if (cache[k]) return cache[k];
  const g = parseJson(await o.claude(translatePrompt(o.text.slice(0, 3000))));
  if (!g || typeof g.english !== 'string' || !g.english.trim()) throw new Error('Claude did not return a translation: try again');
  const t: Translation = {lang: String(g.lang ?? 'und').toLowerCase().slice(0, 8), name: String(g.name ?? 'Unknown').slice(0, 60), english: g.english.trim().slice(0, 4000)};
  saveCache(o.cacheFile, {...cache, [k]: t});
  return t;
};

export const meaningPrompt = (text: string) =>
  `Translate this YouTube reply into plain English so the channel owner knows exactly what it says before sending it. ` +
  `Keep the tone; do not add or soften anything. If it is already English, return it unchanged. Answer with the English text only.\n\nReply:\n${text}`;

export const toLanguagePrompt = (text: string, comment: string) =>
  `The channel owner wrote this YouTube reply in English. Rewrite it in the language and script of the comment it answers ` +
  `(if the commenter typed Telugu or Hindi in English letters, do the same), as a native speaker would: natural, warm, same ` +
  `meaning, nothing added. If the comment is in English, return the reply unchanged.\nComment:\n${comment}\n\n` +
  `Reply in English:\n${text}\n\nAnswer with the rewritten reply only.`;
