/** One spoken word with times in seconds, relative to the start of the scene's audio file. */
export type WordTime = {text: string; start: number; end: number};

export type SceneVoice = {
  /** Path under public/, e.g. "voice/en/hook.wav". */
  file: string;
  durationSec: number;
  words: WordTime[];
  /** Marker name -> seconds into the audio (start of the word after the marker). */
  markers: Record<string, number>;
  /** "provider" = timestamps from the TTS engine; "estimated" = proportional guess. */
  timing: 'provider' | 'aligned' | 'anchored' | 'estimated';
};

export type VoiceManifest = {
  lang: string;
  provider: string;
  voice: string;
  createdAt: string;
  scenes: Record<string, SceneVoice>;
};
