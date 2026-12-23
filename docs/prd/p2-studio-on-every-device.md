# PRD (P2): the studio as a web app on every device

Status: **P2, not started.** Build it last, once the video workflow is finished, tested and in use.
Owner: the channel owner. Written 15 Dec 2026.

## Problem

The studio needs a computer. Claude Code, rendering (Pillow + ffmpeg), the channel repos and the keys all live on one
machine, the *studio computer*. A phone or another laptop can only open that computer's studio, and getting there
takes setup that only works in some places:

- **Wi-Fi (`--lan`):** the phone must be on the same network. You pair by QR code over plain http, so it is for home only.
- **Tailscale (`--remote`):** works anywhere, but Tailscale has to be installed and signed in on both devices.
- **YouTube sign-in:** Google sends you back to the studio computer's loopback address. On a phone, you copy the
  address of the page that fails to load and paste it into Settings.
- **Which computer:** no way to choose. You open one address, and that address is one computer.

The owner wants to open one web address on any device and keep working.

## Goal

One web app that works the same on **iPhone, Android, macOS and Windows** (in Safari, Chrome and Edge, and installable
to the home screen). You sign in, **pick which computer runs the work** (or a cloud computer), and use the full studio
from anywhere.

## Users and devices

| Device | Role |
|---|---|
| Mac or Windows PC (Linux nice to have) | a studio computer: runs the engine; can also be the screen |
| iPhone, iPad, Android phone or tablet | a screen only: chat, picks, review, publish |
| any browser | a screen only |
| cloud computer (later) | a studio computer with nothing installed by the owner |

## Requirements

### Must have

1. **One address.** The owner opens the same web address on every device, with nothing to install and no network
   setup. It is installable as a web app (PWA) on iPhone and Android.
2. **Sign-in.** One sign-in for the owner, usable on every device. No pairing codes, no Tailscale.
3. **Computer picker.** Setup lists the studio computers linked to the account, each with online/offline status, last seen,
   OS, and which channels it holds. The owner picks the one to use. The choice is remembered per device and can be changed
   at any time from the header.
4. **Link a computer.** On a Mac or Windows PC: install with one command, run `vp studio --link`, and approve
   it in the browser. The computer connects **outbound** to the service, so no ports are opened and nothing changes on the router.
5. **Everything works through the link.** The video chat with live progress, pick cards, pictures, video playback
   (including seeking), file downloads, Shorts, panels, Setup and Analytics.
6. **Computer offline.** The app says which computer is offline and when it was last seen. Any message typed
   while it is offline is kept and sent when the computer comes back online. Nothing that costs money starts without the owner.
7. **YouTube sign-in in one tap from any device.** The OAuth redirect lands on the service and the token goes to the
   chosen computer. No copying addresses.
8. **Same safety rules.** Paid voice and uploads still run only on the owner's click. Keys stay on the studio computer
   and never pass through the service in the clear.
9. **The same screens on every device.** A phone layout from 375 px, tablet, desktop; keyboard access; light and dark.

### Should have

- More than one computer working at once (one per channel, say), with each video showing which computer it is on.
- A notification on the phone when Claude is waiting for a pick or a job finishes (Web Push; on iPhone that needs the
  installed web app).
- A **cloud computer** option: the engine runs in a container (Claude Code on the owner's plan, renders in the cloud;
  see `packages/harness/docs/cloud.md`), so no computer has to stay on.

### Won't do (this PRD)

- Running Claude Code or renders on the phone itself.
- Sharing a channel with other people (roles, permissions).
- Native iOS or Android apps. The web app comes first; a native wrapper is only worth considering if push notifications or
  background upload fall short.

## How it could work (to decide when we build it)

| Option | How | For | Against |
|---|---|---|---|
| **A. Relay service** (recommended) | A small hosted service: sign-in, computer list, and a relay. Each studio computer keeps one outbound WebSocket open. The app talks to the service, which forwards requests to the picked computer. | Works on any network and any device; nothing to install on phones; enables one-tap YouTube sign-in and push notifications | A service to run and secure; video streaming goes through the relay (bandwidth) |
| B. Tunnel per computer | Each computer opens a tunnel (Cloudflare Tunnel, Tailscale Funnel) and registers its URL. | Little server code | One tunnel per computer to manage; sign-in is still per tunnel; the computer picker is just a list of links |
| C. Today's Wi-Fi and Tailscale modes, polished | Better pairing, a saved list of computers in the app | No service | Still needs the same Wi-Fi or Tailscale; YouTube copy-paste stays |

Recommended: **A**, with media fetched straight from the computer whenever the phone can reach it (same Wi-Fi),
and through the relay otherwise. Plan to add the cloud computer (Should have) behind the same picker.

Things A needs:
- Auth: sign in with Google, or with Claude when that is available. Device sessions can be revoked one by one.
- Linking a computer: a one-time code shown in the terminal and approved in the app, then a per-computer key kept on disk.
- The relay forwards only the studio's own API and refuses any other address. Request bodies stay end-to-end encrypted
  between the app and the computer where possible.
- Range requests and resumable transfers for video. Uploads to YouTube still go from the computer, never through the relay.
- A server-side YouTube OAuth client, a Web application client with the service's redirect. The refresh token is
  encrypted to the computer's key.

## Acceptance

1. On an iPhone (Safari), an Android phone (Chrome), a Mac (Safari and Chrome) and a Windows PC (Edge and Chrome):
   open one address, sign in and pick the Mac. Then make a video end to end: topic, picks, voice, build, review, publish card
   and Shorts. No network setup on any device.
2. Do the same with a Windows PC as the studio computer.
3. Turn the studio computer off in the middle of a video. The app says it is offline, and the work continues when it is back on.
4. YouTube sign-in from a phone takes one tap and no copy-paste.
5. The existing end-to-end suite (`test/e2e`) passes through the relay at phone, tablet and desktop sizes.

## Open questions

- Host the service ourselves (Cloud Run plus a small database), or build on an existing remote-access product?
- Who pays for relay bandwidth when video streams through it? Need a size limit, or streaming straight from the computer only.
- Is the cloud computer worth it before there is more than one channel?

## Until then

What works today: Wi-Fi (`vp studio --lan`) and Tailscale (`vp studio --remote`), described in `docs/devices.md`. YouTube
sign-in from a phone uses the copy-and-paste step in Setup.
