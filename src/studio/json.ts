/** Write JSON atomically (temp file + rename), so a reader never sees half a file. */
import {renameSync, writeFileSync} from 'node:fs';

export const writeJson = (file: string, data: unknown) => {
  const tmp = `${file}.tmp-${process.pid}`;
  writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n');
  renameSync(tmp, file);
};
