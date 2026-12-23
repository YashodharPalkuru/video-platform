---
name: video-media
description: Find the real images a video needs before its storyboard is planned: a shot list from the script, photos and footage from free licensed sources, real screenshots of pages and screens, and cutouts, each with a licence record and treated to the channel's style.
---

# Video media

Runs after the script is approved and before Visuals. Visuals then plans scenes around real things instead of drawing everything. Input: `videos/<slug>/script.md` and `beats.md`. Output: files in the channel's media folder (each with its licence record) and `videos/<slug>/media/shots.json` + `media/sheet.png`.

We do not build what already exists. A browser with a padlock, a server rack, a chip, a lab, a standards document, a scientist's portrait: find the real one, then make it ours with a treatment or a cutout. Draw only what has no real picture (an abstract idea, a mechanism inside a machine, a number).

## Channel context (do this first)

Find the channel root (folder with `channel.yaml`, here or above; none: ask which channel). Read `channel.yaml` (`media` block: folder and providers; `content`), `playbook/visuals.md` (how real images are treated on this channel), and `lessons/visuals.md` if present. "Owner" = `content.owner` or the user. Playbook rules win over this skill.

## 1. Shot list

Read the script line by line (one line = one scene, ids from `beats.md`). For every scene whose narration names something real (an object, a place, a person, an organisation's building or document, a product, a screen, a historical moment) write one shot:

```json
{"video": "<slug>", "shots": [
  {"scene": "cold-01", "need": "a real browser address bar with the padlock", "kind": "screenshot", "candidates": []},
  {"scene": "mech-08", "need": "a dilution refrigerator of a quantum computer", "kind": "cutout", "candidates": []}
]}
```

**The style's scenes come first.** When the video has a style (`style.json`), run `npx vp media wants <slug>`: it lists every scene of the style (and every library shot already in `shots.json`) that takes real pictures, what each needs, and whether it has them (`NEED` = required, the upload gate stops the video without them; `want` = the scene draws a stand-in without them, but a finished video gives it the pictures). Add one shot per line it prints, `need` set to its words, before the script's own shots. When Visuals places the scene, the picks go into the shot's `library.props.images` (or `hero`). Run it again after the storyboard: every line should read `ok`.

Kinds: `photo` (object, place, document), `screenshot` (a real page or screen), `cutout` (an object or portrait as a sticker), `footage` (a few seconds of b-roll), `artwork` (a painting or engraving), `map`. Aim for 50-70% of scenes, at least one per section, and at least two cutouts. Write the `need` from the line itself ("the NIST page announcing the three standards", not "NIST"). Several scenes about one thing still get different pictures: the outside of the machine, its chip, the lab, the person who built it, the page that announced it. Quality matters more than run cost: search properly for every shot.

## 2. Find

For each shot, best source first:

1. `npx vp media search "<query>" [--provider nasa,met,smithsonian,loc,commons] [--kind photo|video]`. Public domain and CC0 first, then Commons CC-BY, then Pexels and Pixabay. Try two or three phrasings: the object's proper name, then what it looks like.
2. **Namesake check before you download.** Read each hit's title and page: a search for a named thing often returns another thing with the same name (a footbridge in one city for a sea bridge in another, a namesake ship, a museum's replica). Keep a hit only when its title or description names the subject AND its place, or you can see it is the subject. Then `npx vp media get <n|provider:id> --as <short-name>` downloads it and writes its licence record (`<n>` = row of the last search; `provider:id` works for any recent search). Flag `--people` for a recognisable person and `--logos` for visible brands.
3. Screens: `npx vp media capture <https url> --as <name>` takes a real screenshot of the page with headless Chrome (licence `screenshot`, credited to the site). Use the page the narration is about (the standards page, the company's announcement, a site with HTTPS). The video shows it inside the kit's Browser frame with our own address bar and padlock.
4. Cutouts: `npx vp media cutout <file> --as <name>` cuts the subject out (macOS Vision) and carries the parent's licence. Cut out objects, machines and portraits; keep scenes and places as photos.

Search each shot on its own (its own queries, two or three phrasings, more than one provider). Keep 2-3 candidates per shot, best first, in `candidates` (paths like `media/<file>`).

**Vision check (gate).** Open every candidate (Read the image) next to the scene's line and score it 0-10: 10 = shows exactly what the line says, 6 = clearly the thing, 0 = a namesake (same name, another object or place: check the file's record title and source page), under 6 = related but not it (a generic lock for a line about Chrome's padlock), or unreadable, watermarked, or cluttered. Record `checks: [{file, score, why}]` on the shot and set `pick` to the best. A pick under 6 is not used: search again with better words, try a screenshot of the real page, or drop the shot (`candidates: []`, `note` says why) and let Visuals draw it. Never force a photo onto a scene.

No candidate after three searches: leave `candidates` empty and say why in `note`; Visuals draws that one.

Never: NC, ND, editorial or unknown licences; AI images of real people, places or events; one image for more than two scenes.

## 3. Check and show

1. `npx vp media shots <slug>` is the gate: coverage (50%+), every section, distinct picks, two or more cutouts, every pick vision-checked at 6+, 2-3 candidates for most shots, every file present with an ok licence. Fix every failure it prints and run it again until it passes.
2. `npx vp media sheet <slug>` writes `videos/<slug>/media/sheet.png`. Look at it: is each pick the real thing the line names, sharp enough for 1080p, and free of watermarks and text that fights ours? Replace weak picks.
3. Tell the owner in a few lines: how many scenes have real media, the strongest three picks, and any file that needs them (people, logos, share-alike).

## 4. When there is no real picture

- **Generated pictures** (a mechanism, a hero object with no free photo, an abstract idea): `npx vp explainer image <slug> --out images/<name>.png --prompt "..." [--ref <image>]`. It paints on the owner's plan with the agent `channel.yaml explainer.images` names: `codex` (ChatGPT) or `agy` (Gemini). Both cost nothing per image and are logged in `vp ledger`. The Gemini quota runs out after about a dozen images and comes back a few hours later ("quota is used up"): stop, tell the owner, and offer ChatGPT in Settings; never retry in a loop. Never a generated picture of a real person, place or event shown as real.
- **Hero for a library scene**: a cutout (real or generated) of the shot's object can be the scene's `hero` (video-explainer); the scene grades it to the video's style, so pick the cleanest silhouette, not the prettiest photo. A generated hero is drawn on plain white and keyed to a cut-out with design-studio `packages/video/scripts/hero-cutout.mjs` (it also frames History Comic puppets: 2:3, feet on the bottom edge, shoulder pin at 45% across and 30% down). Draw the style's one spot colour into the picture where the style has one (Manga's ball red): the scene keeps it through its ink grade. Scenes that take several pictures (`images`) want one character drawn the same way in each: same prompt, only the pose changes. Heat Vision photos fill the frame; give each hot spot's place in `values` after the temperatures (x, y as fractions of the frame).
- **Example videos** (the owner gives a link or file for a look, not for footage): run `npx vp style add <link|file>` in the channel. It writes a study in `style/<id>/` (contact sheets, transcript, measured pace) and deletes the video. A video with no captions is transcribed on this computer with whisper (`vp dictation setup` installs it once). Turning a study into a style is video-style's job. Never use frames of someone else's video in ours.

## Fit pass (Visuals runs it; for reference)

After the storyboard exists, every image it shows must be checked for its own scene in its final layout (gate at Visuals): the scene's shot in shots.json carries a `checks` entry for that file at 6+. A scene that now needs a picture the Media step didn't find gets a new shot, searched and checked the same way. The owner can swap any pick for another candidate in the studio's Shots tab.

## How Visuals uses them (for reference)

Treatments come from the brand: `mono` by default, `duotone` for people and places, `print` for documents and engravings, `accent` for the section's hero object; cutouts get a sticker border on any ground. A photo is the subject of its scene or sits beside the explanation (split layout). Diagrams and charts never sit on top of a full-bleed photo.
