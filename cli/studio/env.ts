/** What this studio was started with: the command line, the port, and where the platform and its built app are. */
import {existsSync, readFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {PROXY_ENV} from '../studio-launcher';

export const args = process.argv.slice(2);
export const flag = (n: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
export const DIR = resolve(flag('workspace') ?? '.');
export const PORT = Number(flag('port') ?? process.env.STUDIO_PORT ?? 4318);
export const has = (n: string) => args.includes(`--${n}`);
export const many = (n: string) => args.flatMap((a, i) => (a === `--${n}` && args[i + 1] ? [args[i + 1]] : []));
export const WANT: 'local' | 'tailscale' | 'lan' = has('lan') ? 'lan' : has('remote') ? 'tailscale' : 'local';
if (has('lan') && has('remote')) { console.error('vp studio: pick one of --remote (Tailscale) and --lan'); process.exit(2); }
// Behind the launcher (cli/studio-launcher.ts), which holds the public address: this computer only, and the visitor's
// address comes in x-vp-peer, trusted only with the launcher's secret.
export const PROXY = process.env[PROXY_ENV];
delete process.env[PROXY_ENV]; // the studio's own: never handed to the agents and jobs it starts
export const HOST = WANT === 'lan' && !PROXY ? '0.0.0.0' : '127.0.0.1';
export let LISTEN_PORT = PORT;
/** This package's root (works from cli/ in the repo and dist/cli/ in the published package). */
export const PKG = [fileURLToPath(new URL('../..', import.meta.url)), fileURLToPath(new URL('../../..', import.meta.url))].find((d) => existsSync(join(d, 'cli', 'vp.mjs')))!;
export const UI = [join(PKG, 'studio-ui', 'dist')].find((d) => existsSync(join(d, 'index.html')));
/** The page's script name (hashed per build): a page left open over an update sees that it is an old one. */
export const uiBuild = () => { try { return readFileSync(join(UI!, 'index.html'), 'utf8').match(/assets\/(index-[\w-]+\.js)/)?.[1]; } catch { return undefined; } };

/** The port it really listens on (the wanted one may be taken). */
export const listensOn = (port: number) => { LISTEN_PORT = port; };
