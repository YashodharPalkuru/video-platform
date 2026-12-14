/**
 * The video workflow the studio app walks, topic to publish pack. Platform-wide and channel-agnostic: each step
 * names the skill (Claude) or vp command that makes it, the files it leaves in the channel repo, and what the
 * owner checks before approving it. Paths are templates relative to the channel root:
 *   {videos} {out} {public} channel.yaml paths · {slug} the video · {lang} each language the video ships
 * The last path segment may contain one "*" (e.g. frames/*.png). A list of paths means "first that exists".
 */
export type OutputKind = 'md' | 'json' | 'claims' | 'storyboard' | 'image' | 'audio' | 'video' | 'text' | 'watch';
export type OutputSpec = {label: string; path: string | string[]; kind: OutputKind; perLang?: boolean};
export type StepRunner = 'claude' | 'vp';
/**
 * Four stages group the steps (the studio's left column). Each stage ends at one checkpoint for the owner; steps in a
 * stage run as soon as what they need is approved, so some run side by side (Visuals with Thumbnail, a language's
 * voice while another is still being translated).
 */
export type StageId = 'plan' | 'write' | 'picture' | 'produce' | 'publish';
export const STAGES: {id: StageId; name: string; checkpoint: string}[] = [
  {id: 'plan', name: 'Plan', checkpoint: 'Approve the topic and the key facts'},
  {id: 'write', name: 'Write', checkpoint: 'Approve the script and its facts'},
  {id: 'picture', name: 'Picture', checkpoint: 'Approve the storyboard and a thumbnail'},
  {id: 'produce', name: 'Produce', checkpoint: 'Watch each language'},
  {id: 'publish', name: 'Publish', checkpoint: 'Upload privately, then make Shorts'},
];
export type StepDef = {
  id: string;
  name: string;
  runner: StepRunner;
  /** Skill from this repo's skills/ that does the step (runner claude). */
  skill?: string;
  /** vp arguments (runner vp); {slug} is replaced. The app adds --lang when one language is picked. */
  vp?: string[];
  /**
   * Runs with the studio's own vp, not the channel's pinned copy: the step relies on flags or files that come with
   * this studio version (checks, gates, the free draft voice; never paid voice or the render). Other vp steps keep the pin.
   */
  platformVp?: boolean;
  outputs: OutputSpec[];
  /** What the owner checks before approving. */
  gate: string;
  /** Skipped when the channel ships one language. */
  multiLangOnly?: boolean;
  /** Approving this step also runs this vp approval (voice credit gates in storyboard.json). */
  vpApprove?: 'script' | 'draft';
  stage: StageId;
  /** Steps that must be approved (or skipped) before this one can run. */
  needs: string[];
  /** Runs once per language (its own lane in Produce): voice, stills, render, check. */
  lane?: boolean;
  /** For a non-base language, a lane step also waits for this step (the translation). */
  laneNeeds?: string;
};

export const STEPS: StepDef[] = [
  {id: 'topic', stage: 'plan', needs: [], name: 'Topic', runner: 'claude', skill: 'video-topics', gate: 'Pick the topic and the angle',
    outputs: [{label: 'Brief', path: '{videos}/{slug}/brief.md', kind: 'md'}]},
  {id: 'research', stage: 'plan', needs: ['topic'], name: 'Research', runner: 'claude', skill: 'video-research', gate: 'Key numbers and sources look right',
    outputs: [{label: 'Research notes', path: '{videos}/{slug}/research.md', kind: 'md'}, {label: 'Claims sheet', path: '{videos}/{slug}/claims.json', kind: 'claims'}]},
  {id: 'script', stage: 'write', needs: ['research'], name: 'Script', runner: 'claude', skill: 'video-script', gate: 'Read it aloud: one question the viewer feels, one running example that returns, a payoff on it, no tangents; add your own view',
    outputs: [{label: 'Script', path: '{videos}/{slug}/script.md', kind: 'md'}, {label: 'Beat sheet', path: '{videos}/{slug}/beats.md', kind: 'md'}]},
  {id: 'claims', stage: 'write', needs: ['script'], name: 'Fact check', runner: 'vp', vp: ['check', '{slug}', '--script', '--report'], platformVp: true, gate: 'Every number in the script traces to a sourced claim; tick verified',
    outputs: [{label: 'Claims sheet', path: '{videos}/{slug}/claims.json', kind: 'claims'}, {label: 'Fact check', path: '{out}/{slug}/facts-script.json', kind: 'json'}]},
  {id: 'media', stage: 'picture', needs: ['script'], name: 'Media', runner: 'claude', skill: 'video-media', gate: 'The real images, screenshots and cutouts fit the story and are cleared to use',
    outputs: [
      {label: 'Shot list', path: '{videos}/{slug}/media/shots.json', kind: 'json'},
      {label: 'Media sheet', path: '{videos}/{slug}/media/sheet.png', kind: 'image'},
    ]},
  {id: 'voice', stage: 'picture', needs: ['script'], lane: true, laneNeeds: 'localize', name: 'Voice', runner: 'vp', vp: ['voice', '{slug}'], platformVp: true, gate: 'Listen to the free draft voice, scene by scene', vpApprove: 'draft',
    outputs: [{label: 'Voice manifest', path: '{public}/voice/{slug}/{lang}/manifest.json', kind: 'json', perLang: true}]},
  {id: 'visuals', stage: 'picture', needs: ['script', 'media', 'voice'], name: 'Visuals', runner: 'claude', skill: 'video-visuals', gate: 'Approve the style frames and the storyboard', vpApprove: 'script',
    outputs: [
      {label: 'Visual plan', path: '{videos}/{slug}/visuals/visual-plan.md', kind: 'md'},
      {label: 'Style frames', path: '{videos}/{slug}/visuals/frames/*.png', kind: 'image'},
      {label: 'Storyboard', path: '{videos}/{slug}/storyboard.json', kind: 'storyboard'},
    ]},
  {id: 'thumbnail', stage: 'picture', needs: ['script'], name: 'Thumbnail', runner: 'claude', skill: 'video-thumbnail', gate: 'Pick one title + thumbnail',
    outputs: [{label: 'Thumbnails', path: '{videos}/{slug}/thumbnails/*.png', kind: 'image'}]},
  {id: 'localize', stage: 'produce', needs: ['visuals'], name: 'Localize', runner: 'claude', skill: 'video-localize', gate: 'Native-speaker read of every language', multiLangOnly: true,
    outputs: [{label: 'Translation review', path: '{videos}/{slug}/localize/review.md', kind: 'md'}]},
  {id: 'stills', stage: 'produce', needs: ['voice', 'visuals'], lane: true, laneNeeds: 'localize', name: 'Stills', runner: 'vp', vp: ['stills', '{slug}'], platformVp: true, gate: 'Every scene reads at a glance',
    outputs: [{label: 'Contact sheet', path: '{out}/{slug}/{lang}/contact-sheet.png', kind: 'image', perLang: true}]},
  // A blind panel of Claude reviewers watches each section (vp watch-gate, docs/standard.md §13); failing sections go back to Visuals.
  {id: 'watch', stage: 'produce', needs: ['stills'], lane: true, laneNeeds: 'localize', name: 'Watch', runner: 'vp', vp: ['watch-gate', '{slug}'], platformVp: true, gate: 'Each section explains itself when watched',
    outputs: [{label: 'Watched review', path: '{out}/{slug}/{lang}/watch.json', kind: 'watch', perLang: true}]},
  {id: 'render', stage: 'produce', needs: ['voice', 'watch'], lane: true, laneNeeds: 'localize', name: 'Render', runner: 'vp', vp: ['render', '{slug}', '--draft'], platformVp: true, gate: 'Watch it end to end',
    outputs: [{label: 'Video', path: ['{out}/{slug}/{lang}/{slug}-{lang}.mp4', '{out}/{slug}/{lang}/{slug}-{lang}-draft.mp4'], kind: 'video', perLang: true},
      {label: 'Captions', path: '{out}/{slug}/{lang}/{slug}-{lang}.srt', kind: 'text', perLang: true}]},
  {id: 'check', stage: 'produce', needs: ['render'], lane: true, name: 'Check', runner: 'vp', vp: ['check', '{slug}', '--stage', 'voice'], platformVp: true, gate: 'Pacing, standard and fact checks pass',
    outputs: [{label: 'Standard scores', path: ['{out}/{slug}/{lang}/render.json', '{out}/{slug}/{lang}/render-draft.json'], kind: 'json', perLang: true}]},
  {id: 'publish', stage: 'publish', needs: ['voice'], name: 'Publish pack', runner: 'claude', skill: 'video-publish', gate: 'Copy into YouTube Studio yourself',
    outputs: [{label: 'Publish pack', path: ['{videos}/{slug}/publish/pack.md', '{videos}/{slug}/pack.md'], kind: 'md'}]},
];

export const stepById = (id: string) => STEPS.find((s) => s.id === id);
export const stepsOf = (stage: StageId) => STEPS.filter((s) => s.stage === stage);

export type PathVars = {videos: string; out: string; public: string; slug: string; lang?: string};
export const fillPath = (t: string, v: PathVars) =>
  t.replace(/\{(videos|out|public|slug|lang)\}/g, (_, k: keyof PathVars) => {
    const val = v[k];
    if (val === undefined) throw new Error(`path ${t} needs {${k}}`);
    return val;
  });
