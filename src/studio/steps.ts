/**
 * The video workflow the studio app walks, topic to publish pack. Platform-wide and channel-agnostic: each step
 * names the skill (Claude) or vp command that makes it, the files it leaves in the channel repo, and what the
 * owner checks before approving it. Paths are templates relative to the channel root:
 *   {videos} {out} {public} channel.yaml paths · {slug} the video · {lang} each language the video ships
 * The last path segment may contain one "*" (e.g. frames/*.png). A list of paths means "first that exists".
 */
export type OutputKind = 'md' | 'json' | 'claims' | 'storyboard' | 'image' | 'audio' | 'video' | 'text';
export type OutputSpec = {label: string; path: string | string[]; kind: OutputKind; perLang?: boolean};
export type StepRunner = 'claude' | 'vp';
export type StepDef = {
  id: string;
  name: string;
  runner: StepRunner;
  /** Skill from this repo's skills/ that does the step (runner claude). */
  skill?: string;
  /** vp arguments (runner vp); {slug} is replaced. The app adds --lang when one language is picked. */
  vp?: string[];
  outputs: OutputSpec[];
  /** What the owner checks before approving. */
  gate: string;
  /** Skipped when the channel ships one language. */
  multiLangOnly?: boolean;
  /** Approving this step also runs this vp approval (voice credit gates in storyboard.json). */
  vpApprove?: 'script' | 'draft';
};

export const STEPS: StepDef[] = [
  {id: 'topic', name: 'Topic', runner: 'claude', skill: 'video-topics', gate: 'Pick the topic and the angle',
    outputs: [{label: 'Brief', path: '{videos}/{slug}/brief.md', kind: 'md'}]},
  {id: 'research', name: 'Research', runner: 'claude', skill: 'video-research', gate: 'Key numbers and sources look right',
    outputs: [{label: 'Research notes', path: '{videos}/{slug}/research.md', kind: 'md'}, {label: 'Claims sheet', path: '{videos}/{slug}/claims.json', kind: 'claims'}]},
  {id: 'script', name: 'Script', runner: 'claude', skill: 'video-script', gate: 'Read it aloud; add your own view',
    outputs: [{label: 'Script', path: '{videos}/{slug}/script.md', kind: 'md'}, {label: 'Beat sheet', path: '{videos}/{slug}/beats.md', kind: 'md'}]},
  {id: 'claims', name: 'Claims', runner: 'vp', vp: ['check', '{slug}'], gate: 'Every number traces to a source you trust; tick verified',
    outputs: [{label: 'Claims sheet', path: '{videos}/{slug}/claims.json', kind: 'claims'}]},
  {id: 'visuals', name: 'Visuals', runner: 'claude', skill: 'video-visuals', gate: 'Approve the style frames and the storyboard', vpApprove: 'script',
    outputs: [
      {label: 'Visual plan', path: '{videos}/{slug}/visuals/visual-plan.md', kind: 'md'},
      {label: 'Style frames', path: '{videos}/{slug}/visuals/frames/*.png', kind: 'image'},
      {label: 'Storyboard', path: '{videos}/{slug}/storyboard.json', kind: 'storyboard'},
    ]},
  {id: 'localize', name: 'Localize', runner: 'claude', skill: 'video-localize', gate: 'Native-speaker read of every language', multiLangOnly: true,
    outputs: [{label: 'Translation review', path: '{videos}/{slug}/localize/review.md', kind: 'md'}]},
  {id: 'voice', name: 'Voice', runner: 'vp', vp: ['voice', '{slug}'], gate: 'Listen to the free draft voice, scene by scene', vpApprove: 'draft',
    outputs: [{label: 'Voice manifest', path: '{public}/voice/{slug}/{lang}/manifest.json', kind: 'json', perLang: true}]},
  {id: 'stills', name: 'Stills', runner: 'vp', vp: ['stills', '{slug}'], gate: 'Every scene reads at a glance',
    outputs: [{label: 'Contact sheet', path: '{out}/{slug}/{lang}/contact-sheet.png', kind: 'image', perLang: true}]},
  {id: 'render', name: 'Render', runner: 'vp', vp: ['render', '{slug}', '--draft'], gate: 'Watch it end to end',
    outputs: [{label: 'Video', path: ['{out}/{slug}/{lang}/{slug}-{lang}.mp4', '{out}/{slug}/{lang}/{slug}-{lang}-draft.mp4'], kind: 'video', perLang: true},
      {label: 'Captions', path: '{out}/{slug}/{lang}/{slug}-{lang}.srt', kind: 'text', perLang: true}]},
  {id: 'check', name: 'Check', runner: 'vp', vp: ['check', '{slug}', '--stage', 'voice'], gate: 'Pacing, standard and fact checks pass',
    outputs: [{label: 'Standard scores', path: ['{out}/{slug}/{lang}/render.json', '{out}/{slug}/{lang}/render-draft.json'], kind: 'json', perLang: true}]},
  {id: 'thumbnail', name: 'Thumbnail', runner: 'claude', skill: 'video-thumbnail', gate: 'Pick one title + thumbnail',
    outputs: [{label: 'Thumbnails', path: '{videos}/{slug}/thumbnails/*.png', kind: 'image'}]},
  {id: 'publish', name: 'Publish pack', runner: 'claude', skill: 'video-publish', gate: 'Copy into YouTube Studio yourself',
    outputs: [{label: 'Publish pack', path: ['{videos}/{slug}/publish/pack.md', '{videos}/{slug}/pack.md'], kind: 'md'}]},
];

export const stepById = (id: string) => STEPS.find((s) => s.id === id);

export type PathVars = {videos: string; out: string; public: string; slug: string; lang?: string};
export const fillPath = (t: string, v: PathVars) =>
  t.replace(/\{(videos|out|public|slug|lang)\}/g, (_, k: keyof PathVars) => {
    const val = v[k];
    if (val === undefined) throw new Error(`path ${t} needs {${k}}`);
    return val;
  });
