# Getting started on a new computer

The studio runs on your own computer (Mac or Windows). It uses your Claude plan through Claude Code, and optionally
your ChatGPT or Google plan for images. Nothing runs in someone else's cloud.

## 1. Must have (the studio will not start a video without these)

| What | Why | How |
| --- | --- | --- |
| Node.js 20 or newer | runs the studio | nodejs.org (LTS), or `brew install node` |
| git | channel folders are git repos | Mac: `xcode-select --install`; Windows: Git for Windows |
| Claude Code, signed in | the chat and every step run on it | install from claude.com/claude-code, run `claude` once and sign in |

## 2. Get the studio and open it

```
git clone https://github.com/yashodharpalkuru/video-platform.git
cd video-platform
npm ci
node cli/vp.mjs studio --workspace ~/Videos/studio
```

Open http://localhost:4318 (the address it prints). An empty workspace shows **Set up your first channel**: give the
channel a name, what it explains and for whom. The studio makes the folder, its instructions (CLAUDE.md) and a small
sample video.

## 3. Setup page: fill in what is missing

Setup › This computer lists every check with the command for your system (Mac or Windows) and a Copy button:

- **ffmpeg** (audio, checks, Shorts): `brew install ffmpeg` / `winget install ffmpeg`
- **Python 3 + render engine**: `node cli/vp.mjs explainer setup`
- **Dictation** (the mic, Whisper on this computer): `brew install whisper-cpp`, then `node cli/vp.mjs dictation setup`
- **Images** (optional): Codex signed in with ChatGPT, or Antigravity signed in with Google
- **Voice** (optional): an ElevenLabs key in Setup › Keys; without it, drafts use the computer's free voice
- **YouTube** (to publish): Setup › YouTube, a one-time Google Cloud client (free, about 10 minutes)

## 4. Make the first video

Type a topic on the channel page (or tap the mic). Claude researches, then stops for your pick at the taste steps:
story, shots, voice, look, review, publish and Shorts. Paid voice and uploads only run when you press their button.

## 5. Phones (optional)

`node cli/vp.mjs studio --lan` (same Wi-Fi, scan the QR in Setup) or `--remote` (Tailscale, https, the mic works).
