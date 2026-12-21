/**
 * How long a title, sub or label each library scene takes before it runs off the frame or onto another label. Measured,
 * not guessed: design-studio's scene lint (`npm run lint:scenes -- --stress latin|telugu` in packages/video) renders
 * every scene with a long English and a long Telugu title, and scene-fit-data.ts keeps, per scene and field, the most
 * characters that fit. A scene or field not listed took the whole stress line (49 English / 37 Telugu characters).
 * Re-measure after a scene changes: run both stress lints, then scripts/scene-fit.mjs.
 */
import {SCENE_FIT} from './scene-fit-data';

type Field = 'title' | 'sub' | 'label';
type Limits = Partial<Record<Field, {latin?: number; telugu?: number}>>;
const FIT: Record<string, Limits> = SCENE_FIT;

/** Telugu and other Indic scripts are measured with the Telugu run, everything else with the English one. */
const scriptOf = (s: string): 'latin' | 'telugu' => (/[\u0900-\u0DFF]/.test(s) ? 'telugu' : 'latin');

/** The longest `field` text the scene takes in the script of `text`, or undefined when it takes any normal length. */
export const fitLimit = (scene: string, field: Field, text: string) => FIT[scene]?.[field]?.[scriptOf(text)];

/** One line per field whose text is longer than the scene takes. A text split on `\n` is judged by its longest line
 *  (only scenes that draw `\n` as a line break, such as Swiss Grid's chapter title, should be given one). */
export const fitProblems = (scene: string, props: Partial<Record<Field, unknown>> | undefined): string[] =>
  (['title', 'sub', 'label'] as const).flatMap((f) => {
    const v = props?.[f]; if (typeof v !== 'string' || !v) return [];
    const lim = fitLimit(scene, f, v), n = Math.max(...v.split('\n').map((l) => [...l].length));
    return lim !== undefined && n > lim ? [`${f} "${v.slice(0, 30)}${v.length > 30 ? '…' : ''}" is ${n} characters; ${scene} fits ${lim} before it runs off the frame or onto a label: shorten it`] : [];
  });
