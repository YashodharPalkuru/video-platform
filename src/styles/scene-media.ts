/**
 * The pictures each library scene needs (design-studio video-core/styles), so the pipeline fetches them instead of
 * letting a scene fall back to a drawn stand-in. Keys are library ids `<style>/<scene>` (`<style>/*` for every scene of
 * a style). `required`: without them the scene shows a placeholder, so the upload gate stops the video. `better`: the
 * scene draws its own fallback, but a finished video gives it the pictures. The Media step reads this
 * (`vp media wants <video>`) and adds each one to the shot list. A new design-studio scene that takes `images` or
 * `hero` gets an entry here in the same change.
 */
export type SceneMedia = {prop: 'images' | 'hero'; what: string; need: 'required' | 'better'; min?: number};

export const SCENE_MEDIA: Record<string, SceneMedia> = {
  'archive-table/*': {prop: 'images', need: 'required', min: 2, what: 'archive scans of the subject (photographs, documents, plates), public domain, 2 to 6'},
  'archive-table/photo-slide': {prop: 'images', need: 'required', what: 'archive photographs, one per item named'},
  'dark-report/slow-push-quote': {prop: 'images', need: 'required', what: 'a photo of the person or place the quote is about (black and white is fine)'},
  'dark-report/date-stamp': {prop: 'images', need: 'better', what: 'a photo of the place in that year'},
  'dark-report/rewrite-time': {prop: 'images', need: 'better', min: 2, what: 'the same place then and now, from the same spot: the old photo (the first date), then the new one (without them it draws a skyline)'},
  'dark-report/radar-find': {prop: 'images', need: 'better', what: 'a photo of the area the radar sweeps, seen faintly under the glass'},
  'orbit-view/imagery-dive': {prop: 'images', need: 'required', min: 3, what: 'the same place at 3 or 4 zoom levels, each about 4x closer, centred on one point (public-domain imagery from orbit)'},
  'orbit-view/time-rings': {prop: 'images', need: 'better', min: 2, what: 'the same place from orbit in each year named, same framing, oldest first (one plate per year; without them it draws the outlines on dark ground)'},
  'orbit-view/colour-returns': {prop: 'images', need: 'better', what: 'a real image of the area from orbit, with the place the values outline inside the frame'},
  'orbit-view/zoom-to-site': {prop: 'images', need: 'better', what: 'an image of the site from orbit, centred on it (closest last)'},
  'word-flash/flash-saw': {prop: 'images', need: 'better', min: 3, what: 'the same character drawn three times, back, three-quarter and profile, as cut-outs on one canvas (same framing, chest cut at the bottom, transparent ground), in that order; fewer than 3 keeps the drawn figure'},
  'word-flash/speaker-rail': {prop: 'images', need: 'better', min: 3, what: 'the same character drawn three times, back, three-quarter and profile, as cut-outs on one canvas (same framing, chest cut at the bottom, transparent ground), in that order; fewer than 3 keeps the drawn figure (the profile also gives the eye close-up)'},
  'word-flash/head-turn': {prop: 'images', need: 'better', min: 3, what: 'the same character drawn three times, back, three-quarter and profile, as cut-outs on one canvas (same framing, chest cut at the bottom, transparent ground), in that order; fewer than 3 keeps the drawn figure (the turn steps through all three)'},
  'heat-vision/heat-reveal': {prop: 'hero', need: 'better', what: 'a photo of the scene the heat is shown on (hot spots placed in values)'},
  'heat-vision/scan-to-heat': {prop: 'hero', need: 'better', what: 'an ordinary photo of the thing, the hot spot placed in values [temp, x, y]'},
  'heat-vision/heat-compare': {prop: 'images', need: 'better', what: 'two photos, left and right, of the things compared'},
  'manga-action/*': {prop: 'images', need: 'better', what: 'one character drawn the same way in each pose: ready, windup, release, follow, sit, face'},
  'history-comic/*': {prop: 'images', need: 'better', what: 'two puppet bodies (2:3 cut-outs, no arms), then arm pieces if wanted'},
  'cheriyal-scroll/*': {prop: 'images', need: 'better', what: 'painted panels, one per panel of the story'},
  'cheriyal-scroll/procession': {prop: 'images', need: 'better', what: 'one or two painted villagers walking right, cut out'},
  'cheriyal-scroll/framed-one': {prop: 'images', need: 'better', what: 'a standing deity, painted, cut out'},
  'crayon-book/*': {prop: 'images', need: 'better', what: 'picture-book drawings: the child, then the big animal'},
  'crayon-book/count-along': {prop: 'images', need: 'better', what: 'the thing counted, one cut-out'},
  'crayon-book/wash-reveal': {prop: 'images', need: 'better', what: 'a white-crayon drawing on dark paper, square'},
  'shadow-puppet/*': {prop: 'images', need: 'better', what: 'painted leather puppets: hero, ally, foe, then a tree and a temple (long-road uses the last two as scenery)'},
  'neon-sign/strike-in-sequence': {prop: 'hero', need: 'better', what: 'a poster-like photo of the subject, lit from behind on the wall'},
  'metro-map/you-are-here': {prop: 'hero', need: 'better', what: "a photo of the station or place marked 'you are here'"},
  'secret-agent/dossier': {prop: 'hero', need: 'better', what: 'a photo of the subject, as a file photo'},
  'circuit-flow/chip-zoom': {prop: 'hero', need: 'better', what: 'a cut-out of the chip or board'},
  'sketch-note/*': {prop: 'hero', need: 'better', what: 'a cut-out photo of a drawing hand holding a marker'},
  'swiss-grid/grid-chapter': {prop: 'hero', need: 'better', what: 'a photo for the chapter, black and white'},
  'swiss-grid/big-number': {prop: 'hero', need: 'better', what: 'a photo of the thing counted'},
  'night-glow/waves-paint': {prop: 'hero', need: 'better', what: 'a photo with one bright subject on a dark ground, square: it is drawn as 48 x 48 points of light'},
};

/** What a library scene (`<style>/<scene>`) needs, if anything: its own entry first, then its style's `*`. */
export const sceneMedia = (scene: string): SceneMedia | undefined => SCENE_MEDIA[scene] ?? SCENE_MEDIA[`${scene.split('/')[0]}/*`];

/** How many of the pictures a scene needs its props give (0 when none). */
export const mediaGiven = (m: SceneMedia, props: {images?: string[]; hero?: string} | undefined): number =>
  m.prop === 'hero' ? (props?.hero || props?.images?.length ? 1 : 0) : (props?.images?.length ?? (props?.hero ? 1 : 0));

/** True when the props carry enough pictures for the scene. */
export const mediaMet = (m: SceneMedia, props: {images?: string[]; hero?: string} | undefined) => mediaGiven(m, props) >= (m.min ?? 1);
