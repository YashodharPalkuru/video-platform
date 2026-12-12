/** Extensions built into the platform. Add yours here (one import, one entry). See ../extension.ts. */
import type {StudioExtension} from '../extension';
import {files} from './files';
import {assets} from './assets';

export const BUILTIN: StudioExtension[] = [files, assets];
