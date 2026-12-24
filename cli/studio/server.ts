/** Starts the studio: who may ask, the port it listens on, and what it picks up again after a restart. Imported by cli/studio.ts. */
import {createServer} from 'node:http';
import {agentsRunning, fromAgent, processOnPort} from '../../src/agents/lineage';
import {checkAccess, pairCookie, pairOk} from '../../src/host/remote';
import {PUBLIC_PORT_ENV} from '../studio-launcher';
import {flag, HOST, listensOn, PORT, PROXY, UI} from './env';
import {HttpError, send} from './http';
import {resumeLeftJobs} from './jobs';
import {MODE, setupRemote} from './remote';
import {route} from './routes';
import {channels, closeStore, WS_DIR} from './workspace';
import './timers';

export const server = createServer(async (req, res) => {
  try {
    const tsLogin = req.headers['tailscale-user-login'];
    const proxied = !!PROXY && req.headers['x-vp-proxy'] === PROXY && typeof req.headers['x-vp-peer'] === 'string';
    const peer = proxied ? req.headers['x-vp-peer'] as string : req.socket.remoteAddress;
    const access = checkAccess({host: req.headers.host, remoteAddress: peer, tsLogin: typeof tsLogin === 'string' ? tsLogin : undefined, cookie: req.headers.cookie}, MODE);
    if (!access.ok && MODE.kind === 'lan' && req.method === 'GET' && (req.url ?? '').startsWith('/pair?')) {
      const code = new URL(req.url ?? '/', 'http://x').searchParams.get('code');
      if (!pairOk(code, MODE)) return send(res, 403, '<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width"><title>Not paired</title><p>This pairing code is not valid any more. Scan the QR code again on the studio computer (Settings, Phones and talking).</p>', 'text/html; charset=utf-8');
      // A page, not a redirect: a phone opens this link from the camera or a chat app (another site), and a SameSite=Strict
      // cookie set on a cross-site redirect is not sent with the redirected request, so the first load read "not paired".
      // Moving on from this page is a same-site navigation, so the cookie goes with it.
      res.writeHead(200, {'set-cookie': pairCookie(MODE.token), 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store'});
      return res.end('<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width"><meta http-equiv=refresh content="0;url=/"><title>Paired</title><p style="font:16px system-ui;padding:24px">Paired. Opening the studio… <a href="/">Open it</a></p>');
    }
    if (!access.ok) {
      if (access.code === 401 && (req.headers.accept ?? '').includes('text/html')) return send(res, 401, `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width"><title>Pair this device</title><p>${access.error}.</p>`, 'text/html; charset=utf-8');
      return send(res, access.code, {error: access.error});
    }
    // The owner's clicks only: an agent on this computer reaches this address too, and must not press the buttons.
    // Asked for every visitor: a phone's headers can be copied, the process behind the connection cannot.
    if (req.method !== 'GET' && req.method !== 'HEAD' && agentsRunning()) {
      const port = proxied ? Number(req.headers['x-vp-peer-port']) : req.socket.remotePort;
      const pid = await processOnPort(port ?? 0);
      if (pid && fromAgent(pid)) return send(res, 403, {error: 'refused: an agent may not use the studio\'s buttons. Stop here and tell the owner it is ready.'});
    }
    await route(req, res, {remote: access.remote, who: access.remote ? access.who : undefined});
  } catch (e) {
    const code = e instanceof HttpError ? e.code : 500;
    if (!res.headersSent) send(res, code, {error: (e as Error).message});
  }
});

// A recording of a few GB from a phone takes longer than the five minutes Node gives a request. The headers still have to come at once.
server.requestTimeout = 0;

server.on('listening', () => {
  const port = PROXY && process.env[PUBLIC_PORT_ENV] ? Number(process.env[PUBLIC_PORT_ENV]) : (server.address() as {port: number}).port;
  listensOn(port);
  console.log(`vp studio: http://localhost:${port}`);
  setupRemote(port);
  console.log(`  workspace ${WS_DIR}`);
  for (const c of channels()) console.log(`  channel   ${c.id}`);
  if (!channels().length) console.log('  no channel yet: open the link to set one up');
  if (!UI) console.log('  (UI not built: npm run studio:build in video-platform)');
});

const listen = (port: number, tries: number) => {
  server.once('error', (e: NodeJS.ErrnoException) => {
    if (e.code === 'EADDRINUSE' && tries > 0) { console.log(`port ${port} is busy, trying ${port + 1}`); listen(port + 1, tries - 1); return; }
    console.error(e.message); process.exit(1);
  });
  server.listen(port, HOST);
};

listen(PORT, flag('port') ? 0 : 10);
setTimeout(resumeLeftJobs, 3000).unref();
for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => { console.log(`vp studio: ${sig}, stopping`); server.close(); void closeStore().then(() => setTimeout(() => process.exit(0), 1500)); });
