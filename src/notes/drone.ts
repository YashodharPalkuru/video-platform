/** A soft tanpura at the singer's Sa: Pa, Sa, Sa, low Sa, plucked round and round. It keeps the pitch through a learner's turn. Pure. */
export const DRONE_RATE = 22050;
const PLUCK = 0.8, RING = 3.6;
/** One string: overtones that die away one after another, the high ones first. */
const string = (hz: number): Float32Array => {
  const out = new Float32Array(Math.round(RING * DRONE_RATE));
  for (let k = 1; k <= 14 && k * hz < 5000; k++) {
    const a = (1 / k ** 0.9) * (1 - Math.exp(-k / 2)), w = (2 * Math.PI * hz * k) / DRONE_RATE, fade = (0.7 + 0.16 * k) / DRONE_RATE;
    for (let i = 0; i < out.length; i++) out[i] += a * Math.sin(w * i + k) * Math.exp(-fade * i);
  }
  const top = out.reduce((m, x) => Math.max(m, Math.abs(x)), 0), soft = 0.012 * DRONE_RATE, tail = 0.4 * DRONE_RATE;
  return out.map((x, i) => (x / top) * Math.min(1, i / soft) * Math.min(1, (out.length - i) / tail));
};
/** `seconds` of tanpura as a mono 16-bit WAV file. `sa` is the singer's; the strings sit around the octave below 200 Hz. */
export function tanpura(sa: number, seconds: number): Buffer {
  let low = sa; while (low > 190) low /= 2; while (low < 95) low *= 2;
  const round = [low * 0.75, low, low, low / 2].map(string), n = Math.round(seconds * DRONE_RATE), mix = new Float32Array(n);
  for (let i = 0, t = 0; t < seconds; i++, t += PLUCK) { const s = round[i % 4], a = Math.round(t * DRONE_RATE); for (let j = 0; j < s.length && a + j < n; j++) mix[a + j] += s[j]; }
  const top = mix.reduce((m, x) => Math.max(m, Math.abs(x)), 1e-6), ends = 0.8 * DRONE_RATE, wav = Buffer.alloc(44 + n * 2);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + n * 2, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(DRONE_RATE, 24); wav.writeUInt32LE(DRONE_RATE * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) wav.writeInt16LE(Math.round((mix[i] / top) * Math.min(1, i / ends, (n - i) / ends) * 32000), 44 + i * 2);
  return wav;
}
