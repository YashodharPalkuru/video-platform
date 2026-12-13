/**
 * Local media tools for the Media step, all free and on this computer:
 *   cutout  - subject cut out of a photo by macOS Vision (cli/cutout.swift, compiled once to ~/.cache/vp/cutout)
 *   capture - a real screenshot of a web page by headless Chrome (REMOTION_BROWSER, Google Chrome, or Chromium)
 *   sheet   - a labelled contact sheet of the media a video's shot list picked (ffmpeg)
 */
import {execFileSync} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {homedir, tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));

/** Build a Vision tool (cli/<name>.swift) once. Command Line Tools 16+ ship a duplicate SwiftBridging modulemap; an overlay hides it. */
export const swiftTool = (name: string) => {
  const bin = join(homedir(), '.cache', 'vp', name);
  if (existsSync(bin)) return bin;
  if (process.platform !== 'darwin') throw new Error(`${name} needs macOS (Vision framework)`);
  mkdirSync(dirname(bin), {recursive: true});
  const src = join(HERE, `${name}.swift`);
  try {
    execFileSync('swiftc', ['-O', src, '-o', bin], {stdio: 'pipe'});
  } catch {
    const tmp = mkdtempSync(join(tmpdir(), 'vp-swift-'));
    const empty = join(tmp, 'empty.modulemap');
    writeFileSync(empty, '');
    const overlay = join(tmp, 'overlay.yaml');
    writeFileSync(overlay, JSON.stringify({version: 0, 'case-sensitive': 'false', roots: [{type: 'file', name: '/Library/Developer/CommandLineTools/usr/include/swift/module.modulemap', 'external-contents': empty}]}));
    try { execFileSync('swiftc', ['-O', '-Xcc', '-ivfsoverlay', '-Xcc', overlay, '-vfsoverlay', overlay, src, '-o', bin], {stdio: 'pipe'}); }
    finally { rmSync(tmp, {recursive: true, force: true}); }
  }
  return bin;
};
export const cutoutTool = () => swiftTool('cutout');

/** Cut the main subject out of `input` into a transparent PNG at `output`. */
export const cutout = (input: string, output: string) => execFileSync(cutoutTool(), [input, output], {encoding: 'utf8'}).trim();

const CHROMES = [
  process.env.REMOTION_BROWSER,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/opt/pw-browsers/chromium',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
];
export const chromeBin = () => {
  const b = CHROMES.find((x) => x && existsSync(x));
  if (!b) throw new Error('no Chrome found for vp media capture: set REMOTION_BROWSER to a Chrome or Chromium binary');
  return b;
};

/** Screenshot a page as a real browser shows it (no browser bar: the video frames it in its own Browser chrome). */
export const capture = (url: string, output: string, o: {width?: number; height?: number; waitMs?: number} = {}) => {
  if (!/^https?:\/\//.test(url)) throw new Error(`capture needs an http(s) URL, got ${url}`);
  const prof = mkdtempSync(join(tmpdir(), 'vp-cap-'));
  try {
    execFileSync(chromeBin(), ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
      `--user-data-dir=${prof}`, `--window-size=${o.width ?? 1600},${o.height ?? 1000}`, `--virtual-time-budget=${o.waitMs ?? 6000}`,
      `--screenshot=${resolve(output)}`, url], {stdio: 'pipe', timeout: 60_000});
  } finally { rmSync(prof, {recursive: true, force: true}); }
  if (!existsSync(output)) throw new Error(`Chrome wrote no screenshot for ${url}`);
  return output;
};

/** Does this ffmpeg have drawtext (built with freetype)? Homebrew's default build may not. */
let hasDrawtext: boolean | undefined;
const drawtextOk = () => (hasDrawtext ??= (() => { try { return /\bdrawtext\b/.test(execFileSync('ffmpeg', ['-hide_banner', '-filters'], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']})); } catch { return false; } })());

/** A contact sheet: 4 columns of 480x300 tiles on paper, each labelled "scene · file" (unlabelled when ffmpeg has no drawtext; the studio's Shots view has the labels). */
export const sheet = (tiles: {file: string; label: string}[], output: string) => {
  if (!tiles.length) throw new Error('no media to show');
  const cols = 4, w = 480, h = 300;
  const inputs = tiles.flatMap((t) => ['-i', t.file]);
  const esc = (s: string) => s.replace(/[\\':,%]/g, (c) => `\\${c}`);
  const parts = tiles.map((t, i) => `[${i}:v]scale=${w}:${h - 40}:force_original_aspect_ratio=decrease,pad=${w}:${h - 40}:(ow-iw)/2:(oh-ih)/2:color=0xEFEBE3,pad=${w}:${h}:0:0:color=0xEFEBE3${drawtextOk() ? `,drawtext=text='${esc(t.label)}':x=12:y=${h - 30}:fontsize=18:fontcolor=0x111111` : ''}[t${i}]`);
  const rows = Math.ceil(tiles.length / cols);
  const pad = rows * cols - tiles.length;
  const blanks = Array.from({length: pad}, (_, i) => `color=c=0xEFEBE3:s=${w}x${h}:d=1[b${i}]`);
  const all = [...tiles.map((_, i) => `[t${i}]`), ...blanks.map((_, i) => `[b${i}]`)].join('');
  const layout = Array.from({length: rows * cols}, (_, i) => `${(i % cols) * w}_${Math.floor(i / cols) * h}`).join('|');
  const graph = [...parts, ...blanks, `${all}xstack=inputs=${rows * cols}:layout=${layout}[out]`].join(';');
  mkdirSync(dirname(output), {recursive: true});
  execFileSync('ffmpeg', ['-y', '-v', 'error', ...inputs, '-filter_complex', graph, '-map', '[out]', '-frames:v', '1', output]);
  return output;
};
