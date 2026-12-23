/** The daily off-site backup, as the studio shows it: a red line when it failed or stopped running, and Back up now. */
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import type {WorkspaceInfo} from '../../src/studio/api-types';
import {backupPlistFile, backupProblem, readState} from '../../src/store/backup';
import {PLATFORM} from './workspace';

let running = false;

/** For Home's answer: what is wrong with the backup, or nothing. */
export const backupView = (): Pick<WorkspaceInfo, 'backup'> => {
  const p = backupProblem(readState(), existsSync(backupPlistFile()));
  return p ? {backup: {...p, ...(running ? {running} : {})}} : {};
};

/** The same command the nightly job runs; its result lands in the same state file. One at a time. */
export const backUpNow = () => {
  if (running) return;
  running = true;
  const kid = spawn(process.execPath, [join(PLATFORM, 'cli', 'vp.mjs'), 'store', 'backup'], {stdio: 'ignore'});
  const over = () => { running = false; };
  kid.on('close', over); kid.on('error', over);
};
