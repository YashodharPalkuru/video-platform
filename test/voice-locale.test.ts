import {test} from 'node:test'; import assert from 'node:assert/strict';
import {servesLang, voiceLocale} from '../cli/voice/common';
import {bestDraftVoice} from '../cli/voice/draft';
test('voice locales: any language code finds its voices; draft voice by installed locale', () => {
  assert.ok(servesLang('es-ES', 'es')); assert.ok(servesLang('es-US', 'es')); assert.ok(!servesLang('en-US', 'es'));
  assert.ok(servesLang('en-US', 'en')); assert.ok(servesLang('pt-BR', 'pt-BR')); assert.ok(!servesLang('pt-PT', 'pt-BR'));
  assert.equal(voiceLocale('te'), 'te-IN');
  const v: [string, string][] = [['Samantha', 'en_US'], ['Monica', 'es_ES'], ['Evan (Enhanced)', 'en_US'], ['Luciana', 'pt_BR']];
  assert.equal(bestDraftVoice('es', v), 'Monica'); assert.equal(bestDraftVoice('pt-BR', v), 'Luciana');
  assert.equal(bestDraftVoice('en', v), 'Evan (Enhanced)'); assert.equal(bestDraftVoice('fr', v), 'Evan (Enhanced)');
});
