import {loadChannel, loadRegistry} from './channel';
import {spokenSystem} from '../src/engine/quantities';
import {describeStandard} from '../src/standard';
try {
  const ch = loadChannel();
  const reg = await loadRegistry(ch);
  console.log(`OK  ${ch.name}${ch.handle ? ` (${ch.handle})` : ''}: languages ${ch.languages.join(', ')}; ${Object.keys(reg).length} components; videos in ${ch.paths.videos}/`);
  console.log(`  ${describeStandard(ch.standard)}${ch.standard.doc ? `; channel rules ${ch.standard.doc}` : ''}`);
  console.log(`  narration ${ch.factcheck.wpm.target} wpm target, ${ch.factcheck.wpm.max} max; on-screen text <= ${ch.factcheck.screenWords} words`);
  for (const l of ch.languages) {
    const v = ch.voices.default[l];
    console.log(`  ${l}: ${v ? `${v.provider} ${v.name ?? v.voice}` : 'no default voice (draft until one is set)'}; units ${spokenSystem(l)}`);
  }
} catch (e) { console.error((e as Error).message); process.exit(1); }
