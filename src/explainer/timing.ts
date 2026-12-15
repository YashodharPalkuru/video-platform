/** Voice timing: where each shot's line falls in the voice (from ElevenLabs' character alignment). Pure (tested). */
export type Alignment = {characters: string[]; character_start_times_seconds: number[]; character_end_times_seconds: number[]};
const fail = (m: string): never => { throw new Error(m); };
/** Each shot's start and end in the voice: its line found in the spoken characters, in order. */
export function shotTimes(al: Alignment, shots: {id: string; line: string}[]): [string, number, number][] {
  const chars = al.characters.join('');
  const norm = (s: string) => s.trim().replace(/\s+/g, ' ');
  let pos = 0;
  return shots.map((sh) => {
    const line = norm(sh.line);
    const i = chars.indexOf(line, pos);
    if (i < 0) fail(`shot ${sh.id}: its line is not in the spoken text: "${line.slice(0, 50)}"`);
    const j = i + line.length - 1;
    pos = j;
    return [sh.id, +al.character_start_times_seconds[i].toFixed(2), +al.character_end_times_seconds[j].toFixed(2)];
  });
}
