/* Every scene file, merged into one list of compositions. Add one import line per new file. */
import type React from 'react';
import {SCENES as EXAMPLE} from './formats/comic/example';

export const ALL: Record<string, React.FC> = {...EXAMPLE};
