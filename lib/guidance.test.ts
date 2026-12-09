// 지도 단계 (제33조 제2항, 학칙 묶음 2026-12-09): 1단계(1건) 학교장 → 2단계(2건 이상) 학부모·학교장, 담당은 학교장
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stageFor, stepLabel, interviewTitle } from './rules.ts';

test('2단계: 2건 이상은 모두 2단계, 3단계는 없다', () => {
  assert.equal(stageFor(0), null);
  assert.deepEqual(stageFor(1), { step: 1, label: '1단계 · 학교장 면담', who: '학교장' });
  assert.deepEqual(stageFor(2), { step: 2, label: '2단계 · 학부모·학교장 면담', who: '학교장' });
  assert.equal(stageFor(3)?.step, 2);
  assert.equal(stageFor(9)?.step, 2);
});

test('저장된 예전 3 · 4단계 기록은 고치지 않고 "(예전)"으로 보인다', () => {
  assert.equal(stepLabel(4), '4단계 (예전)');
  assert.equal(stepLabel('4'), '4단계 (예전)');
  assert.equal(stepLabel(3), '3단계 (예전)');
  assert.equal(stepLabel(2), '2단계');
  assert.equal(stepLabel(undefined), '1단계');
  assert.equal(interviewTitle('지도', '가상', '2026-12-08', { step: 3, reason: '벌점 누적' }), '[지도-3단계] 가상 · 벌점 누적 · 2026-12-08');
});

test('저장된 1 · 2단계 기록은 「N단계」만 (면담 이름은 새로 만들 때 stageFor에서만, 생활 기록 상세도 stepLabel만)', () => {
  assert.equal(stepLabel(1), '1단계');
  assert.equal(stepLabel(2), '2단계');
  assert.equal(stepLabel('2'), '2단계');
  const life = readFileSync(new URL('../app/records/life/page.tsx', import.meta.url), 'utf8');
  const line = life.split('\n').find(l => l.includes("'면담 단계'"))!;
  assert.match(line, /stepLabel\(/);
  assert.doesNotMatch(line, /stageFor/);
});
