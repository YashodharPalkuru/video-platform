/** Cuts a person's recording out of its background, on this computer (cli/matte.py, MediaPipe): host/matte.mp4 beside the take, and where they stand in host.json. */
import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {runTool, setupTool, type PyTool} from '../host/pyenv';
import type {ExplainerFiles} from './files';
import {CUT_OUT, layoutsIn, type Host} from './host';
import {hostFolder, readHost, writeHost} from './host-take';

const TOOL: PyTool = {name: 'the background remover', dir: process.env.VP_CUTOUT_VENV ?? 'cutout-py', packages: ['mediapipe>=0.10.20,<2', 'numpy'], probe: 'mediapipe', size: 'about 400 MB'};
const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'cli', 'matte.py');
/** Google's selfie segmenter (Apache 2.0). The sum makes sure it is the file that was tested. */
const MODEL = {url: 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/1/selfie_multiclass_256x256.tflite', sha256: 'c6748b1253a99067ef71f7e26ca71096cd449baefa8f101900ea23016507e0e0'};

async function model(): Promise<string> {
  const file = join(homedir(), '.cache', 'video-platform', 'selfie-multiclass.tflite');
  if (existsSync(file)) return file;
  const r = await fetch(MODEL.url).catch((e: Error) => { throw new Error(`could not download the background remover's model: ${e.message}`); });
  if (!r.ok) throw new Error(`could not download the background remover's model (${r.status})`);
  const data = Buffer.from(await r.arrayBuffer()), sum = createHash('sha256').update(data).digest('hex');
  if (sum !== MODEL.sha256) throw new Error('the background remover\'s model is not the file that was tested, so it is not used');
  mkdirSync(dirname(file), {recursive: true});
  writeFileSync(`${file}.new`, data); renameSync(`${file}.new`, file);
  return file;
}

export class NobodySeen extends Error {}
export type Matte = {box: [number, number, number, number]; face: [number, number, number] | null; seen: number};
/** The box, and where to look for the face in the round window, from what the matte found. */
export const framing = (m: Matte): Pick<Host, 'person'> & Partial<Pick<Host, 'face' | 'zoom'>> => ({
  person: m.box,
  // head and shoulders: about two and a half faces tall, the face a little above the middle
  ...(m.face ? {face: [m.face[0], Math.min(1, m.face[1] + m.face[2] * 0.25)] as [number, number], zoom: +Math.min(4, Math.max(1, 1 / (m.face[2] * 2.5))).toFixed(2)} : {}),
});

/** Cuts the video's host out of their background. */
export async function cutOut(f: ExplainerFiles, log: (s: string) => void = console.log): Promise<Matte> {
  const h = readHost(f);
  if (h?.kind !== 'recording' || !h.take) throw new Error('only a person\'s recording is cut out of its background, and this video has none');
  const file = await model(), python = process.env.VP_CUTOUT_PYTHON ?? setupTool(TOOL, log), matte = 'host/matte.mp4', out = join(hostFolder(f), 'matte.mp4'), half = `${out}.new.mp4`;
  log('cutting the person out of their background...');
  const m = runTool<Matte>(python, 'the background remover', [SCRIPT, file, join(f.dir, h.take), half]);
  if (m.seen < 0.1) { rmSync(half, {force: true}); throw new NobodySeen('no person was found in the recording, so nobody can be cut out of it'); }
  renameSync(half, out);
  writeHost(f, {...h, ...framing(m), matte});
  return m;
}
/** Cuts the host out when a shot needs it and it is not done yet. */
export async function cutOutIfNeeded(f: ExplainerFiles, log?: (s: string) => void): Promise<Matte | undefined> {
  const h = readHost(f);
  if (!h || h.kind !== 'recording' || !h.take || !existsSync(f.shots)) return undefined;
  const shots = (JSON.parse(readFileSync(f.shots, 'utf8')) as {shots: {id: string; intent?: string}[]}).shots;
  if (!layoutsIn(h, shots).some((x) => CUT_OUT.includes(x)) || (h.matte && existsSync(join(f.dir, h.matte)))) return undefined;
  return cutOut(f, log);
}
