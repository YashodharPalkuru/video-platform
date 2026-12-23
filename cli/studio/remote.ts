/** Phones and tablets: Tailscale, the same Wi-Fi, or this computer only. */
import {renderSVG, renderUnicodeCompact} from 'uqr';
import {lanAddresses, lanToken, lanTokenFile, type RemoteMode, serveCommand, type TailscaleInfo, tailscaleInfo} from '../../src/host/remote';
import {readConfig as readStudioConfig} from '../../src/studio/workspaces';
import {flag, has, LISTEN_PORT, many, WANT} from './env';
import {WS_DIR} from './workspace';

export let MODE: RemoteMode = {kind: 'local'};
let TS: TailscaleInfo | null = null;

/** What Settings > Phones and talking shows. `remote`: asked from a phone, so no pairing secret in the answer. */
export const remoteView = (remote: boolean) => {
  const qr = (u: string) => renderSVG(u, {border: 2, pixelSize: 6});
  if (MODE.kind === 'tailscale') {
    const u = TS?.served ?? `https://${MODE.host}`;
    return {mode: 'tailscale', url: u, served: !!TS?.served, command: TS?.served ? undefined : serveCommand(LISTEN_PORT), users: MODE.users, qr: qr(`${process.env.VP_STUDIO_SETUP_URL ?? 'https://yashodharpalkuru.github.io/studio-setup/'}#${new URLSearchParams({studio: u, ...(MODE.users[0] ? {account: MODE.users[0]} : {})})}`)}; // the setup page opens the studio, or shows how to join Tailscale
  }
  if (MODE.kind === 'lan') {
    const urls = lanAddresses().map((a) => `http://${a}:${LISTEN_PORT}`);
    if (remote) return {mode: 'lan', urls};
    const pair = urls[0] && `${urls[0]}/pair?code=${MODE.token}`;
    return {mode: 'lan', urls, pair, qr: pair ? qr(pair) : undefined};
  }
  return {mode: 'local', commands: {remote: 'vp studio --remote', lan: 'vp studio --lan'}};
};

export const setupRemote = (port: number) => {
  const showQr = (u: string) => console.log(renderUnicodeCompact(u, {border: 1}).split('\n').map((l) => `    ${l}`).join('\n'));
  if (WANT === 'tailscale') {
    TS = flag('ts-host') ? {bin: 'tailscale', host: String(flag('ts-host')).toLowerCase(), owner: undefined, online: true} : tailscaleInfo(port);
    // --allow-user on the command line, plus allowUsers in the studio's config (kept when the service is reinstalled).
    const users = [...new Set([...many('allow-user'), ...(readStudioConfig().allowUsers ?? []), ...(TS?.owner ? [TS.owner] : [])])];
    if (!TS) { console.log('  --remote: Tailscale not found or not signed in. Install it on this computer and your phone, sign in to both, then restart.'); return; }
    if (!users.length) { console.log('  --remote: could not read your tailnet login: pass --allow-user <your login>'); return; }
    MODE = {kind: 'tailscale', host: TS.host, users};
    const u = TS.served ?? `https://${TS.host}`;
    console.log(`  phones    ${u}  (tailnet logins: ${users.join(', ')})`);
    if (!TS.served) console.log(`            not published yet: run once on this computer: ${serveCommand(port)}`);
    else showQr(u);
  }
  if (WANT === 'lan') {
    MODE = {kind: 'lan', token: lanToken(lanTokenFile(WS_DIR), has('new-pairing'))};
    const ips = lanAddresses();
    if (!ips.length) { console.log('  --lan: no Wi-Fi/Ethernet address found'); return; }
    console.log(`  Wi-Fi     http://${ips[0]}:${port}  (plain http: use on a network you trust; Tailscale (--remote) is safer)`);
    console.log('            pair a phone: scan this code (or open Settings > Phones and talking on this computer)');
    showQr(`http://${ips[0]}:${port}/pair?code=${MODE.token}`);
  }
};
