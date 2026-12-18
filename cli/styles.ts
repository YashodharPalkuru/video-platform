/**
 * vp styles: the platform's style library (templates/styles/<id>) without a video.
 *   vp styles                     list the styles by gallery shelf, with what each is best for
 *   vp styles suggest "<topic>"   which base style fits a topic (for a video: vp explainer style <slug> --suggest)
 * Runs anywhere: it needs no channel.
 */
import {fileURLToPath} from 'node:url';
import {loadFormats, loadStyles} from '../src/styles/library';
import {suggestionLines, suggestStyles} from '../src/styles/suggest';

const platform = fileURLToPath(new URL('../', import.meta.url));
const [sub, ...rest] = process.argv.slice(2);
const USAGE = 'usage: vp styles [list] | vp styles suggest "<what the video is about>"';
const styles = loadStyles(platform);

if (sub === '--help' || sub === '-h') console.log(USAGE);
else if (!sub || sub === 'list') {
  const shelves = new Map<string, typeof styles>();
  for (const s of styles) { const k = s.spec.family ?? 'other'; shelves.set(k, [...(shelves.get(k) ?? []), s]); }
  for (const [family, list] of shelves) {
    console.log(`\n${family}`);
    for (const s of list) console.log(`  ${s.id.padEnd(16)} ${s.spec.title} [${s.spec.uses.join(', ')}]${s.spec.bestFor.length ? `: ${s.spec.bestFor.slice(0, 3).join('; ')}` : ''}${s.problems.length ? `  (${s.problems.length} problem${s.problems.length > 1 ? 's' : ''})` : ''}`);
  }
} else if (sub === 'suggest') {
  const topic = rest.filter((a) => !a.startsWith('--')).join(' ').trim();
  if (!topic) { console.error(USAGE); process.exit(1); }
  const format = loadFormats(platform).find((f) => f.id === 'explainer')?.spec;
  const specs = styles.map((s) => s.spec);
  console.log(suggestionLines(specs, suggestStyles(specs, {topic, format})).join('\n'));
} else { console.error(USAGE); process.exit(1); }
