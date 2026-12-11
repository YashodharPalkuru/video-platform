#!/usr/bin/env node
// Launcher: registers tsx (resolved from this package, not the caller's folder), then runs the TypeScript CLI.
import {register} from 'tsx/esm/api';
register();
await import('./vp.ts');
