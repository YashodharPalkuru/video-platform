#!/bin/bash
# Video studio: the one command to start (macOS or Linux). Paste it into Terminal once:
#   curl -fsSL https://yashodharpalkuru.github.io/studio-setup/start.sh | bash
# (a copy of video-platform/scripts/start.sh). It asks for a folder (your studio workspace), puts Node.js and the
# studio inside that folder's .studio/, and opens the setup page, where one button installs everything else there too
# (git, Python, FFmpeg, Claude Code). Everything stays in the folder, at user level: no admin password, nothing on the
# rest of the computer. The one thing outside it: a small background service (your user's own LaunchAgent on macOS,
# a user systemd unit on Linux) so the studio keeps running after this Terminal closes.
#   VP_WORKSPACE=<dir>  skip the folder picker      VP_PORT=4330  the studio's port      VP_REF=main  which version
set -euo pipefail
VP_PORT="${VP_PORT:-4330}"
VP_REF="${VP_REF:-main}"
REPO="${VP_REPO:-YashodharPalkuru/video-platform}"
NODE_MAJOR=22
say() { printf '\n\033[1m%s\033[0m\n' "$*"; }
die() { printf '\n\033[31m%s\033[0m\n' "$*" >&2; exit 1; }

# 1 · The workspace folder
WS="${VP_WORKSPACE:-${1:-}}"
if [ -z "$WS" ] && [ "$(uname)" = "Darwin" ]; then
  say "Choose a folder for your studio workspace (a Finder window opens; an empty folder is fine)"
  WS="$(osascript -e 'POSIX path of (choose folder with prompt "Choose a folder for your studio workspace (an empty one is fine)" default location (path to home folder))' 2>/dev/null || true)"
fi
if [ -z "$WS" ] && [ -r /dev/tty ]; then
  printf '\nFolder for your studio workspace [%s]: ' "$HOME/Video Studio"; read -r WS </dev/tty || true
fi
WS="${WS:-$HOME/Video Studio}"
WS="${WS/#\~/$HOME}"; WS="${WS%/}"
mkdir -p "$WS/.studio"
WS="$(cd "$WS" && pwd)"
S="$WS/.studio"
say "Workspace: $WS"

# 2 · Node.js, into the folder (the official build)
case "$(uname)-$(uname -m)" in
  Darwin-arm64) PLAT=darwin-arm64 ;; Darwin-x86_64) PLAT=darwin-x64 ;;
  Linux-x86_64) PLAT=linux-x64 ;; Linux-aarch64|Linux-arm64) PLAT=linux-arm64 ;;
  *) die "This computer ($(uname) $(uname -m)) isn't supported yet." ;;
esac
if [ ! -x "$S/node/bin/node" ]; then
  say "Getting Node.js $NODE_MAJOR into the workspace"
  BASE="https://nodejs.org/dist/latest-v$NODE_MAJOR.x"
  FILE="$(curl -fsSL "$BASE/SHASUMS256.txt" | awk -v p="$PLAT.tar.gz" '$2 ~ p"$" {print $2; exit}')"
  [ -n "$FILE" ] || die "Could not find Node.js $NODE_MAJOR for $PLAT."
  SUM="$(curl -fsSL "$BASE/SHASUMS256.txt" | awk -v f="$FILE" '$2 == f {print $1}')"
  TMP="$(mktemp -d)"; curl -fsSL "$BASE/$FILE" -o "$TMP/$FILE"
  GOT="$( (shasum -a 256 "$TMP/$FILE" 2>/dev/null || sha256sum "$TMP/$FILE") | awk '{print $1}')"
  [ "$GOT" = "$SUM" ] || die "The Node.js download didn't match its checksum: try again."
  mkdir -p "$S/node" && tar -xzf "$TMP/$FILE" -C "$S/node" --strip-components 1 && rm -rf "$TMP"
fi
export PATH="$S/bin:$S/node/bin:$PATH"
export npm_config_cache="$S/cache/npm"

# 3 · The studio itself, into the folder (Update in the studio keeps it current)
P="$S/platform"
if [ ! -f "$P/package.json" ]; then
  say "Getting the studio"
  mkdir -p "$P" && curl -fsSL "https://codeload.github.com/$REPO/tar.gz/refs/heads/$VP_REF" | tar -xz -C "$P" --strip-components 1
fi
say "Installing its packages"
(cd "$P" && npm install --no-audit --no-fund --loglevel=error)

# 4 · Run it in the background and open the setup page
say "Starting the studio"
node "$P/cli/vp.mjs" studio service install --workspace "$WS" --port "$VP_PORT"
URL="http://localhost:$VP_PORT/__launcher/setup"
for i in $(seq 1 30); do curl -fs -o /dev/null "http://localhost:$VP_PORT/__launcher/status" && break; sleep 1; done
say "Done. The setup page is open: press Install everything. (Or open $URL)"
if [ "$(uname)" = "Darwin" ]; then open "$URL"; else (xdg-open "$URL" >/dev/null 2>&1 || true); fi
