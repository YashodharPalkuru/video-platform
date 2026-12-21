/** `vp studio launcher`, `vp studio service ...` and `vp studio deploy` (cli/studio.ts hands these over before it starts a studio). */
import {existsSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {addWorkspace, configFile} from '../src/studio/workspaces';
import {homedir} from 'node:os';
import {installService, serviceState, tellLauncher, uninstallService} from '../src/studio/service';
import {runLauncher} from './studio-launcher';
import {deploy} from '../src/studio/deploy';
import {tailscaleInfo} from '../src/host/remote';
import {spawnSync} from 'node:child_process';

const args = process.argv.slice(2);
if (args[0] === 'launcher') {
  const a = args.slice(1), opt = (n: string) => { const i = a.indexOf(`--${n}`); return i >= 0 ? a[i + 1] : undefined; };
  if (opt('workspace')) addWorkspace(opt('workspace')!);
  runLauncher({node: process.execPath, vp: process.env.VP_BIN ?? fileURLToPath(new URL('./vp.mjs', import.meta.url)), port: Number(opt('port') ?? 4318),
    lan: a.includes('--lan'), remote: a.includes('--remote'), autostart: !a.includes('--no-autostart')});
} else if (args[0] === 'deploy') {
  // vp studio deploy [--wait <minutes>] [--restart] [--dir <platform copy>]: fast-forward and restart once the studio is idle.
  const a = args.slice(1), opt = (n: string) => { const i = a.indexOf(`--${n}`); return i >= 0 ? a[i + 1] : undefined; };
  const wait = opt('wait') !== undefined ? Number(opt('wait')) : undefined;
  if (wait !== undefined && !(wait >= 0)) { console.error('vp studio deploy: --wait <minutes> (0 = do not wait)'); process.exit(1); }
  const r = await deploy({dir: opt('dir') ?? dirname(dirname(fileURLToPath(import.meta.url))), waitMin: wait, restart: a.includes('--restart')});
  console.log(r.ok ? r.message : `vp studio deploy: ${r.message}`);
  process.exit(r.ok ? 0 : 1);
} else if (args[0] === 'service') {
  // vp studio service <install|status|start|stop|uninstall>: the studio as this computer's background service.
  const a = args.slice(1), opt = (n: string) => { const i = a.indexOf(`--${n}`); return i >= 0 ? a[i + 1] : undefined; };
  const what = a[0] ?? 'status';
  try {
    if (what === 'install') {
      // The workspace is picked on the start page; --workspace adds one now (made if missing) and opens it.
      if (opt('workspace')) addWorkspace(opt('workspace')!);
      const workspace = homedir();
      const vp = fileURLToPath(new URL('./vp.mjs', import.meta.url));
      for (const l of installService({node: process.execPath, vp: existsSync(vp) ? vp : vp, workspace,
        port: Number(opt('port') ?? 4318), lan: a.includes('--lan'), remote: a.includes('--remote'), path: process.env.PATH ?? '/usr/bin:/bin', log: join(dirname(configFile()), 'studio.log')})) console.log(l);
      if (a.includes('--remote')) {
        // Publish the address to your tailnet over https (tailnet only; kept across restarts).
        const port = Number(opt('port') ?? 4318);
        const ts = tailscaleInfo(port);
        if (!ts) console.log('Tailscale: not found or not signed in. Open the Tailscale app, sign in, then run: vp studio service install --remote again');
        else if (ts.served) console.log(`phones and laptops (your tailnet): ${ts.served}`);
        else {
          const r = spawnSync(ts.bin, ['serve', '--bg', String(port)], {encoding: 'utf8', timeout: 20000});
          const again = tailscaleInfo(port);
          console.log(again?.served ? `phones and laptops (your tailnet): ${again.served}` : `Tailscale serve did not publish it: ${(r.stderr || r.stdout || '').trim().split('\n').slice(-2).join(' ')}`);
        }
      }
    } else if (what === 'uninstall') { for (const l of uninstallService()) console.log(l); }
    else if (what === 'start' || what === 'stop' || what === 'restart') {
      const lp = serviceState().spec?.port ?? 4318;
      const r = await tellLauncher(what, lp);
      console.log(r.ok ? `${what === 'stop' ? 'stopped' : 'starting'}: http://localhost:${lp}` : `could not ${what}: ${r.out}`); if (!r.ok) process.exit(1);
    }
    else { const s = serviceState(); console.log(!s.supported ? 'no background service on this system: start the studio with vp studio' : !s.installed ? 'not installed: vp studio service install [--workspace <dir>] [--port N] [--lan | --remote]' : `installed (${s.file}), ${s.running ? 'running' : 'stopped'} on http://localhost:${s.spec?.port ?? 4318}`); }
  } catch (e) { console.error(`vp studio service: ${(e as Error).message}`); process.exit(1); }
  process.exit(0);
}
