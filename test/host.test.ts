/** Studio on other computers and devices: OS differences (src/host/os.ts), phone access (src/host/remote.ts), Windows voice. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {isInside, isMain, INSTALL, persistEnvLine, shellLine, terminalCommand, venvPython} from '../src/host/os';
import {checkAccess, COOKIE, hostName, lanToken, pairCookie, pairOk, parseServe, parseStatus, readCookie, type RemoteMode} from '../src/host/remote';
import {encodedPs, sapiScript} from '../cli/voice/sapi';
import {machineChecks} from '../src/studio/setup';

const repo = fileURLToPath(new URL('..', import.meta.url));

test('isInside: Windows and POSIX paths, no escapes, not the root itself', () => {
  assert.equal(isInside('C:\\ws\\studio-ui\\dist', 'C:\\ws\\studio-ui\\dist\\assets\\a.js', 'win32'), true);
  assert.equal(isInside('C:\\ws\\dist', 'c:\\ws\\dist\\index.html', 'win32'), true, 'drive letters are case-insensitive');
  assert.equal(isInside('C:\\ws\\dist', 'C:\\ws\\dist-evil\\x', 'win32'), false);
  assert.equal(isInside('C:\\ws\\dist', 'D:\\ws\\dist\\x', 'win32'), false);
  assert.equal(isInside('C:\\ws\\dist', 'C:\\ws\\dist', 'win32'), false);
  assert.equal(isInside('/ws/dist', '/ws/dist/a/b.js', 'linux'), true);
  assert.equal(isInside('/ws/dist', '/ws/dist/../secret', 'linux'), false);
  assert.equal(isInside('/ws/dist', '/ws/distx/a', 'darwin'), false);
});

test('isMain: Windows drive paths and spaces (vp voice/queue/render silently did nothing on Windows)', () => {
  assert.equal(isMain('file:///D:/a/vp/cli/voice.ts', 'D:\\a\\vp\\cli\\voice.ts', 'win32'), true);
  assert.equal(isMain('file:///d:/a/vp/cli/voice.ts', 'D:\\a\\vp\\cli\\voice.ts', 'win32'), true);
  assert.equal(isMain('file:///Users/y/My%20Projects/cli/voice.ts', '/Users/y/My Projects/cli/voice.ts', 'darwin'), true);
  assert.equal(isMain('file:///x/cli/voice.ts', '/x/cli/queue.ts', 'linux'), false);
  assert.equal(isMain('file:///x/cli/voice.ts', undefined, 'linux'), false);
});

test('terminal and shell commands per computer', () => {
  const [mac, macArgs] = terminalCommand('/Users/y/My ws', '/bin/claude', ['--resume', 'abc'], 'darwin')!;
  assert.equal(mac, 'osascript');
  assert.match(macArgs[1], /cd '\/Users\/y\/My ws' && '\/bin\/claude' '--resume' 'abc'/);
  const [win, winArgs] = terminalCommand("C:\\Users\\y\\O'Neil ws", 'C:\\Users\\y\\.local\\bin\\claude.exe', ['--resume', 'abc', '--fork-session'], 'win32')!;
  assert.equal(win, 'powershell.exe');
  assert.equal(winArgs.at(-1), "Start-Process -FilePath 'C:\\Users\\y\\.local\\bin\\claude.exe' -WorkingDirectory 'C:\\Users\\y\\O''Neil ws' -ArgumentList '--resume','abc','--fork-session'");
  assert.equal(terminalCommand('/x', 'claude', [], 'linux'), null);
  assert.equal(shellLine('C:\\w', 'claude', ['--resume', 'x'], 'win32'), 'cd /d "C:\\w" && "claude" --resume x');
  assert.equal(venvPython('.venv-align', 'win32'), '.venv-align\\Scripts\\python.exe');
  assert.equal(venvPython('.venv-align', 'darwin'), '.venv-align/bin/python');
  assert.equal(persistEnvLine('T', 'x', 'win32'), 'setx T x');
  assert.match(persistEnvLine('T', 'x', 'darwin'), /~\/\.zshrc$/);
  for (const k of Object.keys(INSTALL) as (keyof typeof INSTALL)[]) for (const os of ['darwin', 'win32', 'linux'] as const) assert.ok(INSTALL[k][os], `${k} ${os}`);
});

test('setup checks: Windows asks for Git Bash and shows winget commands', () => {
  const claude = {available: false, bin: 'claude', signedIn: false, promptsFlag: false};
  const win = machineChecks(claude, {PATH: '/nonexistent'}, 'win32');
  assert.ok(win.some((c) => c.id === 'git-bash' && c.required));
  assert.equal(win.find((c) => c.id === 'claude')!.command, INSTALL.claude.win32);
  assert.equal(win.find((c) => c.id === 'packages-token')!.command, 'setx GITHUB_PACKAGES_TOKEN <your token>');
  const mac = machineChecks(claude, {PATH: '/nonexistent'}, 'darwin');
  assert.ok(!mac.some((c) => c.id === 'git-bash'));
  assert.ok(mac.some((c) => c.id === 'python') && mac.some((c) => c.id === 'voice'));
});

test('Windows draft voice: the script picks a voice of the language, never English instead', () => {
  const s = sapiScript({textFile: "C:\\t\\it's.txt", outWav: 'C:\\t\\o.wav', lang: 'hi', rate: '-2'});
  assert.match(s, /\$loc = 'hi-IN'; \$base = 'hi'/);
  assert.match(s, /ReadAllText\('C:\\t\\it''s\.txt', \[Text\.Encoding\]::UTF8\)/);
  assert.match(s, /\$s\.Rate = -2/);
  assert.match(s, /no Windows voice for \$loc"\); exit 3/);
  const args = encodedPs('Write-Output "ok"');
  assert.equal(Buffer.from(args.at(-1)!, 'base64').toString('utf16le'), 'Write-Output "ok"');
});

test('Windows draft voice speaks a WAV (Windows only)', {skip: process.platform !== 'win32'}, async () => {
  const {sapiSpeak} = await import('../cli/voice/sapi');
  const dir = mkdtempSync(join(tmpdir(), 'sapi-'));
  const out = join(dir, 'o.wav');
  const name = sapiSpeak({text: 'Hello from the studio', lang: 'en', outWav: out, tmpDir: dir});
  assert.ok(name.length > 0);
  assert.equal(readFileSync(out).subarray(0, 4).toString(), 'RIFF');
  rmSync(dir, {recursive: true});
});

test('access: this computer only by default; Host must be localhost (DNS rebinding)', () => {
  const local: RemoteMode = {kind: 'local'};
  assert.deepEqual(checkAccess({host: 'localhost:4318', remoteAddress: '127.0.0.1'}, local), {ok: true, remote: false});
  assert.deepEqual(checkAccess({host: '[::1]:4318', remoteAddress: '::1'}, local), {ok: true, remote: false});
  assert.equal(checkAccess({host: 'evil.example', remoteAddress: '127.0.0.1'}, local).ok, false);
  assert.equal(hostName('[::1]:4318'), '[::1]');
});

test('access over Tailscale: the tailnet name plus an allowed login', () => {
  const ts: RemoteMode = {kind: 'tailscale', host: 'mac.tail1234.ts.net', users: ['owner@example.com']};
  assert.deepEqual(checkAccess({host: 'mac.tail1234.ts.net', remoteAddress: '127.0.0.1', tsLogin: 'Owner@example.com'}, ts), {ok: true, remote: true, who: 'Owner@example.com'});
  assert.deepEqual(checkAccess({host: '127.0.0.1:4318', remoteAddress: '127.0.0.1', tsLogin: 'owner@example.com'}, ts), {ok: true, remote: true, who: 'owner@example.com'}, 'serve may pass the backend Host');
  assert.equal(checkAccess({host: 'mac.tail1234.ts.net', tsLogin: 'other@example.com'}, ts).ok, false, 'other tailnet users');
  assert.equal(checkAccess({host: 'mac.tail1234.ts.net'}, ts).ok, false, 'no login (tagged device, or not through serve)');
  assert.equal(checkAccess({host: 'evil.example', tsLogin: 'owner@example.com'}, ts).ok, false);
  assert.equal(checkAccess({host: 'localhost', remoteAddress: '127.0.0.1'}, ts).ok, true, 'the computer itself still works');
});

test('access on Wi-Fi: paired cookie, and Host localhost from another device is not local', () => {
  const lan: RemoteMode = {kind: 'lan', token: 'a'.repeat(32)};
  assert.equal(checkAccess({host: 'localhost', remoteAddress: '192.168.1.20'}, lan).ok, false, 'a phone sending Host: localhost');
  assert.equal(checkAccess({host: 'localhost', remoteAddress: '::ffff:127.0.0.1'}, lan).ok, true);
  const no = checkAccess({host: '192.168.1.5:4318', remoteAddress: '192.168.1.20'}, lan);
  assert.equal(no.ok, false);
  assert.equal(!no.ok && no.code, 401);
  assert.equal(checkAccess({host: '192.168.1.5:4318', remoteAddress: '192.168.1.20', cookie: `x=1; ${COOKIE}=${'a'.repeat(32)}`}, lan).ok, true);
  assert.equal(checkAccess({host: '192.168.1.5:4318', remoteAddress: '192.168.1.20', cookie: `${COOKIE}=${'b'.repeat(32)}`}, lan).ok, false);
  assert.equal(readCookie(`a=1; ${COOKIE}=xyz`), 'xyz');
  assert.equal(pairOk('a'.repeat(32), lan), true);
  assert.equal(pairOk('nope', lan), false);
  assert.equal(pairOk(null, lan), false);
  assert.match(pairCookie('t'), /HttpOnly; SameSite=Strict/);
  const dir = mkdtempSync(join(tmpdir(), 'lan-'));
  const f = join(dir, '.vp-studio', 'remote.json');
  const t1 = lanToken(f);
  assert.equal(lanToken(f), t1, 'kept across restarts');
  assert.notEqual(lanToken(f, true), t1, '--new-pairing unpairs');
  rmSync(dir, {recursive: true});
});

test('tailscale status and serve status', () => {
  const st = parseStatus(JSON.stringify({BackendState: 'Running', Self: {DNSName: 'Mac.tail1234.ts.net.', UserID: 42}, User: {42: {LoginName: 'owner@example.com'}}}));
  assert.deepEqual(st, {host: 'mac.tail1234.ts.net', owner: 'owner@example.com', online: true});
  assert.equal(parseStatus('{}'), null);
  const serve = JSON.stringify({TCP: {443: {HTTPS: true}}, Web: {'mac.tail1234.ts.net:443': {Handlers: {'/': {Proxy: 'http://127.0.0.1:4318'}}}}});
  assert.equal(parseServe(serve, 4318), 'https://mac.tail1234.ts.net');
  assert.equal(parseServe(serve, 4319), undefined);
  assert.equal(parseServe(JSON.stringify({Web: {'mac.t.ts.net:8443': {Handlers: {'/': {Proxy: 'http://localhost:4318'}}}}}), 4318), 'https://mac.t.ts.net:8443');
});

const startStudio = async (ws: string, extra: string[]) => {
  const port = 4900 + Math.floor(Math.random() * 400);
  const srv = spawn(process.execPath, [join(repo, 'cli/vp.mjs'), 'studio', '--workspace', ws, '--port', String(port), ...extra], {env: {...process.env, PATH: '/nonexistent'}, stdio: ['ignore', 'pipe', 'pipe']});
  let out = '';
  await new Promise<void>((res, rej) => {
    const t = setTimeout(() => rej(new Error(`server did not start: ${out}`)), 20000);
    srv.stdout.on('data', (b) => { out += b; if (out.includes('vp studio:') && (!extra.length || /phones|Wi-Fi|--lan|--remote/.test(out))) { clearTimeout(t); res(); } });
    srv.on('exit', (c) => { clearTimeout(t); rej(new Error(`server exited ${c}: ${out}`)); });
  });
  return {srv, port, out: () => out};
};
const get = async (port: number, path: string, headers: Record<string, string>) => {
  const {get: hget} = await import('node:http');
  return new Promise<{code: number; headers: Record<string, unknown>; body: string}>((res) => hget({host: '127.0.0.1', port, path, headers}, (r) => {
    let body = ''; r.on('data', (c) => (body += c)); r.on('end', () => res({code: r.statusCode!, headers: r.headers, body}));
  }));
};

test('server --remote: the tailnet login decides; the pairing secret never leaves the computer', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'remote-'));
  writeFileSync(join(ws, 'workspace.yaml'), 'version: 1\nchannels: []\n');
  const {srv, port} = await startStudio(ws, ['--remote', '--ts-host', 'mac.tail1234.ts.net', '--allow-user', 'owner@example.com']);
  try {
    const ok = await get(port, '/api/workspace', {host: 'mac.tail1234.ts.net', 'tailscale-user-login': 'owner@example.com'});
    assert.equal(ok.code, 200);
    assert.deepEqual(JSON.parse(ok.body).client, {remote: true, who: 'owner@example.com', os: process.platform});
    assert.equal((await get(port, '/api/workspace', {host: 'mac.tail1234.ts.net', 'tailscale-user-login': 'eve@example.com'})).code, 403);
    assert.equal((await get(port, '/api/workspace', {host: 'mac.tail1234.ts.net'})).code, 403);
    const r = JSON.parse((await get(port, '/api/remote', {host: 'localhost'})).body);
    assert.equal(r.mode, 'tailscale');
    assert.equal(r.url, 'https://mac.tail1234.ts.net');
    assert.match(r.command, /^tailscale serve --bg \d+$/);
    // The installable app's files are served with the right types.
    const man = await get(port, '/manifest.webmanifest', {host: 'localhost'});
    assert.equal(man.code, 200);
    assert.equal(man.headers['content-type'], 'application/manifest+json');
    assert.equal(JSON.parse(man.body).display, 'standalone');
    assert.match(String((await get(port, '/sw.js', {host: 'localhost'})).headers['content-type']), /javascript/);
  } finally { srv.kill(); rmSync(ws, {recursive: true}); }
});

test('server --lan: unpaired devices refused, pairing sets the cookie, the secret only for the computer', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'lan-'));
  writeFileSync(join(ws, 'workspace.yaml'), 'version: 1\nchannels: []\n');
  mkdirSync(join(ws, '.vp-studio'));
  const token = 'k'.repeat(32);
  writeFileSync(join(ws, '.vp-studio', 'remote.json'), JSON.stringify({token}));
  const {srv, port} = await startStudio(ws, ['--lan']);
  try {
    // Requests from this test come from 127.0.0.1, so "another device" is a Host that is not localhost.
    const dev = {host: '192.168.1.5:4318'};
    assert.equal((await get(port, '/api/workspace', dev)).code, 401);
    assert.equal((await get(port, '/pair?code=wrong', dev)).code, 403);
    const paired = await get(port, `/pair?code=${token}`, dev);
    assert.equal(paired.code, 200, "a page that moves on (same-site), not a cross-site redirect");
    const cookie = String((paired.headers['set-cookie'] as string[])[0]).split(';')[0];
    assert.equal(cookie, `${COOKIE}=${token}`);
    const w = await get(port, '/api/workspace', {...dev, cookie});
    assert.equal(w.code, 200);
    assert.equal(JSON.parse(w.body).client.remote, true);
    const fromPhone = JSON.parse((await get(port, '/api/remote', {...dev, cookie})).body);
    assert.equal(fromPhone.pair, undefined, 'a phone never gets the pairing link');
    const fromMac = JSON.parse((await get(port, '/api/remote', {host: 'localhost'})).body);
    assert.equal(fromMac.mode, 'lan');
  } finally { srv.kill(); rmSync(ws, {recursive: true}); }
});
