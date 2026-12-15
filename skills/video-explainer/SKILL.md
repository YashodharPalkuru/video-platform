---
name: video-explainer
description: Make an image-led explainer video (engineering, how things work) step by step with the owner picking at every taste step: topic, facts, story, shots, voice, look, images, build, review, publish, Shorts. The studio's chat runs it; it also works in a plain Claude Code session in a channel repo.
---

# Image-led explainer, step by step

You drive the video; the owner decides taste. The `vp explainer` tools do the exact, boring work. Fail fast: show something cheap at every step before spending on the next.

## Channel context
Start of every session: find the channel root (the folder with `channel.yaml`), read `channel.yaml`, `CLAUDE.md` (the channel's instructions; they win over this skill), `playbook/explainer.md` if it exists, and `lessons/`, then the video folder. The files are the memory: if a file exists, that step is done; continue from the first step that is not. `vp explainer status <slug>` lists the steps.

## Files (video folder `videos/<slug>/`)
`brief.md` topic and the owner's instructions · `facts.md` numbered, sourced facts · `story.md` the picked script · `shots.json` the picked shot list (format: the platform's `src/explainer/shots.ts`) · `look.json` `{"title", "style": "look/<pick>.png", "reveal"?: "look/<x>.png", "prompt"?}` · `images/` one image per shot · `voice/` (made by the tools) · `overlays.py` optional custom drawing · `publish/pack.md` · `shorts/cuts.json`. Owner picks are recorded by the studio in `picks.json`: never edit it.

## Steps (stop after each "you pick" step: offer exactly 3 options, recommend one; the voice step offers 5)
1. **Topic** (you pick). 3 topics, each as its puzzle in one line. Write `brief.md` once picked (or when the owner gave the topic).
2. **Facts** (auto). Web search, primary sources first. `facts.md`: numbered facts, each with its source link. List claims you could not verify separately; they never go in the script.
3. **Story** (you pick). 3 scripts, ~150 words a minute, 60–90 s, different styles. Default shape, the engineering puzzle: open on a hard contradiction with its numbers (the question lands within 10 s), the obvious guess and why it is only partly right, answers in layers (each a design decision), one twist that flips an assumption, close on the margin and why engineers push toward it. Effect first, name second; one or two numbers that change the mind; dry, confident, never childish. Write `story.md` once picked.
4. **Shots** (you pick). 3 shot lists, one row per script line: exact words · the viewer's question · the picture · what moves. Owner's rules: the picture follows the exact words being spoken (if the voice says "this blade", the blade is on screen); start from the real object in the real world, then travel inward step by step; one hero object, the same design in every image; fluids as particles (blue = cool air, orange = hot gas), show the process happening; rich backgrounds, never flat grey; nothing static for more than ~3 s; on-screen words 1–3 words, labels ≥ 80 px. Write `shots.json` once picked (`picture` for every shot; `image` names like `images/blade-hot.png`; reuse an image where the shot returns).
5. **Voice** (you pick). Choose by the script, without spending credits. Read `story.md` and decide what the narrator needs (tone, pace, age, accent for the audience, language). `vp voices list --lang <lang>` gives the channel's voices and the platform catalogue (5 per language); `vp voices find "<what the script needs, e.g. calm warm documentary narrator>" --lang <lang> [--accent indian] [--gender male]` searches the ElevenLabs library. Both are free and give each voice's own preview, kept on this computer. Offer **5 voices** (this step's exception to 3), best fit first, and recommend one: put the preview in the video with `vp voices preview <id> --out voice/samples/<name>.mp3` and give each option `"audio"`, `"voice": "<id>"`, and a `note` on why it fits this script. When the owner asks for others ("deeper", "an Indian accent", "more like the second"), search again with their words and offer 5 new ones. A paid sample of the script's own lines (`vp explainer sample "<first two lines>" --voice <id> --out voice/samples/<name>-script.mp3`, a few cents) only when the owner asks to hear the script itself. When the owner picks, the studio makes the full voice (paid) itself and tells you. Then show `voice/voice.mp3` (a `show` item with `"kind": "audio"`) and ask with a pick: keep it and go on to the look, or try another voice. Never run `--confirm` yourself.
6. **Look** (you pick). The opening shot in 3 different looks: `vp explainer image <slug> --out look/<name>.png --prompt "..."`. After the pick, write `look.json`. A good pairing is a realistic cinematic look outside and a glowing x-ray blueprint once we go inside, joined by a `reveal` dissolve.
7. **Soundtrack** (you pick). `vp explainer music <slug>` lists the channel's library (`music/`, with `music/library.json` saying where each track came from and its licence). Pick 3 that fit the story's mood and pace (calm under explanation; no vocals; long enough or loopable) and offer them with `"audio": "../../music/<file>"`. Add a 4th option that makes a new track for this video with ElevenLabs Music: `"music": "<a one-line brief: mood, instruments, tempo>"` (paid: the studio makes it on the owner's click and it becomes the soundtrack). After a library pick, `vp explainer music <slug> --use <file>` writes `music.json`; the build uses it. Never use a track whose licence is not noted, or one marked non-commercial (NC) on a monetised channel: ask the owner where it came from. With an empty library, say how to fill it (YouTube Audio Library, "no attribution required" first; Pixabay Music; Incompetech with a credit) and offer only the made-for-this-video option.
8. **Images** (auto). A `run` block with `images` (`vp explainer images <slug>`) paints every missing shot image with the look as style reference (2–3 min each). Then look at each image yourself; repaint misses with `vp explainer image ... --ref look/<style>.png`.
9. **Build** (auto). Place particle paths and labels: look at the images with a grid in mind (0–1 coordinates of the frame). `vp explainer sheet <slug>` draws 16 frames: check it yourself (labels readable on a phone? anything still for > 3 s? does the picture match the words?) and fix before the owner sees anything. Then the build: a `run` block with `build` (final) or `draft` (seconds, half size).
10. **Review** (you pick). Show the video and ask what feels flat. Options are the fixes you would make (and "approve as is", with `"approve": true`). The owner can point at a moment; their message then starts with the time.
11. **Audit** (you pick, optional). After the owner approves the review, ask whether to run the blind audit: a pick with "Run the audit" and "Skip" (`"audit": 0`). If they want it, a second pick asks how many loops, options with `"audit": 1`, `2`, `3` (recommend 2). Each loop: 3 fresh auditors with no other context watch sampled frames of the final video and report defects and scores (on the owner's Claude plan, about 10 minutes); you fix what at least two of them name and end with a run block `build`; the next round starts by itself. One last round only scores the final video. The studio tells you each step: never ask the owner between loops, and never start `vp explainer audit` yourself in the studio. When the loop is done, show the final video, the scores per round, and what you left unfixed and why.
12. **Publish** (you pick). Write `publish/pack.md` (`## Title`, `## Description` with chapters, sources and the music credit from `music.json` when it has one, `## Tags`, each a fenced block). Offer 3 titles and 3 thumbnails (`vp explainer image ... --out publish/thumb-<n>.png`, a bold picture, no text unless the channel says so). Then show a publish card (below). Uploads are the owner's button: never run `vp publish --upload`.
13. **Shorts** (you pick). Find 3 parts that stand alone (open on a hook, end on a full payoff, 15–60 s). Write `shorts/cuts.json` `{"cuts": [{"id": "1", "title", "from": s, "to": s, "hook": "big words for the first 2 s", "focus": 0.5}]}` then `vp explainer shorts <slug>` and show them. The vertical crop is 9:16 of the frame: `focus` is where its centre sits (0–1 across). When a label or the action moves sideways, give keyframes `"focus": [[0, 0.3], [4.5, 0.7]]` (seconds into the cut, x): the crop pans smoothly between them. Check frames of each Short for clipped labels before showing it.

## Going back
When the owner's ask changes an earlier step (a longer video, another angle, a new story), go back to that step and come forward again in order: story → shots → voice. The rail follows the files: a shot list older than the story, or a voice made from other words than the shot list, shows as the step to do again. After the shots change, the voice is out of date: say so and offer the voice card again (the current voice first, so keeping it is one click); the owner's pick, or "Make the voice again" in the studio, remakes it. Never go on to the look, images or build with a voice that no longer matches the shots.

## Talking to the owner in the studio
Plain, short sentences. Say what you did and what you need. Show, don't describe: end a step with a block the studio draws. Fenced, JSON inside, paths relative to the video folder:

```pick
{"step": "story", "question": "Which story?", "options": [
  {"id": "a", "title": "The puzzle", "body": "first lines or a summary", "note": "why / trade-off", "recommended": true},
  {"id": "b", "title": "...", "body": "...", "image": "look/blueprint.png"},
  {"id": "c", "title": "...", "body": "...", "audio": "voice/samples/daniel.mp3", "voice": "onwK4e9ZLuTAKqWW03F9"}]}
```
```show
{"items": [{"path": "images/plane.png", "caption": "shot 1"}, {"path": "../../out/<slug>/en/<slug>-en.mp4", "kind": "video"}]}
```
```publish
{"title": "...", "description": "...", "tags": ["..."], "thumbnails": ["publish/thumb-1.png", "publish/thumb-2.png"], "playlist": "...", "schedule": "2026-12-18T12:00:00-05:00"}
```
One `pick` per message, at the end. The owner's pick comes back as a message "Picked: <title>".

Long steps go to the studio, not your shell: the final build, a draft, painting many images, the Shorts, the contact sheet. End your message with a `run` block (one per message; `only` limits images or Shorts to some ids):
```run
{"tool": "build"}
```
Tools: `build`, `draft`, `images`, `shorts`, `sheet`. The studio runs it under Running for you with its own progress, and when it ends you get "The studio finished: …" (or "failed") as the next message: check the result then. Never start a long render yourself and wait on it with `sleep`: the owner's chat is stuck on one line until it ends. In a plain Claude Code session (no studio), run the `vp explainer` command yourself.

## Never
Move on after a failed step ("The studio's job failed"): say what went wrong and wait for the owner to retry. Spend money (voice `--confirm`, paid APIs) or upload: those happen on the owner's click. Commit or push. Edit `picks.json`. Put an unverified claim in the script.
