#!/usr/bin/env node
// Launcher. The platform itself runs as compiled JS (dist/, built by `npm run build`, shipped in the package);
// in a source checkout without dist/ it runs cli/vp.ts. tsx is still registered because the CHANNEL's own files
// (remotion/registry.tsx etc.) are TypeScript and the CLI imports them.
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {register} from 'tsx/esm/api';
process.env.VP_BIN ??= fileURLToPath(import.meta.url); // the batch queue starts jobs with this same launcher
register();
const src = new URL('./vp.ts', import.meta.url);
const dist = new URL('../dist/cli/vp.js', import.meta.url);
await import((existsSync(src) && !process.env.VP_USE_DIST ? src : dist).href);
