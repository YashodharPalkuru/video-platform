---
name: video-template
description: Write a video template (the reusable recipe for a kind of video: format, look, voice, music, pacing, structure, rules) from a finished video's chat and files, from an example video someone else made, or from a conversation with the owner.
---

# Video template

A **template** is the recipe for a *kind* of video, so the next video on a different topic comes out the same way. It is not about one topic. It is a **style** (how it looks, moves and sounds: the platform's `templates/styles/<id>`) plus a **format** (what the video does, in what order, at what pace: `templates/formats/<id>`) plus this kind of video's own rules (platform `docs/styles.md`). Name the style and the format by id; do not describe in prose a look the style already holds (palette, fonts, camera, transitions, sound). The template keeps only what is its own: the hero object, recurring devices, voice, music, structure, the owner's rules and what they liked and turned down. Templates live in the workspace, `templates/<id>/template.md` (plus `previews/`), so every channel can use them. A video started from one gets its own copy, `videos/<slug>/template.md`, and its Claude reads it before the topic step (see video-explainer).

Output: one Markdown file, exactly the shape under **The template**, every section filled with concrete choices.

## Channel context

Templates are workspace-wide, but read the channel you start from (`channel.yaml`, `CLAUDE.md`, `playbook/`) so the template does not fight it. When the channel and a template differ, the template describes the kind of video and the channel keeps its own audience, languages and rules.

## Three ways in

### 1. From a finished video (its chat)
The owner liked how a video turned out. Read, in the video folder: `brief.md`, `story.md`, `shots.json`, `style.json`/`style.md` (its `id` is the template's style), `format.md`/`format.json` (its `id` is the format), `look.json`, `ink.json`, `music.json`, `picks.json`, `picks-history.json`, `voice/`, the series bible if it is an episode, and **the studio chat** (`out/studio/chat/<slug>.json`): every message, every pick card, what was chosen and **what was turned down, and why**. Turned-down options are as useful as picks. Note when the owner changed direction mid-way (for example, stills first, then 3D, then comic): the template starts where they ended up. Look at a few rendered frames (`videos/<slug>/scenes/<shot>/*.png`) to describe the look as it really is, not as planned. Where the video departed from its style (an extra colour, a device of its own), write that in the template as an exception, not as a new look.

### 2. From an example video (someone else's)
The studio studies it first (`vp style add <link|file>`): `style/<id>/` holds contact sheets (`sheet-*.jpg`, frames across the whole video), `transcript.txt` and `style.md` (structure, hook, script, voice, look, sound, pace). Look at **every** contact sheet. Work out how it was made: the format (live action, stock footage, motion graphics, 2D or 3D animation, whiteboard, comic, screen recording), the shot types and how often they change, the type and colour, the narrator's delivery and pace (words per minute from the transcript and duration), how music sits under the voice, the structure (hook, acts, recap, ending) with rough timings.
Borrow **techniques**, never identity: no characters, mascots, logos, catchphrases, names, intros or music that belong to the creator. Say in **Rules** what not to copy. When the video's method is unclear from the frames, say so rather than guess.
Then find its style in the library: `vp styles suggest "<what the example shows, in plain words>"` and `vp styles` (every style by shelf, with what it is best for). When one fits, name it and write only the differences. When the example's look is **not** in the library, hand off to the **video-style** skill: it makes a platform style from an example video (and audits existing styles). Name that new style in the template once it exists; until then write `style: (new, from video-style)` and describe the look briefly so video-style has a start.

### 3. By conversation
Ask the owner, **two or three questions at a time**, in plain words, offering a default for each so they can just say yes:
1. What kind of video, for whom, and how long?
2. What it looks like: a style from the library (`vp styles`; offer the top 3 from `vp styles suggest "<their kind of video>"`), or an example video to learn one from (then video-style). Which format (`templates/formats/`; default `explainer`)?
3. The voice: calm or energetic, which narrator, how fast?
4. Music and sound: mood, how loud under the voice, sound effects or none.
5. The structure: how it opens (a contradiction, a question, a cold open on a number), acts, recap, how it ends.
6. Rules: anything it must always or never do.
Stop asking when you have enough for every section (usually two or three rounds), or when the owner says to write it. Then write the template; missing answers get sensible defaults, marked "(default)".

## The template

The header decides. Every video made from the template takes `format`, `style`, `guests`, `host`, `plan` (where a host on screen sits; ignored for voice-only), `voice` and `music` as they are, and the owner is not asked again, so name only what was really chosen, with ids that exist (`vp styles`, `templates/formats/`, `vp voices list`). Leave out a line nobody decided: that one is asked for each video. No `guests` line means any style. The studio refuses a name it does not know.

```
---
title: <a short name for this kind of video>
summary: <one sentence: what a video made from this template is like>
from: <made from the video "<title>" | learned from an example video "<title>" | written with the owner>
format: <id from templates/formats/>
style: <id from templates/styles/ that can hold a whole video>
guests: <style ids single shots may borrow, comma separated; all = any style>
host: voice-only
plan: swap
voice: <the voice's id, then its name>
music: <mood, instruments and tempo in one line; none = no music>
---
# <title>

## What kind of video
## Format
(the format by id, e.g. "Format: `explainer` (templates/formats/explainer)", then only what this kind of video changes: length, sections, pace; and how one shot is built here)
## Look
(the style by id, e.g. "Style: `comic` (templates/styles/comic)", any guest styles it uses and for what, then only what is its own: the hero object, recurring visual devices, exceptions to the style and why)
## Voice
(narrator by name and provider if known, delivery, words per minute, reading level)
## Music and sound
(mood, level under the voice, sound effects)
## Pacing and length
(target length, seconds per shot, how fast ideas land)
## Structure
(the beats in order with rough timings: open, question, acts, recap, ending)
## Shots
(the shot types that work, roughly how many, how they vary)
## Rules
(always / never; the facts rule; what not to copy from an example)
## What the owner liked and turned down
(concrete choices and the reason, when known)
```

## Checklist
- [ ] Every section filled; numbers, names and lengths, not adjectives.
- [ ] The header names the style and format by id, and only what was really chosen; nothing the style already holds is repeated; a look not in the library went to video-style.
- [ ] Nothing about one topic: no facts, numbers or story from the source video.
- [ ] From an example video: techniques only; the creator's identity stays theirs (named in Rules).
- [ ] From a chat: the final direction, with turned-down options and reasons.
- [ ] Short sentences, no filler. The owner reviews and edits it before it is saved.
