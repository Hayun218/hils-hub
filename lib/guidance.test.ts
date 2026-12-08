// 지도 단계 (제33조 제2항, 오더 Z 2026-12-08): 1단계 교사 → 2단계 학교장 → 3단계(3건 이상) 학부모·학교장
import test from 'node:test';
import assert from 'node:assert/strict';
import { stageFor, stepLabel, interviewTitle } from './rules.ts';

test('3단계: 3건 이상은 모두 3단계, 4단계는 없다', () => {
  assert.equal(stageFor(0), null);
  assert.deepEqual(stageFor(1), { step: 1, label: '1단계 · 교사 면담', who: '교사' });
  assert.deepEqual(stageFor(2), { step: 2, label: '2단계 · 학교장 면담', who: '학교장' });
  assert.deepEqual(stageFor(3), { step: 3, label: '3단계 · 학부모·학교장 면담', who: '학부모, 학교장' });
  assert.equal(stageFor(4)?.step, 3);
  assert.equal(stageFor(9)?.step, 3);
});

test('저장된 예전 4단계 기록은 고치지 않고 "4단계 (예전)"으로 보인다', () => {
  assert.equal(stepLabel(4), '4단계 (예전)');
  assert.equal(stepLabel('4'), '4단계 (예전)');
  assert.equal(stepLabel(3), '3단계');
  assert.equal(stepLabel(undefined), '1단계');
  assert.equal(interviewTitle('지도', '가상', '2026-12-08', { step: 3, reason: '벌점 누적' }), '[지도-3단계] 가상 · 벌점 누적 · 2026-12-08');
});
