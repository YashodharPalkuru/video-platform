/**
 * vp create-channel [folder]   new channel repo: asks a few questions (or takes flags), writes the files, prints next steps
 *   --name "My Channel" --handle @mychannel --country US --niche "..." --level "..." --languages en,es --base en
 *   --owner "Name" --made-for-kids yes|no --ai-use yes|no
 *   --yes        no questions: flags and defaults only (made-for-kids and AI use stay undecided)
 *   --git        git init + first commit
 * Pins the new channel to this platform version. Template: templates/channel (src/scaffold/channel.ts).
 */
import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';
import {createInterface} from 'node:readline/promises';
import {ChannelAnswers, platformPins, renderChannel, suggestedDir, writeChannel} from '../src/scaffold/channel';

const argv = process.argv.slice(2);
const flag = (k: string) => argv.includes(`--${k}`);
const arg = (k: string) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : undefined; };
const BOOL = new Set(['--yes', '--git']);
const folderArg = argv.find((a, i) => !a.startsWith('--') && (i === 0 || !argv[i - 1].startsWith('--') || BOOL.has(argv[i - 1])));
const yn = (v?: string) => (v == null || v === '' ? undefined : /^(y|yes|true)$/i.test(v) ? true : /^(n|no|false)$/i.test(v) ? false : undefined);
const list = (v?: string) => v?.split(/[\s,]+/).filter(Boolean);

const given: Record<string, unknown> = {
  name: arg('name'), handle: arg('handle'), country: arg('country')?.toUpperCase(), niche: arg('niche'), level: arg('level'),
  languages: list(arg('languages')), baseLanguage: arg('base'), owner: arg('owner'),
  madeForKids: yn(arg('made-for-kids')), containsSyntheticMedia: yn(arg('ai-use')),
};
const interactive = !flag('yes') && process.stdin.isTTY;

if (interactive) {
  const rl = createInterface({input: process.stdin, output: process.stdout});
  const ask = async (key: string, q: string, def?: string, check?: (v: string) => string | null) => {
    if (given[key] !== undefined) return;
    for (;;) {
      const v = (await rl.question(`${q}${def ? ` (${def})` : ''}: `)).trim() || def || '';
      const err = check?.(v) ?? null;
      if (!err) { given[key] = v || undefined; return; }
      console.log(`  ${err}`);
    }
  };
  console.log('New channel. Enter keeps the default in brackets.\n');
  await ask('name', 'Channel name', undefined, (v) => (v ? null : 'a name is needed'));
  await ask('handle', 'YouTube handle, e.g. @mychannel (blank: later)', '', (v) => (!v || /^@[\w.-]+$/.test(v) ? null : 'starts with @, letters, digits, . _ -'));
  await ask('country', 'Main audience country (2 letters)', 'US', (v) => (/^[A-Za-z]{2}$/.test(v) ? null : 'two letters, like US or IN'));
  given.country = String(given.country).toUpperCase();
  await ask('niche', 'Niche, in a few words', 'to be decided');
  await ask('level', 'Audience level', 'curious adults');
  if (!given.languages) { const v = (await rl.question('Languages, comma-separated, base first (en): ')).trim(); given.languages = list(v || 'en'); }
  await ask('owner', 'Owner (the person who approves)', 'the channel owner');
  for (const [key, q] of [['madeForKids', 'Made for kids? y/n (blank: decide later; uploads wait for it)'], ['containsSyntheticMedia', 'Realistic AI-made people, places or events? y/n (blank: decide later)']] as const) {
    if (given[key] === undefined) given[key] = yn((await rl.question(`${q}: `)).trim());
  }
  rl.close();
}

const parsed = ChannelAnswers.safeParse(Object.fromEntries(Object.entries(given).filter(([, v]) => v !== undefined)));
if (!parsed.success) {
  console.error(`cannot create the channel:\n${parsed.error.issues.map((i) => `  ${i.path.join('.') || 'answers'}: ${i.message}`).join('\n')}${interactive ? '' : '\n(no terminal: pass --name and the other flags, see cli/create-channel.ts)'}`);
  process.exit(2);
}
const answers = parsed.data;
const dir = resolve(folderArg ?? suggestedDir(answers));
try {
  const written = writeChannel(dir, renderChannel(answers));
  const pins = platformPins();
  console.log(`\ncreated ${answers.name} in ${dir} (${written.length} files, video-platform ${pins.vp_version})`);
  if (flag('git')) {
    const git = (...a: string[]) => spawnSync('git', a, {cwd: dir, stdio: 'ignore'}).status === 0;
    console.log(git('init', '-q') && git('add', '-A') && git('commit', '-q', '-m', `New channel: ${answers.name} (video-platform ${pins.vp_version})`) ? 'git: initialised with a first commit' : 'git: init failed (set it up yourself)');
  }
  const undecided = [answers.madeForKids == null && 'made for kids', answers.containsSyntheticMedia == null && 'AI use'].filter(Boolean);
  console.log(`
next:
  cd ${dir}
  export GITHUB_PACKAGES_TOKEN=...   # classic token, read:packages
  npm install
  npx vp channel                     # checks channel.yaml
  npx vp studio                      # make the first video in the browser
${undecided.length ? `\nbefore the first upload, decide ${undecided.join(' and ')} in channel.yaml (youtube.defaults)` : ''}`);
} catch (e) { console.error((e as Error).message); process.exit(1); }
