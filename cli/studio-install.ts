/**
 * `npm install` in a channel repo, started from the studio (new channels, or after a platform update).
 * One install per channel at a time; state and the last log lines are kept in memory while the server runs.
 * The packages token comes from the shell that started the studio (GITHUB_PACKAGES_TOKEN); it is never logged.
 */
import {spawn} from 'node:child_process';
import type {InstallState} from '../src/studio/api-types';

const MAX = 200;

export class Installer {
  private runs = new Map<string, InstallState>();
  get(root: string) { return this.runs.get(root); }
  start(root: string): InstallState {
    const cur = this.runs.get(root);
    if (cur?.status === 'running') return cur;
    const st: InstallState = {status: 'running', startedAt: new Date().toISOString(), log: [`$ npm install (${root})`]};
    this.runs.set(root, st);
    // Windows: npm is npm.cmd, which Node only starts through a shell (EINVAL otherwise since Node 20.12). Fixed words, no input.
    const p = process.platform === 'win32'
      ? spawn('npm install --no-audit --no-fund', {cwd: root, env: process.env, stdio: ['ignore', 'pipe', 'pipe'], shell: true})
      : spawn('npm', ['install', '--no-audit', '--no-fund'], {cwd: root, env: process.env, stdio: ['ignore', 'pipe', 'pipe']});
    const add = (b: Buffer) => {
      for (const l of b.toString().split(/\r?\n/)) if (l.trim()) st.log.push(l.replace(/(npm_|ghp_|github_pat_)[\w]+/g, '$1***'));
      if (st.log.length > MAX) st.log.splice(0, st.log.length - MAX);
    };
    p.stdout.on('data', add);
    p.stderr.on('data', add);
    p.on('error', (e) => { st.status = 'failed'; st.endedAt = new Date().toISOString(); st.log.push(e.message); });
    p.on('close', (code) => {
      st.code = code; st.endedAt = new Date().toISOString(); st.status = code === 0 ? 'done' : 'failed';
      st.log.push(code === 0 ? '✓ packages installed' : `✗ npm install failed (exit ${code})${st.log.some((l) => /401|403|E401|E403/.test(l)) ? ': the GitHub Packages token is missing or lacks read:packages (see Setup)' : ''}`);
    });
    return st;
  }
}
