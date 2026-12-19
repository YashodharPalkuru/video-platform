---
name: video-localize
description: Adapt an approved base-language storyboard into natural spoken versions in the channel's other languages (channel.yaml languages): fill narration and on-screen text, keep markers, flag long and low-confidence lines.
---

# Video localizer

Runs after the base-language storyboard (`meta.base`, usually English; written by video-visuals) validates. Output goes to the **free draft voice** first (`vp voice <slug>`, no credits) so timing and length can be checked, then a **native-speaker read-through, which is mandatory**. Only after that read-through may the owner run `vp approve <slug> script` for the language and paid voice be spent (`vp voice <slug> --final`). This skill drafts; it does not sign off.

Target languages: `meta.langs` of the storyboard (subset of `channel.yaml languages`) minus the base language (`meta.base`, from `channel.yaml baseLanguage`, default English). "English" below means the base language.

## Channel context (do this first)

Find the channel root (folder with `channel.yaml`, here or above; none → ask which channel). Read `channel.yaml` (audience, languages, units, `content`, `factcheck`), then `playbook/localize.md` if present (channel rules; they override defaults below), then `lessons/script.md` (`confirmed` = rule, `candidate` = note). "Owner" = `content.owner` or the user. See the platform `skills/README.md` for the layout.

Per language, the channel keeps `playbook/localize/style-<lang>.md` (register, sentence patterns, do/don't) and one `playbook/localize/glossary.json` (fixed term choices per language: reuse, extend, never contradict). Missing style file for a language: write one first from the method below and ask the owner to review it.

Files here: `validate.py` (checks), `merge.py` (drafts → localized storyboard + `review.md`).

Output in `videos/<slug>/localize/`:
1. `storyboard.json` itself gets every target-language field (merge.py writes them; Voice and Render read only this file, and refuse a language whose narration is missing). `<slug>.localized.json` is a copy for review. Never leave translations only in the copy.
2. `review.md`: one row per scene and language: confidence, length ratio, flags, the decision behind each adaptation, a blank reviewer column.
3. Validator output pasted at the end of `review.md`.

Each run rewrites `review.md` to the current state: no notes left over from an earlier round (resolved conflicts, decisions already made). Pronunciation is checked later, at the Voice step; list risky words (acronyms, names) in `review.md` for it, but do not generate voice here.

Workflow: write `adaptations.md` → one draft per language (`draft-<lang>.json`: `{lang, title, scenes:[{id, narration, text:{key:..}, confidence, note}]}`; languages can be drafted in parallel) → `python3 merge.py <storyboard> <out_dir> draft-<lang>.json ...` → tighten lines flagged >1.5× → re-run merge → `vp validate <slug>` and `vp check <slug>`.

## Method

1. **Read the whole base script first.** Note the running example, callbacks, puzzles and payoffs; they must survive even if sentences change.
2. **Decide adaptations once, for the whole video**, at the top of `review.md`:
   - Units: never retype a number with a unit. Keep the quantity token: `{q:key}` in narration is spoken in the language's system (`channel.yaml units`); in `text` it renders both systems (the language's own first). When the unit word must inflect in the sentence, use `{q:key:n}` (number only) and write the unit word yourself. A hand-typed unit is a `vp validate` warning; fix it with a token. Keep toy-model arithmetic consistent.
   - Unit-dependent analogies (thunder: a mile every 5 s) are scenes marked `manualUnits`: write a version in the language's system instead of converting.
   - Familiar comparisons: swap a reference only when it would not land for this audience. Keep people, dates and places of the real story.
   - Sourced numbers must still match the source after conversion.
3. **Write each scene as speech**, the way the narrator would say it to a friend. Meaning, not words. Sentence breaks may move; scene boundaries may not.
4. **Terms.** Use the word viewers actually say; in many languages tech talk keeps the English noun. Never use textbook coinages nobody says aloud. One choice per term, recorded in the glossary.
5. **Markers.** Every `{#name}` in the base language appears exactly once in the same scene, directly before the word with the same meaning. Order may change (the validator warns); never drop, rename or move one across a sentence with a different meaning.
6. **On-screen text.** If `channel.yaml screenText` (or the storyboard's `meta.screenText`) is `base`, every language shows the base-language picture: do not translate `text`, leave it as it is, and translate only narration and the title. Otherwise: as short as the base text (it must still fit at the channel's type sizes without covering the hero); ≤6 words, short noun phrases. Keep symbols, numbers and formulas unless a unit changed. Keep proper nouns and acronyms. Check the channel's fonts cover the script. Library scenes (`library.props` in shots.json) carry their own words: translate `title`, `sub`, `items` and `label` per language like any on-screen text, keep `values` as numbers. The video kit (0.19 or later) draws Telugu and Devanagari with its own Noto fonts; check a rendered frame of each library shot in the new language for overflow, since Telugu runs wider than English.
7. **Props.** A unit or number in `props` (not through `$text` or a quantity) can't be localized here; list each under "Prop conflicts" in `review.md`.
8. **Length.** `validate.py` estimates spoken length from syllables and flags scenes >1.25× the base language (warn) or >1.5× (flag). Rates are uncalibrated until real voice exists: recalibrate from voice manifests. Shorten by cutting filler, then by moving meaning to on-screen text. Never cut a fact or a payoff.
9. **Confidence** per line: `high` plain statement; `med` rephrased idiom, converted number or disputable term; `low` wordplay, rhythm-dependent punchline, callback tied to English wording, unsure term. Always give the reason.
10. **Self-check:** read each language straight through. One person talking? Callbacks intact? Sting still a sting?

## Rules

- Same register throughout, as the style file says.
- Keep the base script's rhythm where possible: short punch after a dense line.
- Numbers as digits in narration (TTS reads them); spell out only for a known TTS misread (note it).
- No new facts, opinions, jokes or nationalism. No greetings the base script doesn't have.
- Proper nouns: standard spelling in the target script; keep brands and acronyms as in the base text on screen.
- Do not edit the base language; note problems in `review.md`.
- Native-speaker review (`translation-<lang>` sign-off in `claims.json`) before paid voice. `vp check <slug> --stage voice` enforces it.

Also:
- On-screen words keep the base sizes (the platform standard `docs/standard.md` and the channel's `standard.doc` set them). If a translated keyword or label is too wide to sit beside its object without covering it, shorten it (1-3 words); never shrink the type.
- Every `{#marker}` from the base language must be in each language before the draft voice: missing markers give rough on-screen timing.
- Voices for a language: `vp voices list --lang <lang>` and `vp voices find "<what the narrator needs>" --lang <lang>` (both free, with previews). Spending on voice is the owner's.
- A video with a style (`style.json`): its `fonts` name the face for each script (latin, devanagari, telugu). Check translated on-screen words render in that face; a missing glyph is a blocker, not a fallback.
- YouTube audio tracks: `vp youtube dub <slug> --lang <lang>` writes a language render's sound as WAV for YouTube Studio (the owner uploads it).
