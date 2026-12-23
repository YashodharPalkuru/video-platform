/** The studio itself: what it says about its own state, Restart and Stop. */
import {spawn} from 'node:child_process';
import {createWriteStream} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {RESTART_CODE, SERVICE_ENV, serviceState} from '../../src/studio/service';
import {LAUNCHER_ENV} from '../studio-launcher';
import {args, LISTEN_PORT} from './env';
import {tools} from './jobs';
import {chat} from './lead';
import {server} from './server';
import {closeStore, WS_DIR} from './workspace';

/** What the studio page shows about the studio itself. */
const STARTED = new Date().toISOString();

export function studioInfo() {
  const svc = serviceState();
  const asService = process.env[SERVICE_ENV] === '1';
  const working = [chat.busyAny() ? 'The lead' : '', tools.active ? `${tools.active} job${tools.active > 1 ? 's' : ''}` : ''].filter(Boolean).join(', ');
  return {pid: process.pid, startedAt: STARTED, port: LISTEN_PORT, asService, service: {supported: svc.supported, installed: svc.installed}, ...(process.env[LAUNCHER_ENV] ? {launcher: process.env[LAUNCHER_ENV]} : {}),
    canRestart: asService || process.platform !== 'win32', ...(working ? {working} : {})};
}

/** Restart: under the service, exit with RESTART_CODE and it starts the studio again; otherwise start a copy that
    waits for the port to be free. Stop: exit cleanly (the service leaves it stopped). */
export function quit(how: 'restart' | 'stop') {
  console.log(`vp studio: ${how} from the page`);
  if (how === 'restart' && process.env[SERVICE_ENV] !== '1') {
    const log = join(WS_DIR, '.studio.log');
    const out = createWriteStream(log, {flags: 'a'});
    out.on('open', async (fd) => {
      await closeStore(); // the new studio starts after this one gave its leases back
      spawn('/bin/sh', ['-c', 'sleep 2; exec "$0" "$@"', process.execPath, process.env.VP_BIN ?? fileURLToPath(new URL('../vp.mjs', import.meta.url)), 'studio', ...args], {detached: true, stdio: ['ignore', fd, fd], cwd: process.cwd(), env: process.env}).unref();
      server.close(); setTimeout(() => process.exit(0), 500);
    });
    return;
  }
  server.close();
  void closeStore().then(() => setTimeout(() => process.exit(how === 'restart' ? RESTART_CODE : 0), 500));
}
