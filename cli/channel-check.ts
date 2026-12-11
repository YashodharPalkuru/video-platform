import {loadChannel, loadRegistry} from './channel';
try {
  const ch = loadChannel();
  const reg = await loadRegistry(ch);
  console.log(`OK  ${ch.name}${ch.handle ? ` (${ch.handle})` : ''}: languages ${ch.languages.join(', ')}; ${Object.keys(reg).length} components; videos in ${ch.paths.videos}/`);
  for (const l of ch.languages) {
    const v = ch.voices.default[l];
    console.log(`  ${l}: ${v ? `${v.provider} ${v.name ?? v.voice}` : 'no default voice (draft until one is set)'}; units ${ch.units[l] ?? (l === 'en' ? 'us' : 'metric')}`);
  }
} catch (e) { console.error((e as Error).message); process.exit(1); }
