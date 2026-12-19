import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fullVideoLine, hasLinkTo, withFullVideoLink} from '../src/youtube/shortlink';

test('short link: detects the common link forms, adds the line once, on top', () => {
  for (const d of ['x https://www.youtube.com/watch?v=abcDEF12345', 'youtu.be/abcDEF12345', 'https://youtube.com/watch?t=3&v=abcDEF12345', 'youtube.com/shorts/abcDEF12345'])
    assert.ok(hasLinkTo(d, 'abcDEF12345'), d);
  assert.ok(!hasLinkTo('youtu.be/abcDEF123456', 'abcDEF12345'), 'a longer id is another video');
  assert.equal(withFullVideoLink('Intro.\n\n#Shorts', 'abcDEF12345'), `${fullVideoLine('abcDEF12345')}\n\nIntro.\n\n#Shorts`);
  assert.equal(withFullVideoLink('youtu.be/abcDEF12345', 'abcDEF12345'), 'youtu.be/abcDEF12345');
  assert.equal(withFullVideoLink('', 'abcDEF12345'), fullVideoLine('abcDEF12345'));
  assert.equal(withFullVideoLink('x'.repeat(6000), 'abcDEF12345').length, 5000);
});
