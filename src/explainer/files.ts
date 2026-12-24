/**
 * Where an explainer video keeps its work (paths relative to the channel root). The files are the memory: a new
 * Claude session, or a person, picks the video up from them. Browser-safe.
 */
export const explainerFiles = (videos: string, out: string, slug: string, lang = 'en') => {
  const v = `${videos}/${slug}`;
  return {
    dir: v, host: `${v}/host.json`,
    brief: `${v}/brief.md`, facts: `${v}/facts.md`, hook: `${v}/hook.md`, story: `${v}/story.md`, shots: `${v}/shots.json`,
    look: `${v}/look.json`, overlays: `${v}/overlays.py`, images: `${v}/images`, prompts: `${v}/images/prompts.tsv`,
    voice: `${v}/voice/voice.mp3`, alignment: `${v}/voice/alignment.json`, times: `${v}/voice/shot-times.json`, voiceJson: `${v}/voice/voice.json`, /** A sung video: the notes its voice sings (vp explainer sing). */ notes: `${v}/voice/notes.json`, beatCuts: `${v}/voice/beat-cuts.json`,
    picks: `${v}/picks.json`, checked: `${v}/checked.json`, scenesMade: `${v}/scenes/made.json`, imagesMade: `${v}/images/made.json`, pack: `${v}/publish/pack.md`, thumbnail: `${v}/publish/thumbnail.png`, record: `${v}/publish/youtube.json`,
    cuts: `${v}/shorts/cuts.json`, music: `${v}/music.json`, auditLoop: `${v}/audit/loop.json`, format: `${v}/format.json`, formatRules: `${v}/format.md`, style: `${v}/style.json`, styleRules: `${v}/style.md`,
    video: `${out}/${slug}/${lang}/${slug}-${lang}.mp4`, draft: `${out}/${slug}/${lang}/${slug}-${lang}-draft.mp4`,
    /** Each shot as it was last drawn: a build draws only the ones that changed. Safe to delete. */
    drawn: (kind: 'final' | 'draft') => `${out}/${slug}/${lang}/drawn/${kind}`,
    /** The first half minute, before the rest is made. */
    opening: `${out}/${slug}/${lang}/${slug}-${lang}-opening.mp4`,
    qa: `${out}/${slug}/${lang}/qa.json`,
    captions: `${out}/${slug}/${lang}/${slug}-${lang}.srt`, sheet: `${out}/${slug}/${lang}/sheet.png`, previews: `${out}/${slug}/${lang}/previews`,
    /** The video each audit round looked at (kept so the loops can be compared). */
    auditVideo: (round: number) => `${out}/${slug}/${lang}/audit/round-${round}.mp4`,
    /** A Short with its own script: its voice. */
    shortVoice: (id: string) => `${v}/shorts/${id}/voice.mp3`, shortAlignment: (id: string) => `${v}/shorts/${id}/alignment.json`, shortVoiceJson: (id: string) => `${v}/shorts/${id}/voice.json`,
    short: (id: string) => `${out}/${slug}/shorts/${slug}-short-${id}.mp4`,
  };
};
export type ExplainerFiles = ReturnType<typeof explainerFiles>;
