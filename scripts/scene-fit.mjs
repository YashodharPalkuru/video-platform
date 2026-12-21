// node scripts/scene-fit.mjs <design-studio>/packages/video/out/lint > src/styles/scene-fit.json
// Longest title / sub / label each library scene takes, from two lint stress runs (out/lint/<latin|telugu>/report.json).
// A field cut at f% of the frame fits about f% of its characters; a field that overlaps another or is not flagged keeps the stress length.
import { readFileSync } from 'node:fs';
const [dir] = process.argv.slice(2);
const STRESS = {
  latin: { title: 'The longest bridge over open sea in all of India', sub: 'and the nine years it took the people who built it', label: 'CHAPTER SEVENTEEN' },
  telugu: { title: 'భారతదేశంలో సముద్రంపై అతి పొడవైన వంతెన', sub: 'దాన్ని కట్టడానికి పట్టిన తొమ్మిదేళ్లు', label: 'అధ్యాయం పదిహేడు' },
};
const out = {};
for (const mode of ['latin', 'telugu']) {
  const rep = JSON.parse(readFileSync(`${dir}/${mode}/report.json`, 'utf8'));
  for (const r of rep) {
    if (!r.faults) continue;
    for (const [field, text] of Object.entries(STRESS[mode])) {
      const n = [...text].length; let lim = n;
      for (const f of r.faults) {
        const m = f.match(/^cut: "(.*)" \((\d+)% in frame\)/);
        if (m && text.startsWith(m[1].slice(0, 12)) && m[1].length >= 12) lim = Math.min(lim, Math.floor(n * Number(m[2]) / 100 * 0.92));
        const o = f.match(/^overlap: "(.*)" \/ "(.*)"/);
        if (o && (o[1] === text.slice(0, 40) || o[2] === text.slice(0, 40))) lim = Math.min(lim, Math.floor(n * 0.6));
      }
      if (lim < n) ((out[r.scene] ??= {})[field] ??= {})[mode] = lim;
    }
  }
}
console.log(JSON.stringify(out, null, 1));
