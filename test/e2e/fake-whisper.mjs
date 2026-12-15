#!/usr/bin/env node
// Stand-in for whisper-cli in the e2e: checks it got a 16 kHz wav from ffmpeg, then "hears" a fixed sentence.
import {readFileSync} from 'node:fs';
const a = process.argv.slice(2);
const wav = readFileSync(a[a.indexOf('-f') + 1]);
if (wav.toString('ascii', 0, 4) !== 'RIFF' || wav.readUInt32LE(24) !== 16000) { console.error('not a 16 kHz wav'); process.exit(1); }
console.log(' make the title shorter [BLANK_AUDIO]');
