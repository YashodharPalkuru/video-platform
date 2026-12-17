#!/bin/bash
# Video studio: set up this computer in one go (macOS or Linux). Run it in Terminal:
#   curl -fsSL https://yashodharpalkuru.github.io/studio-setup/install.sh | bash
# (served by the public studio-setup repo, so it works while video-platform is private; a copy lives in
# video-platform/scripts/install.sh). It installs Homebrew (macOS; it asks for your password), Node.js 22, git and the
# GitHub CLI, signs you in to GitHub (in the browser) so private repos clone, puts the platform in ~/video-platform
# (or $VP_HOME), installs its packages, and runs the studio as a background service on http://localhost:4330
# (VP_PORT). The rest (a workspace, your channel repos, ffmpeg, Python, Claude Code) is on the setup page.
set -euo pipefail
VP_HOME="${VP_HOME:-$HOME/video-platform}"
VP_PORT="${VP_PORT:-4330}"
REPO="${VP_REPO:-YashodharPalkuru/video-platform}"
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

if ! gh auth status >/dev/null 2>&1; then
  say "Signing in to GitHub (a browser opens; this lets the studio get your private repos)"
  gh auth login --web --git-protocol https </dev/tty
fi
gh auth setup-git >/dev/null 2>&1 || true

if [ -d "$VP_HOME/.git" ]; then
  say "Updating the platform in $VP_HOME"; git -C "$VP_HOME" pull --ff-only
else
  say "Getting the platform into $VP_HOME"; gh repo clone "$REPO" "$VP_HOME"
fi
say "Installing its packages"
(cd "$VP_HOME" && npm install --no-audit --no-fund)

# Optional: reach the studio from your phone or laptop anywhere, privately (Tailscale: only your signed-in devices).
MODE=""
ts_bin() { command -v tailscale 2>/dev/null || { [ -x /Applications/Tailscale.app/Contents/MacOS/Tailscale ] && echo /Applications/Tailscale.app/Contents/MacOS/Tailscale; }; }
ANS="${VP_TAILSCALE:-}"
if [ -z "$ANS" ] && [ -r /dev/tty ]; then
  printf '\nOpen the studio from your phone anywhere, privately, with Tailscale? [y/N] '; read -r ANS </dev/tty || ANS=n
fi
if [ "${ANS:-n}" = "y" ] || [ "${ANS:-n}" = "Y" ]; then
  if [ -z "$(ts_bin)" ]; then
    say "Installing Tailscale (it may ask for your password)"
    if [ "$(uname)" = "Darwin" ]; then brew install --cask tailscale-app; else curl -fsSL https://tailscale.com/install.sh | sh; fi
  fi
  if [ "$(uname)" = "Darwin" ]; then open -a Tailscale || true; fi
  say "Sign in to Tailscale (in its app or the browser), and in the Tailscale app on your phone with the same account"
  [ "$(uname)" = "Darwin" ] || sudo "$(ts_bin)" up || true
  for i in $(seq 1 120); do "$(ts_bin)" status >/dev/null 2>&1 && break; sleep 5; done
  if "$(ts_bin)" status >/dev/null 2>&1; then MODE="--remote"; else echo "Not signed in yet: later, run  node $VP_HOME/cli/vp.mjs studio service install --remote"; fi
fi
[ -z "$MODE" ] && [ -n "${VP_LAN:-}" ] && MODE="--lan"

say "Starting the studio as a background service"
node "$VP_HOME/cli/vp.mjs" studio service install --port "$VP_PORT" $MODE
sleep 3
URL="http://localhost:$VP_PORT"
say "Done. Back on the setup page (or open $URL): pick a workspace, get your channels, Start studio."
if [ "$(uname)" = "Darwin" ]; then open "$URL"; else (xdg-open "$URL" >/dev/null 2>&1 || true); fi
