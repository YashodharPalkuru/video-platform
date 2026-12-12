/** Extensions built into the platform. Add yours here (one import, one entry). See ../extension.ts. */
import type {StudioExtension} from '../extension';
import {costs} from './costs';
import {files} from './files';
import {queue} from './queue';
import {youtube} from './youtube';

export const BUILTIN: StudioExtension[] = [queue, youtube, costs, files];
