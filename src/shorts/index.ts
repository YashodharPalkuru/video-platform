/** vp shorts: pick self-contained runs of scenes from a long video and rebuild them as vertical storyboards. */
export {scoreCandidates, chooseShorts, LANGUAGE_DEFAULTS, type Candidate, type Reason, type PickInput} from './pick';
export {buildShort, verticalScene, startAtZero, shortTitle, voiceSubset, mergeProps, shortSlug, END_CARD_ID, type BuildInput} from './build';
export {type ShortsManifest, type ShortEntry, SHORTS_MANIFEST_VERSION} from './manifest';
