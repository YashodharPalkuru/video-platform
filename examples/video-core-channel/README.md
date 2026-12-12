# Example: a channel on design-studio video-core

Acceptance test for the platform (phase 4): a second, non-Bit channel ("Kitchen Physics", English + Spanish) made only from `@studio/video-core` components and `vp`. Its own brand colour (teal) goes through `VideoProvider colors`.

- `remotion/registry.tsx`: video-core `Title`, `BigNumber`, `BarChart`, wrapped in `msTimes()` (the platform resolves `at` to frames; video-core reads numbers as ms).
- `remotion/index.tsx`: `createVideoRoot` + `VideoProvider` per scene, fonts via `loadFonts()`.
- `package.json` needs `"type": "module"`.

`videos/microwave` (13 scenes, 4 sections, ~70 s) is the `vp shorts` test video: `npx vp voice microwave --provider espeak && npx vp shorts microwave --stills`.

Not run in CI: `@studio/video-core` is not published yet. Tested 11 Dec 2026 against design-studio PR 35 (`npm run build:lib`): `vp channel`, `validate`, `check`, `stills` for en and es pass.

```sh
npm install
npx vp validate kettle && npx vp stills kettle
```
