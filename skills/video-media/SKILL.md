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

Kinds: `photo` (object, place, document), `screenshot` (a real page or screen), `cutout` (an object or portrait as a sticker), `footage` (a few seconds of b-roll), `artwork` (a painting or engraving), `map`. Aim for 40-60% of scenes, at least one per section, and at least two cutouts. Several scenes about one thing still get different pictures: the outside of the machine, its chip, the lab, the person who built it.

## 2. Find

For each shot, best source first:

1. `npx vp media search "<query>" [--provider nasa,met,smithsonian,loc,commons] [--kind photo|video]`. Public domain and CC0 first, then Commons CC-BY, then Pexels and Pixabay. Try two or three phrasings: the object's proper name, then what it looks like.
2. `npx vp media get <n> --as <short-name>` downloads a hit and writes its licence record. Flag `--people` for a recognisable person and `--logos` for visible brands.
3. Screens: `npx vp media capture <https url> --as <name>` takes a real screenshot of the page with headless Chrome (licence `screenshot`, credited to the site). Use the page the narration is about (the standards page, the company's announcement, a site with HTTPS). The video shows it inside the kit's Browser frame with our own address bar and padlock.
4. Cutouts: `npx vp media cutout <file> --as <name>` cuts the subject out (macOS Vision) and carries the parent's licence. Cut out objects, machines and portraits; keep scenes and places as photos.

Keep up to three candidates per shot, best first, in `candidates` (paths like `media/<file>`), and set `pick` when one is clearly right. No candidate after three searches: leave `candidates` empty and say why in `note`; Visuals draws that one.

Never: NC, ND, editorial or unknown licences; AI images of real people, places or events; one image for more than two scenes.

## 3. Check and show

1. `npx vp media shots <slug>` is the gate: coverage, every section, distinct picks, two or more cutouts, every file present with an ok licence. Fix every failure it prints and run it again until it passes.
2. `npx vp media sheet <slug>` writes `videos/<slug>/media/sheet.png`. Look at it: is each pick the real thing the line names, sharp enough for 1080p, and free of watermarks and text that fights ours? Replace weak picks.
3. Tell the owner in a few lines: how many scenes have real media, the strongest three picks, and any file that needs them (people, logos, share-alike).

## How Visuals uses them (for reference)

Treatments come from the brand: `mono` by default, `duotone` for people and places, `print` for documents and engravings, `accent` for the section's hero object; cutouts get a sticker border on any ground. A photo is the subject of its scene or sits beside the explanation (split layout). Diagrams and charts never sit on top of a full-bleed photo.
