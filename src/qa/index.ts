/**
 * vp qa: automatic checks on a rendered video and its storyboard. Each check is one file in ./checks (a pure function
 * of measurements -> findings). Add one: write checks/<id>.ts with defineCheck, add it to CHECKS, and, if it needs a
 * new measurement, add the field to Measurements (types.ts) and its measurer to cli/qa/measure.ts.
 */
import {audio} from './checks/audio';
import {blank} from './checks/blank';
import {captions} from './checks/captions';
import {freshness} from './checks/freshness';
import {frozen} from './checks/frozen';
import {loudness} from './checks/loudness';
import {spec} from './checks/spec';
import {text} from './checks/text';
import type {Check} from './types';

/** In report order: is it the right file, does it look right, does it sound right, does it read right. */
export const CHECKS: Check[] = [spec, freshness, blank, frozen, audio, loudness, captions, text];

export * from './types';
export * from './report';
export {sceneAt, clock} from './util';
