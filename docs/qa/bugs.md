# vp studio: bugs found in QA (15 Dec 2026)

Tested on branch `claude/chat-first-studio` (uncommitted work), video-platform 0.8.0, macOS, Node 23.7, Chrome 159.
Each bug has an automated check in `test/e2e/studio.e2e.mjs` named `[BUG-NN]`, except where noted (BUG-20 to
BUG-25 have no test yet). "Fake Claude" = `test/e2e/fake-claude.mjs` via `STUDIO_CLAUDE_BIN`; every write below sends `x-vp-studio: 1`.

## BUG-01: A malformed JSON body returns 500 instead of 400

Severity: low

Steps:
1. `curl -X PUT -H 'x-vp-studio: 1' http://127.0.0.1:4340/api/channels/engineering-explained/instructions --data-binary '{bad'`

Expected: 400 with a short "the request body is not JSON" message.

Actual: 500 Internal Server Error, `{"error":"Expected property name or '}' in JSON at position 1 ..."}`. Same for every
POST/PUT route (for example `POST .../videos` with `notjson`).

Where: cli/studio.ts:130-134 (`readBody` throws the raw `SyntaxError`, which the handler maps to 500).

Status: fixed (verified). `{bad`, `notjson`, `[1,2` on instructions/videos/models all answer 400 "the request body is not valid JSON". Near it: a body that is valid JSON but not an object still gives 500 (BUG-21).

## BUG-02: The chat route does not check the slug: a `../` slug writes outside the chat folder and starts Claude there

Severity: high

Steps:
1. Studio running (fake Claude is enough).
2. `curl -X POST -H 'x-vp-studio: 1' -H 'content-type: application/json' 'http://127.0.0.1:4340/api/channels/engineering-explained/videos/..%2F..%2F..%2Fqa-escape/chat' -d '{"text":"hello"}'`

Expected: 400 "bad slug", as `GET .../videos/..%2F..%2Fx` already answers; nothing written, no Claude run.

Actual: 200. The chat file is written at `<channel>/qa-escape.json` (outside `out/studio/chat/`; more `../` go further
up, outside the channel), and Claude is started with the prompt "the video folder is videos/../../../qa-escape/", in
`acceptEdits` mode. Anyone who can send the header (this computer, or a paired phone with `--lan` / `--remote`) can
make the studio write a JSON file and point Claude at any folder name.

Where: cli/studio.ts:366-381 (the `videos/<slug>/chat` branch calls `chat.ask` without `files()`/`SLUG`), path built in
cli/studio-chat.ts:39 (`file`). `chat/stop` and `pick` share the unchecked `Ctx`.

Status: fixed (verified). `..%2F` slugs on chat, pick, chat/stop, tools/draft, publish and panel-action all answer 400 "bad video name"; no file written, fake Claude not started.

## BUG-03: Chatting to a video that does not exist starts Claude and makes a ghost chat

Severity: medium

Steps:
1. `curl -X POST -H 'x-vp-studio: 1' -H 'content-type: application/json' http://127.0.0.1:4340/api/channels/engineering-explained/videos/ghost-video/chat -d '{"text":"hello"}'`

Expected: 404 "no video ghost-video" (what `GET .../videos/ghost-video` answers).

Actual: 200; `out/studio/chat/ghost-video.json` is created and a Claude run starts (with real Claude this spends plan
quota) for a video with no folder; the video never appears in the list.

Where: cli/studio.ts:376-381.

Status: fixed (verified). chat, pick, chat/stop, tools/draft, tools/short-upload and publish on `ghost-video` answer 404 "no video ghost-video"; no chat file, no Claude run.

## BUG-04: The chat model accepts non-Claude and flag-like values, which reach `claude --model`

Severity: medium

Steps:
1. `PUT /api/channels/engineering-explained/models` with `{"chat":"codex", ...}` → 200, channel.yaml `explainer.chat: codex`.
2. `PUT` again with `{"chat":"--dangerously-skip-permissions", ...}` → 200.
3. Send any chat message (fake Claude logs its arguments).

Expected: 400 for both: docs/explainer.md and the schema comment say the chat "keeps a Claude Code session: a Claude
model" (Setup offers only Claude models for it), and a model id never starts with `-`.

Actual: both saved. The next run gets `--model codex` (fails at Claude) or `--model --dangerously-skip-permissions`
(logged by the fake: `['--model', '--dangerously-skip-permissions']`). How the real `claude` parses that pair was not
tried (it would need a real run).

Where: src/explainer/config.ts:5 (the pattern allows a leading `-`) and :13 (the refine only rejects values with `:`);
passed on at cli/studio.ts:113.

Status: fixed (verified). chat `codex`/`agy` → 400 "a Claude model"; `--dangerously-skip-permissions`, `-x`, `claude:-x` → 400; also research `-x` and story `codex:--a` → 400. `opus`, `opus[1m]`, `claude:opus`, `claude-opus-5-5`, `fable` still accepted.

Update 21 Dec 2026: the lead may now be any agent (Setup › Models, docs/agents.md), so chat `codex` / `agy` / `codex:<model>` are accepted on purpose and run on that agent. Flag-like values are still refused.

## BUG-05: Analytics returns a breakdown for a video that does not exist

Severity: low

Steps:
1. `GET /api/channels/engineering-explained/analytics?video=no-such-video`

Expected: 404, or `breakdown: null`.

Actual: 200 with `breakdown: {slug: "no-such-video", lines: [... 0 answers ..., 0 images ...]}`.

Where: src/studio/analytics.ts:36 (`focus` used without checking it against `videos`); cli/studio.ts:345-348.

Status: fixed (verified). `video=no-such` and `video=..%2Fx` → 404; a real slug still returns its breakdown.

## BUG-06: Every finished job wakes Claude, even a publish dry run or a QA check

Severity: medium

Steps:
1. Open a video, More for this video › YouTube › **Publish dry run** (or `POST .../panel-action {"ext":"youtube","panel":"publish","id":"dry-run"}`).
2. Wait for the job to finish (under a second).

Expected: a read-only check the owner started is shown under Running for you; Claude is not started (docs: "When a job
ends, Claude is told and carries on" is about the paid voice and uploads it waits for).

Actual: the studio sends "The studio finished: Publish dry run. ... ready: run again with --upload ... Carry on." as the
owner's message and starts a Claude run. Seen once with real Claude during this QA (unintended, ~25 s of Opus,
recorded in the ledger at API value ≈ $0.8): Claude answered "The shorts are rendering again now", tried to copy a
thumbnail, and was blocked by a permission check. If Claude is already busy the same text is added as a note instead.

Where: cli/studio.ts:116-124 (`onDone` asks Claude for every video job, whatever its label).

Status: fixed (verified). YouTube publish dry run from the panel: a studio note "The studio finished: Publish dry run ..." is added and fake Claude is not started (0 runs logged). A stopped job leaves "You stopped: ..." and no run.

## BUG-07: A pick refused because Claude is busy is still recorded

Severity: medium

Steps:
1. A video with an unpicked pick card; send a message so Claude is working (fake Claude: text containing `SLOW`).
2. `POST .../videos/turbine-blades/pick {"message":"<card>","block":0,"option":"a"}`.
3. Stop Claude; pick the same card again.

Expected: either the pick is accepted and Claude hears it when free, or it is refused and nothing changes.

Actual: step 2 answers 409 "Claude is still working on the last message", but `picks.json` already has the pick (it
overwrote the earlier `story` pick in the test copy) and the card is marked picked; Claude never gets "Picked: ...".
Step 3 answers 409 "already picked", so the owner cannot repeat it. For a voice option the paid "Full voice" job is
started before the 409. The app disables pick buttons while Claude works, but a job's end can start Claude between the
last poll and the click (BUG-06).

Where: cli/studio.ts:201-224 (`picks.json` written and the block patched before `chat.ask`, which throws when busy).

Status: fixed (verified). Pick while fake Claude is busy (SLOW) → 409 "Claude is still answering ..."; picks.json byte-identical, card not marked. After Stop the same pick succeeds, is written and Claude hears "Picked: Cut A (shorts)."

## BUG-08: Stop on a running tool job does not stop the work, and the job then reads "Failed"

Severity: high

Steps:
1. Running for you › Tools › **Draft** (or `POST .../tools/draft`).
2. After 2-3 s, press **Stop** on the job (`POST /api/jobs/<id>/stop` → `{"ok":true}`).

Expected: the render stops, no draft is written, the job reads "Stopped", and Claude is not told it failed.

Actual: the log keeps going (`frames 80%`, `frames 90%`, `done out/turbine-blades/en/turbine-blades-en-draft.mp4`)
and the draft file is written; the job ends as **Failed (exit null)**, and Claude gets "The studio's job failed: Build
a draft (exit null) ... Carry on." Only the `node vp.mjs` process gets SIGINT; its children keep running. The same Stop
button is the only way to stop the paid **Full voice** job, so a stop there would likely not stop the spend (not
tried: it needs paid voice).

Where: cli/studio-tools.ts:65 (`stopTree(k, 'SIGINT')`), src/host/os.ts:48-54 (on macOS/Linux `stopTree` is
`child.kill`, no process group), cli/studio-tools.ts:58 (a stopped job is recorded as `failed`).

Status: fixed (verified). Stop on Draft after 3 s: no build.py left running, no draft mp4 written, job reads "stopped" (code null) and the chat gets the note "You stopped: Build a draft." with no Claude run. Stop on Shorts: same, and no `.video.mp4` left. Near it: a stopped Draft still leaves its temporary `...-draft.mp4.video.mp4` (BUG-22).

## BUG-09: The channel menu stays open when you click elsewhere

Severity: low

Steps:
1. Click the channel chip (top right). 2. Click anywhere on the page outside the menu.

Expected: the menu closes (it closes on Escape only when focus is inside it).

Actual: it stays open until the chip is clicked again or a channel is picked.

Where: studio-ui/src/App.tsx:58-72.

Status: fixed (verified). Menu closes on an outside click, after picking a channel, on a second chip click, and the New channel item still navigates.

## BUG-10: Pictures in the chat cannot be opened from the keyboard, and the lightbox ignores Escape

Severity: low

Steps:
1. On a video, Tab through the chat: pictures in show blocks and pick cards are skipped.
2. Click a picture to open the lightbox; press Escape.

Expected: a picture is a focusable control; Escape closes the lightbox (the panel sheet already closes on Escape).

Actual: pictures are `<img onClick>` with no tabindex/role; Escape does nothing; only a click closes the lightbox, and
focus is not moved into it.

Where: studio-ui/src/views/Video.tsx:83 (lightbox), :104 and :133 (`<img onClick>`).

Status: fixed (verified). 7 pictures in the chat are `<button class="pic" aria-label="Open picture: ...">`; Enter opens the lightbox with focus inside, Escape closes it and returns focus to the button, a click also closes it. Contact sheet and panel sheet still close on Escape.

## BUG-11: The message box has no visible keyboard focus

Severity: medium (accessibility, WCAG 2.4.7)

Steps:
1. Start page or a video; Tab into the message box.

Expected: a visible focus indicator (every other control gets the 2 px `:focus-visible` ring).

Actual: the textarea has `outline: none` and the composer's border and shadow do not change (computed: outline `none`,
border `rgb(38, 38, 38)` focused and unfocused).

Where: studio-ui/src/studio.css:79 (`.composer textarea { ... outline: none }`), no `.composer:focus-within` rule.

Status: fixed (verified). Composer border goes from rgb(38, 38, 38) to rgb(255, 255, 255) when the textarea has focus (dark theme).

## BUG-12: `vp explainer shorts <slug> --only <id>` with an unknown id succeeds silently

Severity: low

Steps:
1. In the channel: `vp explainer shorts turbine-blades --only 99`

Expected: an error like "no cut 99 in shorts/cuts.json (cuts: 1, 2, 3)" and a non-zero exit.

Actual: exit 0, no output, nothing made.

Where: cli/explainer.ts:165 (unknown ids are skipped; nothing reports that no cut matched).

Status: fixed (verified). `--only 99` → "No cut 99 in videos/turbine-blades/shorts/cuts.json (cuts: 1, 2, 3)", exit 1.

## BUG-13: An open page gives no sign that the studio server has stopped

Severity: low

Steps:
1. Open a video page. 2. Stop `vp studio`. 3. Wait 10 s (the page polls every 6-8 s).

Expected: a banner like the start-up message "The studio server is not answering ... Start it again with vp studio".

Actual: the page keeps showing the last data with no message; only a click on an action shows an error toast. The
"not answering" page appears only if the very first load fails.

Where: studio-ui/src/App.tsx:80 (`err && !ws`), studio-ui/src/views/Video.tsx:46 (`err && !v`).

Status: fixed (verified). About 4 s after the server is stopped the page shows "The studio server is not answering, so this page may be out of date. Start it again with vp studio." (role alert/status); it goes away after the server is started again.

## BUG-14: A channel made from a studio started on a channel repo disappears after a restart

Severity: medium

Steps:
1. `vp studio --workspace <channel repo>` (or `npx vp studio` inside a channel repo, as docs/studio.md suggests).
2. Setup › New channel › make "Lone Second".
3. Restart the studio.

Expected: the new channel is still listed (docs: "the first channel is created there and workspace.yaml is written
with it").

Actual: the folder `../lone-second` is created next to the channel and listed until the restart, but no
`workspace.yaml` is written, so after the restart only the first channel is listed; the new repo is orphaned.

Where: cli/studio.ts:294 (`if (!loaded.lone) writeFileSync(...)`).

Status: fixed (verified). Lone studio on `qa-lone/bridges`: New channel writes `qa-lone/workspace.yaml` (bridges, lone-new); after a restart both are listed. A studio started on a channel listed by its parent workspace uses that workspace, and its new channel is added there.

## BUG-15: Channels with non-Latin names all get the folder "channel"

Severity: low

Steps:
1. New channel "Мосты" → made as folder `channel`.
2. New channel "Туннели" → 409 "channel is already a channel here".

Expected: a folder name that works for any language (transliterated, or numbered `channel-2`), and an error that
names what the owner typed. The New channel form has no folder field to work around it.

Actual: the second channel cannot be made from the app, and the error mentions a name the owner never typed.
"!!!" also becomes `channel`.

Where: cli/studio.ts:285, src/scaffold/channel.ts:103 (`suggestedDir`).

Status: fixed (verified). "Мосты" → `channel`, "Туннели" → `channel-2`, "!!!" → `channel-3`, "Bridges"/"bridges" → `bridges`/`bridges-2`; "Мосты" again → 409 "Мосты is already a channel here (channel)". A taken explicit folder → 409; `../evil` → 400.

## BUG-16: Two quick changes in Setup › Models: the second save undoes the first

Severity: low

Steps:
1. Setup › Models: change "Second opinion" and then, at once, "Images".

Expected: both values saved.

Actual: the second save sends the models as they were before the first answer came back, so channel.yaml keeps only
the second change (reproduced with Playwright: critic back to its old value).

Where: studio-ui/src/views/Setup.tsx:30, :74, :82 (`saveModels({...s.models, ...})` from the last render).

Status: fixed (verified). Three quick changes (critic, images, research) all saved and shown; restoring them in quick order also kept all three.

## BUG-17: Setup on a phone scrolls sideways when the workspace path is long

Severity: low

Steps:
1. Studio with a long workspace path (here `/var/folders/.../T/vp-studio-e2e-XXXX/ws`); open Setup at 375 px.

Expected: nothing wider than the screen.

Actual: page is 436 px wide; the footer line "video-platform 0.8.0 · <path>" (`span.mono.sm`) does not wrap.

Where: studio-ui/src/views/Setup.tsx:116 (needs `overflow-wrap: anywhere`, as the Folder row has).

Status: fixed (verified). 375 px Setup with a ~140-character workspace path: scrollWidth 375, no text node past the edge.

## BUG-18: A new video shows the storyboard pipeline's panels until shots.json exists

Severity: low

Steps:
1. Start a new video (real Claude run in QA: "Why do bridges have expansion joints?"). 2. Look at "More for this video".

Expected: the explainer panels only (QA, YouTube, Costs), as for a finished explainer; every video the chat makes is
an explainer.

Actual: QA, Icons, YouTube, Shorts, Queue, Costs. Icons/Shorts/Queue are the storyboard tools (for example the scene
Shorts panel, not the explainer's cuts).

Where: cli/studio.ts:88-91 (`isExplainer` needs shots.json, so a new video counts as a storyboard video).

Status: fixed (verified). A new video with only a brief gets QA, YouTube, Costs; `queue/video-queue` and `assets/missing` answer 404 "not for this video".

## BUG-19: Analytics says images were "On your ChatGPT plan" even when the channel paints with Gemini

Severity: low

Steps:
1. Setup › Models › Images: Gemini image (Antigravity) (channel.yaml `explainer.images: agy`).
2. Analytics: the "Images" line of a video's breakdown.

Expected: "On your Google plan" (or the provider recorded in the ledger).

Actual: always "On your ChatGPT plan · N images".

Where: src/studio/analytics.ts:47 (fixed text).

Status: fixed (verified). With `images: agy` the line reads "On your Google (Gemini) plan · 3 images"; with codex "On your ChatGPT plan".

## BUG-20: Saving instructions without a `text` field empties CLAUDE.md

Severity: medium (data loss)

Steps:
1. `curl -X PUT -H 'x-vp-studio: 1' -H 'content-type: application/json' http://127.0.0.1:4340/api/channels/engineering-explained/instructions -d '{}'` (or `-d '"x"'`).

Expected: 400 "text is required"; CLAUDE.md unchanged.

Actual: 200 `{"ok":true}` and CLAUDE.md is overwritten with a single newline (553 bytes → 1 byte in the QA copy).
The app always sends `text`, so this needs a bad client or script, but the channel's instructions are lost with no undo.

Where: cli/studio.ts:335-341 (`String(b.text ?? '')` turns a missing field into an empty file).

Status: fixed: the route refuses a body without `text` (400) and leaves CLAUDE.md alone. Test [BUG-20].

## BUG-21: A JSON body that is not an object still returns 500

Severity: low

Steps:
1. Send `null` (or `[]`) as the body to `PUT .../models`, `PUT .../instructions`, `PUT .../profile`, `POST .../videos`,
   `POST .../videos/turbine-blades/chat`, `POST .../panel-action`, `POST /api/channels`.
2. Send `PUT .../profile` with `{"name":"QA","country":"USA","language":"en"}` (no `audience`).

Expected: 400 with a short message (BUG-01's fix covers bodies that do not parse).

Actual: 500 with the TypeError text, for example `Cannot read properties of null (reading 'voice')` or
`Cannot read properties of undefined (reading 'country')`. `pick` and `publish` with `null` answer 409 with the same
TypeError text. Nothing is written as far as checked.

Where: cli/studio.ts:136-141 (`readBody` returns any JSON value), then each route reads fields from it;
src/studio/profile.ts:57 (`p.audience[k]`).

Status: fixed: `readBody` refuses `null`, arrays and other non-objects (400), and the profile without `audience` is a 400. Test [BUG-21].

## BUG-22: Stopping a Draft or Build leaves its half-made `.video.mp4` behind

Severity: low

Steps:
1. Running for you › Tools › Draft; press Stop after 3 s.
2. `ls out/turbine-blades/en/`

Expected: no leftover file (the Shorts render now removes its temporary file when stopped).

Actual: `turbine-blades-en-draft.mp4.video.mp4` (1.7 MB, time of the Stop) stays. The next build overwrites it, but it
fills the folder and looks like an output.

Where: cli/explainer/build.py:206-236 (`build()` has no SIGTERM handler/`atexit` cleanup; the shorts path at :266-269
has one).

Status: fixed: `build()` removes its silent video on Stop (SIGTERM) or any exit, like Shorts. Checked by stopping a draft build: nothing left.

## BUG-23: Publish and Short upload can be started twice for the same card or Short

Severity: medium (was Question 1; confirmed in the code, not by running an upload)

Steps:
1. A publish card already sent (`sent` set), or a Short with `uploaded` in cuts.json.
2. Send `POST .../publish` for the same card again, or `POST .../tools/short-upload {"short":"1"}` again (two tabs, a retry).

Expected: 409 "already sent / already uploaded".

Actual (code): `publish` checks the card exists and the video is built, then rewrites pack.md and starts
`vp publish --upload`; it never reads `b.sent`. `short-upload` checks only that the cut and file exist, then starts an
upload with `--new-upload`; it never reads `cut.uploaded`. Not run: it would upload.

Where: cli/studio.ts:237-252, :421-426.

Status: fixed: a publish card that was sent refuses another upload (409) unless that upload failed or was stopped; a Short that is uploaded, or whose upload is running or done, refuses another (409). Checked in code only, since a real try would upload.

## BUG-24: The profile API stores a three-letter country

Severity: low (was Question 3)

Steps:
1. `GET .../settings`, set `profile.audience.country` to `"USA"`, `PUT .../profile` with that profile.

Expected: 400 "two-letter country code", as New channel says.

Actual: 200 and channel.yaml gets `country: "USA"` (restored to "US" after the test).

Where: src/studio/profile.ts:57 (upper-cases but does not check the length).

Status: fixed: the profile refuses a country that is not two letters (400). Test [BUG-24].

## BUG-25: `vp explainer status` on an unknown video exits 0

Severity: low (was Question 4)

Steps:
1. In the channel: `vp explainer status no-such-video`

Expected: "no video no-such-video" and a non-zero exit (as `check` does).

Actual: prints an empty rail ("Publish you pick Title, thumbnail, upload", "Shorts you pick") and exits 0.

Where: cli/explainer.ts (status command).

Status: fixed: `vp explainer status <unknown>` says the video does not exist and exits 1. Test [BUG-25].

## BUG-26: A Short upload reused the long video's title, chapters and captions, and overwrote its record

Severity: high (found while preparing a real private upload, 15 Dec 2026)

Steps: `vp publish turbine-blades --new-upload --video out/.../turbine-blades-short-1.mp4` (what the studio's Short
Upload ran), dry run.

Expected: the Short's own title, a short description, no caption track (captions are burned in), and the long
video's `youtube.json` left alone.

Actual: the long video's title and full description with 5 chapters, the long video's 80 s SRT on a 45 s Short, and
the record written to `youtube.json` `uploads.en`, replacing the long video's upload record.

Where: cli/studio.ts (short-upload args), src/youtube/plan.ts, cli/publish.ts.

Status: fixed: `vp publish <slug> --short <id>` builds the Short's own metadata and records it in
`publish/youtube-short-<id>.json`; the studio's Short Upload uses it and refuses a Short that is already uploaded.
Unit test "plan: a Short has its own title and record…".

## BUG-27: A phone opening the pairing link from the camera or a chat app reads "not paired"

Severity: high (found by the owner on a phone, 15 Dec 2026)

Steps: `vp studio --lan`, open the pairing link on a phone from the camera or a chat app.

Expected: the phone is paired and the studio opens.

Actual: "This device is not paired". `/pair` set a `SameSite=Strict` cookie on a 302 redirect, and a Strict cookie set
during a navigation that started on another site is not sent with the redirected request.

Where: cli/studio.ts (`/pair`).

Status: fixed: `/pair` answers with a short "Paired" page that moves on to `/` (a same-site navigation, so the cookie
goes with it). Checked by opening the link from another site in Chrome; test/host.test.ts updated.

## BUG-28: The mic does nothing on a phone over the Wi-Fi link

Severity: medium (found while checking dictation, 15 Dec 2026)

Steps: `vp studio --lan`, open the studio on a phone, press the mic.

Expected: dictation, or a clear way to dictate.

Actual: browsers give speech recognition only to secure pages (https or localhost). The Wi-Fi link is plain http, so
the mic either did nothing or reported a generic "not allowed".

Status: fixed: on an insecure page the mic stays visible but explains what works there (the phone keyboard's own mic,
or Tailscale over https); Setup says the same. Checked in Chrome on the Wi-Fi address.

## BUG-29: The dictation language cannot be changed

Severity: low

Actual: the language picker went with the old profile menu; the app always used English (India), and an error message
still pointed to the "profile menu".

Status: fixed: Setup › Talk instead of type › Dictation language (kept in this browser); the message points there.

## BUG-30: Codex images land in a nested folder and the tool says "no image came back"

Severity: high (found in a real run)

Actual: `vp explainer image(s)` told Codex to save to a path relative to the channel (`videos/<slug>/images/x.png`)
while running Codex inside the image's own folder, so every file was saved several folders too deep and every image
was reported as failed. Claude had to find the files and repoint shots.json by hand.

Status: fixed: the prompt now gives the absolute path, and if an agent still saves the file under its own folder, the
tool finds the new file with that name and moves it into place. Checked with a stand-in Codex both ways.

## Questions

Update after the second round of fixes (15 Dec 2026): 2 fixed (only the newest card for a step can be picked; older
ones say a newer card replaced them, and the server refuses them with 409); 5 fixed (the breakdown opens on the video
changed last); 8 fixed (the chat records which folder its Claude session belongs to; a copied chat starts a new
session). Still open as questions: 6 (dry run vs the card's thumbnail) and 9 (`/api/setup` takes about 1 s).

Things seen or suspected but not confirmed, mostly because confirming would need an upload or paid voice.
Dictation itself (speech turned into text) still needs a person and a microphone: the mic starts listening in Chrome
on the studio computer, but headless Chrome gets no text back from the speech service.
Re-check after the fixes (15 Dec 2026): 1 → BUG-23, 3 → BUG-24, 4 → BUG-25, 7 → BUG-22 (Shorts now clean up; Draft does
not), 10 fixed (the prompt names `.../vp-studio-test/skills/video-explainer/SKILL.md`). 2, 5, 6, 8 and 9 are unchanged and
stay questions (5: the default breakdown is now the brand-new `how-does-a-lock-gate-work`; 9: `/api/setup` took 1.07 s).

1. **Double upload.** `POST .../publish` never checks whether the card was already sent (`b.sent`), and
   `POST .../tools/short-upload` does not check `uploaded`. A second request (two tabs, a retry) would start a second
   upload. Not tried: it would upload. (cli/studio.ts:227-245, :402-408)
2. **Old paid cards stay live.** A voice pick card in an earlier message keeps its "Pick this" buttons after later
   steps; picking it (after the confirm) would start a new paid full voice. Intended?
3. **Profile API vs New channel.** `PUT .../profile` accepts `country: "USA"`, which New channel refuses ("two-letter
   country code"). The profile is not editable in the app today (Setup shows audience read-only), so this only
   matters for the API.
4. `vp explainer status <unknown-slug>` exits 0 and prints an empty rail; `check` says the file does not exist (exit
   1). Should status say "no such video"?
5. Analytics opens the breakdown of the alphabetically first unpublished video, not the latest one.
6. The YouTube panel's dry run warns "no thumbnail" while the publish card picks a thumbnail at upload time
   (`--thumbnail`); the dry run does not show what the card would send.
7. After a stopped Shorts render, `out/<slug>/shorts/<slug>-short-1.mp4.video.mp4` was left behind (seen once, after
   the unintended real Claude run in BUG-06 was stopped).
8. A copied channel keeps the chat's Claude `session` id, so the copy resumes the original video's Claude session
   (that is how the unintended run in BUG-06 continued the original conversation). Worth a note in the docs, or a
   check that the session belongs to this folder.
9. `GET /api/setup` blocks the whole server for ~1.5-1.8 s (synchronous `--version`/`auth status` checks); every
   other request waits meanwhile.
10. The first prompt names the skill as `.../vp-studio-test//skills/video-explainer/SKILL.md` (double slash). Harmless.
