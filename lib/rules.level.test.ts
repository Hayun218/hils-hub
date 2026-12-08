import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gradeLabel, schoolLevelOf } from './rules.ts';

test('학교급 경계: 연 나이 12 = 초6 초등, 13 = 중1 중고등, 14 = 중2 중고등 — gradeLabel과 같은 기준 (2026-12-08 버그)', () => {
  const y = 2026;
  assert.equal(gradeLabel(y - 12, y), '초6'); assert.equal(schoolLevelOf(y - 12, y), '초등');
  assert.equal(gradeLabel(y - 13, y), '중1'); assert.equal(schoolLevelOf(y - 13, y), '중고등');
  assert.equal(gradeLabel(y - 14, y), '중2'); assert.equal(schoolLevelOf(y - 14, y), '중고등');
  assert.equal(gradeLabel(y - 6, y), '취학 전'); assert.equal(schoolLevelOf(y - 6, y), '초등'); // 취학 전도 초등
  assert.equal(schoolLevelOf(y - 19, y), '중고등'); // 고3 지난 나이
  for (let a = 5; a <= 20; a++) assert.equal(schoolLevelOf(y - a, y), /^(초|취학)/.test(gradeLabel(y - a, y)) ? '초등' : '중고등', `연 나이 ${a}`);
});
