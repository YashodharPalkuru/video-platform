/**
 * The studio app, chat-first: each video is one conversation with Claude, which does the work with the vp tools and
 * stops for the owner's pick at taste steps. The owner's clicks do what Claude may not: the paid voice, uploads.
 * Local only by default (binds 127.0.0.1). The channel repo files are the contract.
 *   vp studio                         from a workspace folder (workspace.yaml) or a channel repo
 *   vp studio --workspace <dir>       explicit workspace
 *   vp studio --port 4320             default 4318 (STUDIO_PORT)
 *   vp studio --remote                phones/tablets over Tailscale (https, your tailnet login): src/host/remote.ts
 *      [--allow-user <login>]...      tailnet logins allowed besides this computer's owner
 *   vp studio --lan [--new-pairing]   phones on the same Wi-Fi, paired once by QR code (plain http: trusted network)
 *   vp studio service install|status|start|stop|uninstall   run it as a background service (src/studio/service.ts)
 *   vp studio test [--engines claude,codex,agy]           one short test video per agent on a copy of this channel (cli/studio-test.ts)
 *   vp studio deploy [--wait <min>] [--restart]           update this copy and restart, after the studio's jobs finish (src/studio/deploy.ts)
 *
 * The studio itself is in cli/studio/: server.ts starts it, routes/ holds what it answers (one file per area).
 */
export {};
const command = process.argv[2];
if (command === 'test') await import('./studio-test');
// vp studio launcher | service ...: the launcher page and the background service, without starting this studio.
else if (command === 'launcher' || command === 'service' || command === 'deploy') await import('./studio-service-cli');
else await import('./studio/server');
