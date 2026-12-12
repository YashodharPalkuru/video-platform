# Media: real images, footage and GIFs

Real images make a frame specific: the actual engine, the archive photo, the person who built it. `vp media` finds them, downloads them, records the licence next to each file and blocks anything a monetised channel can't use. The kit (@studio/video-core `Photo`, `Cutout`, `Broll`, `Gif`) draws them with brand treatments, so every image maps onto two brand colours.

## Flow

```
vp media search "saturn v launch" --kind photo     # NASA, The Met, Commons, LoC, Pexels, Pixabay
vp media get 3 --as saturn-v                       # public/media/saturn-v.jpg + saturn-v.json (licence record)
# storyboard: {"component": "Photo", "props": {"src": "media/saturn-v.jpg", "treatment": "mono", "credit": "NASA"}}
vp media check my-video                            # gate: exit 1 fail, 3 needs a person, 0 ok
vp media credits my-video                           # lines for the description and the Sources card
```

Paid stock, your own photos and AI images: `vp media add <file> --licence paid --service Storyblocks --plan "Unlimited"`, `--licence own`, `--licence AI --ai <tool>` (add `--realistic` if it could pass for a real photo). A derived file (cutout, halftone) is `vp media add cut.png --from saturn-v.jpg --cutout`: it inherits the parent's licence.

## Paid stock inbox

Storyblocks, Adobe Stock and iStock files are downloaded by a person in the browser (Envato forbids automation). Drop them in `public/media/inbox/` and record them all at once: `vp media inbox --service Storyblocks --plan "Unlimited"`. Each file moves into `public/media/` with a `paid` record (service, plan, date).

## AI props (non-realistic only)

`vp media ai-brief "a vacuum tube" --style engraving|sticker|flat|blueprint` prints a prompt for an illustration nobody could take for a photo: one object, plain background, no text, no logos, no real people. A subject that asks for a realistic image ("photorealistic", "cinematic", "portrait of <Name>") is refused. Generate it with any image model, then `vp media add <file> --licence AI --ai <tool>`. No paid image API is called from the platform.

## Licence policy (`src/media/licence.ts`)

| Licence | Verdict | Credit |
|---|---|---|
| PD, CC0, Pixabay, own, paid (service recorded), AI non-realistic (tool recorded) | ok | no |
| CC BY, NASA, Pexels, Unsplash | ok | yes |
| CC BY-SA, rights-check (LoC), recognisable people, prominent logos, realistic AI | **pause**: a person checks, then `vp media clear <file> --by <name>` | yes |
| CC BY-NC, CC BY-ND, editorial-only, unknown, no record | **block** | — |

A clearance lifts a pause, never a block. A missing source URL (except own/AI) pauses.

## Sources (checked 12 Dec 2026)

| Source | Cost | Licence | API |
|---|---|---|---|
| NASA Image and Video Library | free | generally not copyrighted; no endorsement, no NASA insignia | yes, no key |
| The Met Open Access | free | CC0 for public-domain works | yes, no key |
| Wikimedia Commons | free | per file (PD … CC BY-SA … NC) | yes, no key |
| Library of Congress | free | varies per item → `rights-check` | yes, no key |
| Pexels | free | free commercial use; API terms ask for a credit link | key `PEXELS_API_KEY`, 200 req/h, 20k/month |
| Pixabay | free | free commercial use, credit optional; cache 24 h, no hotlinking | key `PIXABAY_API_KEY`, 100 req/60 s |
| Storyblocks, Adobe Stock, iStock | paid | per plan | no automation here: download in the browser, `vp media add` |
| Envato Elements | paid | per item | **no API; automated access not allowed** |

## Network

Searches and downloads run where `vp` runs. A proxy that blocks these hosts shows `skipped <provider>: HTTP 403` or `fetch failed`; run on a machine that can reach them (the studio on the Mac), the rest of the pipeline is offline.

## Gate placement

`vp media check` belongs right after Visuals (the storyboard names the files) and again before upload. Exit 3 is a pause for a person, like a sign-off: Autopilot must not clear it.

## YouTube

Realistic synthetic images or video need the "altered or synthetic content" disclosure on upload; `vp media credits` prints the reminder when any record says `ai.realistic`.
