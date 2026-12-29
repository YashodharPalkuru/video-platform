# Studio on Windows, phones and tablets

The studio has two halves:

| Half | What | Runs on |
|---|---|---|
| Engine | `vp studio` server, Claude Code, Remotion renders, ffmpeg, voices, the channel repos | one computer: **macOS or Windows** (Linux works too) |
| Screen | the studio UI | any browser: that computer, **iPhone, iPad, Android**, another computer. Installable as an app. |

Phones can't run Claude Code, Chrome renders or ffmpeg, so they never run the engine. They open it.

## Windows computer

Everything the Mac does works on Windows 10/11 (CI runs every test and starts `vp studio` on Windows).

```powershell
winget install --id OpenJS.NodeJS.LTS -e     # Node.js 22
winget install --id Git.Git -e               # git + Git Bash (Claude Code runs vp through Git Bash)
winget install --id Gyan.FFmpeg -e           # optional: audio mixing, QA, Shorts
winget install --id Python.Python.3.12 -e    # optional: framing and pace checks
irm https://claude.ai/install.ps1 | iex      # Claude Code (native, not WSL), then: claude auth login
```

Open a **new** terminal after installing (PATH), then `npx vp studio` in the workspace. Settings in the studio lists
anything missing with the exact command.

On Linux, `sudo apt install espeak-ng` gives the free draft voice (robotic, for testing only). Photo cutout and reading
on-screen text from a finished video need a Mac.

| Mac thing | Windows equivalent (automatic) |
|---|---|
| free draft voice `say` | none yet: pick a paid voice |
| Open in Terminal | opens a PowerShell window (Windows Terminal if it is your default) |
| `python3` | `python`, `py` or `python3`, whichever exists (`VP_PYTHON` overrides) |
| stopping a run | stops the whole process tree (taskkill /T), so no orphan Chrome/ffmpeg |
| `~/.zshrc` | `setx NAME value` |

Not on Windows: Claude Code's sandbox (WSL 2 only). The studio doesn't use it.

## Phone or tablet: Tailscale (recommended)

Private, HTTPS, works from anywhere (home, office, mobile data), no port opened on your router. Tailscale
Personal is free (up to 6 users, unlimited devices).

1. Install Tailscale on the computer and the phone; sign in to both with the same account.
2. On the computer: `vp studio --remote`.
3. The first time, run the command it prints once: `tailscale serve --bg 4318`. This publishes the studio to your
   tailnet only, over HTTPS, and keeps working after restarts.
4. Restart `vp studio --remote`. It prints the address (`https://<computer>.<tailnet>.ts.net`) and a QR code.
   Open it on the phone.

Who gets in: Tailscale tells the studio who each visitor is. Only the computer's owner is allowed; add others with
`--allow-user someone@example.com`. Anyone else on your tailnet gets "may not use this studio".

## Phone or tablet: same Wi-Fi (quick)

`vp studio --lan` listens on your home network. Scan the pairing QR code (printed in the terminal and shown in
Settings > Phones and talking on the computer) with the phone camera: the phone is paired for a year.
`--new-pairing` unpairs every device. Plain http: anyone on that Wi-Fi can see the traffic, so use it only at home.

## Install as an app

| Device | How |
|---|---|
| iPhone, iPad | Safari > Share > Add to Home Screen (opens full screen, own icon) |
| Android | Chrome menu > Install app (needs https: Tailscale). On Wi-Fi it adds a shortcut. |
| Windows, Mac | the install icon in the Chrome or Edge address bar |

The app is the same studio: it needs the computer on and reachable, and says so when it is not. It never stores
video data on the phone; nothing is cached except the app's own files.

What changes on a phone: Open in Claude Desktop / Terminal still opens **on the studio computer** (the menu says so).

## Notifications

When a video waits for you (a pick, a publish card, an answer, or something that stopped), the studio sends a
notification to each device that turned them on: the bell in the header, or Settings > Phones and talking. A tap opens
that video. The bell lists the same videos, with or without notifications.

| Device | Needs |
|---|---|
| The studio computer | Chrome, Edge, Firefox or Safari on `localhost` |
| Android | the Tailscale address (https). The studio app or a Chrome tab |
| iPhone, iPad | the Tailscale address, added to the Home Screen (iOS 16.4 or later) |
| Any phone on `--lan` | not possible: browsers allow notifications on https only. The bell works |

The message goes through the browser's own push service (Google, Apple, Mozilla or Microsoft), encrypted for that one
browser: they cannot read the video's name. It arrives without Tailscale connected; opening it needs Tailscale. You are not
told about a video you are looking at, and nothing is sent while the studio computer is asleep or off. The devices and
the studio's signing key are in `<workspace>/.vp-studio/notify.json`; delete it to sign every device off.

## Why not native apps

A native iOS/Android app would still need the computer for Claude, renders and voices, so it would be this UI in a
wrapper plus App Store review and signing (Apple Developer Program, $99 a year). The installable web app gives the
same home-screen app with none of that, notifications while it is closed included.

## Later (P2)

One web address on every device, with a picker for which computer runs the work: [prd/p2-studio-on-every-device.md](prd/p2-studio-on-every-device.md).
