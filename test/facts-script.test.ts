// Write-stage fact check: claims sheet + numbers in the script, no storyboard needed (src/factcheck/check.ts checkScript).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {checkScript, RESEARCH_CODES} from '../src/factcheck/check';

const claim = (over: Record<string, unknown> = {}) => ({id: 'ibm', text: 'IBM Condor has 1121 qubits', kind: 'number', values: [1121], scenes: [], checked: '2026-12-01', confidence: 'high', verified: false,
  sources: [{url: 'https://ibm.com/x', title: 't', publisher: 'IBM', type: 'primary'}], status: 'VERIFIED', ...over});
const sheet = (claims: any[]) => ({story: 'v', claims}) as any;
const script = '# Script\n\n## 1. Hook\n\nIBM built a chip with {#ibm}1,121 qubits. Two problems remain.\n\n| a | 2048 |\n';

test('numbers in prose need a claim; headings, tables, small counts are skipped', () => {
  const ok = checkScript(script, '', sheet([claim()]), {today: '2026-12-12'});
  assert.deepEqual(ok.filter((i) => i.level === 'error'), []);
  const bad = checkScript(script.replace('1,121', '4,000'), '', sheet([claim()]), {today: '2026-12-12'});
  assert.deepEqual(bad.filter((i) => i.level === 'error').map((i) => i.code), ['NUMBER_UNSOURCED']);
});

test('beat sheet may name a claim by its ref', () => {
  const issues = checkScript(script, '| Scene | Narration | Claim |\n|---|---|---|\n| cold-01 | x | C17 |\n', sheet([claim({ref: 'C17'})]), {today: '2026-12-12'});
  assert.deepEqual(issues.filter((i) => i.level === 'error'), []);
});

test('claim problems and unknown claim ids in the beat sheet; which step fixes what', () => {
  const issues = checkScript(script, '| Scene | Narration | Claim |\n|---|---|---|\n| cold-01 | x | ibm, nope |\n', sheet([claim({sources: [], status: 'WRONG'})]), {today: '2026-12-12'});
  const codes = issues.filter((i) => i.level === 'error').map((i) => i.code).sort();
  assert.deepEqual(codes, ['CLAIM_ID_UNKNOWN', 'CLAIM_NO_SOURCE', 'STATUS_WRONG']);
  assert.ok(RESEARCH_CODES.has('CLAIM_NO_SOURCE') && !RESEARCH_CODES.has('STATUS_WRONG'));
  assert.deepEqual(checkScript(script, '', null).map((i) => i.code), ['NO_CLAIMS_SHEET']);
});
