/** Write JSON atomically (temp file + rename), so a reader never sees half a file. `mode`: 0o600 for a file with a secret. */
import {renameSync, writeFileSync} from 'node:fs';

export const writeJson = (file: string, data: unknown, mode?: number) => {
  const tmp = `${file}.tmp-${process.pid}`;
  writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', {mode});
  renameSync(tmp, file);
};
