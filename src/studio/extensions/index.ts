/** Extensions built into the platform. Add yours here (one import, one entry). See ../extension.ts. */
import type {StudioExtension} from '../extension';
import {costs} from './costs';
import {files} from './files';
import {qa} from './qa';
import {queue} from './queue';
import {shorts} from './shorts';
import {youtube} from './youtube';

/** Order in the tab bar comes from each panel's `order`, not from this list. */
export const BUILTIN: StudioExtension[] = [qa, shorts, queue, youtube, costs, files];
