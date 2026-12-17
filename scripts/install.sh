#!/bin/bash
# Video studio: set up this computer in one go (macOS or Linux). Run it in Terminal:
#   curl -fsSL https://raw.githubusercontent.com/YashodharPalkuru/video-platform/main/scripts/install.sh | bash
# It installs Homebrew (macOS; it asks for your password), Node.js 22 and git, puts the platform in ~/video-platform
# (or $VP_HOME), installs its packages, and runs the studio as a background service on http://localhost:4330
# (VP_PORT). The rest (a workspace, your channel repos, ffmpeg, Python, Claude Code) is on that page.
set -euo pipefail
VP_HOME="${VP_HOME:-$HOME/video-platform}"
VP_PORT="${VP_PORT:-4330}"
REPO="${VP_REPO:-https://github.com/YashodharPalkuru/video-platform.git}"
say() { printf '\n\033[1m%s\033[0m\n' "$*"; }

if [ "$(uname)" = "Darwin" ]; then
  if ! command -v brew >/dev/null 2>&1; then
    say "Installing Homebrew (it asks for your password)"
    /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
    for b in /opt/homebrew/bin/brew /usr/local/bin/brew; do [ -x "$b" ] && eval "$("$b" shellenv)"; done
    grep -q 'brew shellenv' "$HOME/.zprofile" 2>/dev/null || echo "eval \"\$($(command -v brew) shellenv)\"" >> "$HOME/.zprofile"
  fi
  command -v git >/dev/null 2>&1 || { say "Installing git"; brew install git; }
  if ! command -v node >/dev/null 2>&1 || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 20 ]; then
    say "Installing Node.js 22"; brew install node@22; brew link --overwrite --force node@22
  fi
  command -v gh >/dev/null 2>&1 || { say "Installing the GitHub CLI (to clone your channel repos)"; brew install gh; }
else
  command -v git >/dev/null 2>&1 || { say "Installing git"; sudo apt-get update && sudo apt-get install -y git; }
  if ! command -v node >/dev/null 2>&1 || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 20 ]; then
    say "Installing Node.js 22"; curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt-get install -y nodejs
  fi
  command -v gh >/dev/null 2>&1 || { say "Installing the GitHub CLI"; sudo apt-get install -y gh || true; }
fi

if [ -d "$VP_HOME/.git" ]; then
  say "Updating the platform in $VP_HOME"; git -C "$VP_HOME" pull --ff-only
else
  say "Getting the platform into $VP_HOME"; git clone "$REPO" "$VP_HOME"
fi
say "Installing its packages"
(cd "$VP_HOME" && npm install --no-audit --no-fund)

say "Starting the studio as a background service"
node "$VP_HOME/cli/vp.mjs" studio service install --port "$VP_PORT" ${VP_LAN:+--lan}
sleep 3
URL="http://localhost:$VP_PORT"
say "Done. Open $URL to pick a workspace, get your channels and finish the setup."
if [ "$(uname)" = "Darwin" ]; then open "$URL"; else (xdg-open "$URL" >/dev/null 2>&1 || true); fi
