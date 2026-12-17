/** `vp studio launcher` and `vp studio service ...` (cli/studio.ts hands these over before it starts a studio). */
import {existsSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {isChannel, loadWorkspace} from '../src/studio/workspace';
import {installService, LAUNCHER_PORT, serviceState, tellLauncher, uninstallService} from '../src/studio/service';
import {runLauncher} from './studio-launcher';

const args = process.argv.slice(2);
if (args[0] === 'launcher') {
  const a = args.slice(1), opt = (n: string) => { const i = a.indexOf(`--${n}`); return i >= 0 ? a[i + 1] : undefined; };
  runLauncher({node: process.execPath, vp: process.env.VP_BIN ?? fileURLToPath(new URL('./vp.mjs', import.meta.url)), workspace: resolve(opt('workspace') ?? '.'), port: Number(opt('port') ?? 4318),
    lan: a.includes('--lan'), launcherPort: Number(opt('launcher-port') ?? LAUNCHER_PORT), autostart: !a.includes('--no-autostart')});
} else if (args[0] === 'service') {
  // vp studio service <install|status|start|stop|uninstall>: the studio as this computer's background service.
  const a = args.slice(1), opt = (n: string) => { const i = a.indexOf(`--${n}`); return i >= 0 ? a[i + 1] : undefined; };
  const what = a[0] ?? 'status';
  try {
    if (what === 'install') {
      const workspace = resolve(opt('workspace') ?? '.');
      if (!loadWorkspace(workspace) && !isChannel(workspace)) throw new Error(`${workspace} is not a workspace (workspace.yaml) or a channel: pass --workspace <dir>`);
      const vp = fileURLToPath(new URL('./vp.mjs', import.meta.url));
      for (const l of installService({node: process.execPath, vp: existsSync(vp) ? vp : vp, workspace,
        port: Number(opt('port') ?? 4318), lan: a.includes('--lan'), launcherPort: Number(opt('launcher-port') ?? LAUNCHER_PORT), path: process.env.PATH ?? '/usr/bin:/bin', log: join(workspace, '.studio.log')})) console.log(l);
    } else if (what === 'uninstall') { for (const l of uninstallService()) console.log(l); }
    else if (what === 'start' || what === 'stop' || what === 'restart') {
      const lp = serviceState().spec?.launcherPort ?? LAUNCHER_PORT;
      const r = await tellLauncher(what, lp);
      console.log(r.ok ? `${what === 'stop' ? 'stopped' : 'starting'}: http://localhost:${lp}` : `could not ${what}: ${r.out}`); if (!r.ok) process.exit(1);
    }
    else { const s = serviceState(); console.log(!s.supported ? 'no background service on this system: start the studio with vp studio' : !s.installed ? 'not installed: vp studio service install --workspace <dir> [--port N] [--lan]' : `installed (${s.file}), launcher ${s.running ? 'running' : 'stopped'} on http://localhost:${s.spec?.launcherPort ?? LAUNCHER_PORT}`); }
  } catch (e) { console.error(`vp studio service: ${(e as Error).message}`); process.exit(1); }
  process.exit(0);
}
