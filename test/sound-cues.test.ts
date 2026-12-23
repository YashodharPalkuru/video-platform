import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Channel} from '../src/schema/channel';
import {Storyboard} from '../src/schema/storyboard';
import {applySfx, soundStats, suggestSfx, timeProps, SOUND_ROLES, TRANSITION_SOUND, COMPONENT_SOUND} from '../src/audio/cues';
import {checkVariety} from '../src/standard/variety';

const sb = () => Storyboard.parse({version: 1, meta: {slug: 'v', title: {en: 'V'}, ground: 'ink'}, scenes: [
  {id: 'cold-01', component: 'FullBleed', props: {media: {src: 'media/a.jpg'}, titleAt: '@hook'}, motion: {transition: 'tear'}},
  {id: 'mech-01', component: 'Pictogram', props: {at: 0.4}, motion: {transition: 'cut'}},
  {id: 'mech-02', component: 'Title', sfx: [{sound: 'pop', at: 0}], motion: {transition: 'whip'}},
  {id: 'close-01', component: 'CardRow', motion: {transition: 'push'}},
]});

test('sfx proposals: one per entry and per sounded transition, timed to the event, never for cut or the last scene', () => {
  const p = suggestSfx(sb());
  assert.deepEqual(p.map((x) => `${x.scene}:${x.sound}@${x.at}`), ['cold-01:shutter@@hook', 'cold-01:paper@end-0.25', 'mech-01:tick@0.4', 'mech-02:whip@end-0.25', 'close-01:paper@0']);
  for (const r of [...Object.values(TRANSITION_SOUND), ...Object.values(COMPONENT_SOUND)]) if (r) assert.ok(r in SOUND_ROLES, r);
  assert.deepEqual(timeProps({a: {revealAt: '@x'}, at: 2, label: '@notatime', list: [{at: 'end-1'}]}), ['@x', 2, 'end-1']);
});

test('sfx apply: only roles the channel has a sound for; missing roles are named; running twice adds nothing new', () => {
  const b = sb(); const sounds = {paper: 'audio/paper.wav', whip: {file: 'audio/whip.wav', gain: -10}};
  const r = applySfx(b, suggestSfx(b), sounds);
  assert.equal(r.added, 3); assert.deepEqual(r.missing.sort(), ['shutter', 'tick']);
  assert.ok(Storyboard.safeParse(b).success);
  const again = suggestSfx(b).filter((p) => p.sound in sounds);
  assert.deepEqual(again, []);
  const s = soundStats(b);
  assert.deepEqual([s.transitions, s.transitionsWithSound, s.silentTransitions], [2, ['cold-01', 'mech-02'], []]);
});

test('sound rules are on by default (v1.4) and fail with the fix when a channel turns them on', () => {
  const rules = Channel.parse({version: 1, name: 'T'}).standard.variety;
  assert.equal(rules.minSfxShare, 0.5); assert.equal(rules.sfxAtTransitions, true);
  const loose = {...rules, minScenes: 0, maxGroundRun: null, minGrounds: null, sectionChangesGround: null, transitionAtSections: null, maxComponentShare: null, maxComponentRun: null, minMediaShare: null, maxNoMediaRun: null, characterPerSection: null, maxMotionShare: null, minMotionTypes: null, maxCameraPerScene: null, maxMediaReuse: null, requireMusic: null, maxIconShare: null, hookMediaS: null, endingNew: null, endingCallback: null};
  assert.equal(checkVariety(sb(), {...loose, minSfxShare: null, sfxAtTransitions: null}).ok, true);
  const r = checkVariety(sb(), {...loose, minSfxShare: 0.5, sfxAtTransitions: true});
  assert.match(r.fails.join('\n'), /sound cues in 1 of 4 scenes/); assert.match(r.fails.join('\n'), /transition with no sound after: cold-01, mech-02/);
});
