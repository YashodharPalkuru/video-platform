/**
 * How a script in an Indian language is written for the voice, and which voice model can read it. One place for both,
 * so the studio's estimate, the voice command and the checks agree. Words only, browser-safe.
 */
import {isTelugu} from './timing';

export type VoiceModel = {model: string; lang?: string};
const DEFAULT_MODEL = 'eleven_multilingual_v2';
/** Multilingual v2 has no Telugu (elevenlabs.io/docs/overview/models); v4 reads it, with English words inside it. */
const TELUGU: VoiceModel = {model: 'eleven_v4', lang: 'te'};

/** The model and language for these words: what the video (video.json) or the command asks for, else one that reads the script. */
export const voiceModelFor = (text: string, asked: Partial<VoiceModel> = {}): VoiceModel => {
  const own = isTelugu(text) ? TELUGU : undefined;
  return {model: asked.model ?? own?.model ?? DEFAULT_MODEL, lang: asked.lang ?? own?.lang};
};
/** Why a model must not be paid to read these words, or undefined. */
export const unreadable = (text: string, model: string): string | undefined =>
  isTelugu(text) && /^eleven_(multilingual|flash|turbo|monolingual)/.test(model) ? `${model} cannot read Telugu: use ${TELUGU.model} (leave the model out and it is picked by itself)` : undefined;

/**
 * Technical words students say in English, as they look when written in Telugu letters. In a script they stay in English
 * letters: the captions read as students write, and the same line goes to the voice. Only words with no Telugu meaning.
 */
const IN_TELUGU_LETTERS: Record<string, string> = {
  'స్పీడ్': 'speed', 'స్పీడోమీటర్': 'speedometer', 'టైమ్': 'time', 'టైం': 'time', 'డిస్టెన్స్': 'distance', 'ఫార్ములా': 'formula', 'సెకండ్': 'second', 'సెకండ్స్': 'seconds',
  'మీటర్స్': 'metres', 'కిలోమీటర్స్': 'kilometres', 'జీరో': 'zero', 'గ్రాఫ్': 'graph', 'సర్కిల్': 'circle', 'యాంగిల్': 'angle', 'ట్రయాంగిల్': 'triangle', 'స్క్వేర్': 'square', 'ఏరియా': 'area',
  'వాల్యూమ్': 'volume', 'సైన్': 'sine', 'కొసైన్': 'cosine', 'మ్యాట్రిక్స్': 'matrix', 'మాట్రిక్స్': 'matrix', 'వెక్టర్': 'vector', 'ఫంక్షన్': 'function', 'ఈక్వేషన్': 'equation', 'స్లోప్': 'slope',
  'డెరివేటివ్': 'derivative', 'డిఫరెన్షియేషన్': 'differentiation', 'ఇంటిగ్రేషన్': 'integration', 'ఇంటిగ్రల్': 'integral', 'లిమిట్': 'limit', 'ప్రాబబిలిటీ': 'probability',
  'వోల్టేజ్': 'voltage', 'కరెంట్': 'current', 'సర్క్యూట్': 'circuit', 'బ్యాటరీ': 'battery', 'ఇంజిన్': 'engine', 'ఫ్రీక్వెన్సీ': 'frequency', 'సిగ్నల్': 'signal', 'డేటా': 'data', 'అల్గారిథమ్': 'algorithm',
};
/** Telugu endings that join onto a word: స్పీడ్ని, టైమ్లో. */
const ENDINGS = ['', 'లో', 'ని', 'కి', 'తో', 'గా', 'ల'];
const KNOWN = new Map(Object.entries(IN_TELUGU_LETTERS).flatMap(([t, e]) => ENDINGS.map((x) => [t + x, {word: t, english: e}] as const)));
/** Technical English words this text spells in Telugu letters, once each. */
export const teluguSpelt = (text: string): {said: string; english: string}[] => {
  const out = new Map<string, {said: string; english: string}>();
  for (const w of text.normalize('NFC').replace(/[\u200B-\u200D]/g, '').match(/[\u0C00-\u0C7F]+/g) ?? []) { const k = KNOWN.get(w); if (k && !out.has(k.english)) out.set(k.english, {said: k.word, english: k.english}); }
  return [...out.values()];
};
