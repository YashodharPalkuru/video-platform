/**
 * The studio as a background service on this computer (macOS: a launchd agent in ~/Library/LaunchAgents; Linux: a
 * systemd user unit). The service keeps the studio's launcher running (cli/studio-launcher.ts): it holds the studio's
 * address, starts the studio at login behind it, and shows Start studio there when the studio is stopped.
 *   vp studio service install [--workspace <dir>] [--port 4330] [--lan | --remote]
 *   vp studio service status | start | stop | uninstall
 */
import {spawnSync} from 'node:child_process';
import {chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {homedir, userInfo} from 'node:os';
import {dirname, join} from 'node:path';

export const SERVICE_LABEL = 'com.video-platform.studio';
/** Set in the service's environment: the studio knows a restart can be left to the service. */
export const SERVICE_ENV = 'VP_STUDIO_SERVICE';
/** Exit code the studio uses to ask the service to start it again. */
export const RESTART_CODE = 75;

export type ServiceSpec = {node: string; vp: string; workspace: string; port: number; lan: boolean; remote?: boolean; path: string; log: string};

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** The service runs the launcher, which runs the studio. The workspace is the one picked on the start page (studio.json):
    `workspace` is only the folder it runs in. */
export const studioArgs = (s: ServiceSpec) => [s.vp, 'studio', 'launcher', '--port', String(s.port), ...(s.lan ? ['--lan'] : s.remote ? ['--remote'] : [])];

/** launchd agent: the launcher runs at login and always (it is tiny; the studio's own Stop leaves only the launcher). */
export const launchdPlist = (s: ServiceSpec) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${SERVICE_LABEL}</string>
  <key>ProgramArguments</key>
  <array>
${[s.node, ...studioArgs(s)].map((a) => `    <string>${esc(a)}</string>`).join('\n')}
  </array>
  <key>WorkingDirectory</key><string>${esc(s.workspace)}</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key><string>${esc(s.path)}</string>
    <key>${SERVICE_ENV}</key><string>1</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>5</integer>
  <key>StandardOutPath</key><string>${esc(s.log)}</string>
  <key>StandardErrorPath</key><string>${esc(s.log)}</string>
</dict>
</plist>
`;

/** systemd user unit: the same (the launcher always runs). */
export const systemdUnit = (s: ServiceSpec) => `[Unit]
Description=Video platform studio
After=network-online.target

[Service]
WorkingDirectory=${s.workspace}
Environment=PATH=${s.path}
Environment=${SERVICE_ENV}=1
ExecStart=${[s.node, ...studioArgs(s)].map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(' ')}
Restart=always
RestartSec=5
StandardOutput=append:${s.log}
StandardError=append:${s.log}

[Install]
WantedBy=default.target
`;

/** A double-click launcher on the Desktop: starts the service (or the studio) and opens the page. */
export const launcherScript = (s: ServiceSpec, os: NodeJS.Platform) => `#!/bin/sh
# Opens the video studio (Start studio when it is stopped). Made by: vp studio service install
${os === 'darwin' ? `launchctl kickstart gui/$(id -u)/${SERVICE_LABEL} 2>/dev/null` : `systemctl --user start ${SERVICE_LABEL}.service`}
sleep 1
${os === 'darwin' ? 'open' : 'xdg-open'} "http://localhost:${s.port}"
`;

export const plistFile = () => join(homedir(), 'Library', 'LaunchAgents', `${SERVICE_LABEL}.plist`);
export const unitFile = () => join(homedir(), '.config', 'systemd', 'user', `${SERVICE_LABEL}.service`);
export const launcherFile = (os: NodeJS.Platform) => join(homedir(), 'Desktop', os === 'darwin' ? 'Video Studio.command' : 'video-studio.sh');

const run = (cmd: string, a: string[]) => { const r = spawnSync(cmd, a, {encoding: 'utf8'}); return {ok: r.status === 0, out: `${r.stdout ?? ''}${r.stderr ?? ''}`.trim()}; };
const domain = () => `gui/${userInfo().uid}`;

export type ServiceState = {supported: boolean; installed: boolean; running?: boolean; file?: string; spec?: Partial<ServiceSpec>};

export const serviceState = (os = process.platform): ServiceState => {
  if (os === 'darwin') {
    const f = plistFile();
    if (!existsSync(f)) return {supported: true, installed: false};
    const r = run('launchctl', ['print', `${domain()}/${SERVICE_LABEL}`]);
    const xml = readFileSync(f, 'utf8');
    const num = (k: string) => Number(xml.match(new RegExp(`<string>--${k}</string>\\s*<string>(\\d+)</string>`))?.[1]) || undefined;
    return {supported: true, installed: true, running: r.ok && /state = running/.test(r.out), file: f, spec: {port: num('port'), lan: xml.includes('<string>--lan</string>'), remote: xml.includes('<string>--remote</string>')}};
  }
  if (os === 'linux') {
    const f = unitFile();
    if (!existsSync(f)) return {supported: true, installed: false};
    return {supported: true, installed: true, running: run('systemctl', ['--user', 'is-active', `${SERVICE_LABEL}.service`]).out === 'active', file: f};
  }
  return {supported: false, installed: false};
};

export const installService = (s: ServiceSpec, os = process.platform): string[] => {
  const said: string[] = [];
  mkdirSync(dirname(s.log), {recursive: true});
  if (os === 'darwin') {
    const f = plistFile();
    mkdirSync(dirname(f), {recursive: true});
    if (existsSync(f)) run('launchctl', ['bootout', `${domain()}/${SERVICE_LABEL}`]);
    writeFileSync(f, launchdPlist(s));
    // bootout returns before launchd has let go of the old one: bootstrap then fails (5: Input/output error) for a moment.
    let r = run('launchctl', ['bootstrap', domain(), f]);
    for (let i = 0; i < 20 && !r.ok && !/already/i.test(r.out); i++) { spawnSync('sleep', ['0.5']); r = run('launchctl', ['bootstrap', domain(), f]); }
    if (!r.ok && !/already/i.test(r.out)) throw new Error(`launchctl could not load ${f}: ${r.out}`);
    said.push(`installed ${f}: the studio now starts at login and comes back if it stops by itself`);
  } else if (os === 'linux') {
    const f = unitFile();
    mkdirSync(dirname(f), {recursive: true});
    writeFileSync(f, systemdUnit(s));
    run('systemctl', ['--user', 'daemon-reload']);
    const r = run('systemctl', ['--user', 'enable', '--now', `${SERVICE_LABEL}.service`]);
    if (!r.ok) throw new Error(`systemctl could not start it: ${r.out}`);
    said.push(`installed ${f}: the studio now starts at login and comes back if it stops by itself`);
  } else {
    throw new Error('the studio service is for macOS and Linux; on Windows, start it with vp studio');
  }
  const l = launcherFile(os);
  if (existsSync(dirname(l))) { writeFileSync(l, launcherScript(s, os)); chmodSync(l, 0o755); said.push(`launcher: ${l} (double-click to start the studio and open it)`); }
  said.push(`log: ${s.log}`, `open http://localhost:${s.port}: the studio when it runs, Start studio when it is stopped`);
  return said;
};

export const uninstallService = (os = process.platform): string[] => {
  const said: string[] = [];
  if (os === 'darwin' && existsSync(plistFile())) { run('launchctl', ['bootout', `${domain()}/${SERVICE_LABEL}`]); rmSync(plistFile()); said.push(`removed ${plistFile()}`); }
  if (os === 'linux' && existsSync(unitFile())) { run('systemctl', ['--user', 'disable', '--now', `${SERVICE_LABEL}.service`]); rmSync(unitFile()); run('systemctl', ['--user', 'daemon-reload']); said.push(`removed ${unitFile()}`); }
  const l = launcherFile(os);
  if (existsSync(l) && readFileSync(l, 'utf8').includes('vp studio service install')) { rmSync(l); said.push(`removed ${l}`); }
  return said.length ? said : ['the studio service was not installed'];
};

/** Start or stop the studio through its launcher (the launcher itself keeps running). */
export const tellLauncher = async (what: 'start' | 'stop' | 'restart', port = 4318): Promise<{ok: boolean; out: string}> => {
  try { const r = await fetch(`http://127.0.0.1:${port}/__launcher/${what}`, {method: 'POST'}); return {ok: r.ok, out: r.ok ? '' : await r.text()}; }
  catch { return {ok: false, out: `no launcher on port ${port}: is the service installed? vp studio service install`}; }
};
