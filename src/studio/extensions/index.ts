/** Extensions built into the platform. Add yours here (one import, one entry). See ../extension.ts. */
import type {StudioExtension} from '../extension';
import {qa} from './qa';

export const BUILTIN: StudioExtension[] = [qa];
