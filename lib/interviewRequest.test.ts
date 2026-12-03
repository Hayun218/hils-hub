import { test } from 'node:test';
import assert from 'node:assert/strict';
import { upsertRequest } from './interviewRequest.ts';

test('자기 평가는 쿼터마다 하나, 면담 전이면 고친다', () => {
  let l = upsertRequest([], { kind: '자기 평가', good: '수학 다 함', wantDiagnosis: '영어' }, 's1', '2027-Q1', 't1', 'a') as any[];
  assert.equal(l.length, 1);
  assert.equal(l[0].wantDiagnosis, '영어');
  l = upsertRequest(l, { kind: '자기 평가', hard: '영어 단어' }, 's1', '2027-Q1', 't2', 'b') as any[];
  assert.equal(l.length, 1);
  assert.equal(l[0].id, 'a');
  assert.equal(l[0].hard, '영어 단어');
  const done = l.map(r => ({ ...r, status: '면담 완료' }));
  assert.ok('error' in (upsertRequest(done, { kind: '자기 평가', good: 'x' }, 's1', '2027-Q1', 't3', 'c') as any));
});

test('빈 값 · 이상한 진단 과목 · 다른 학생', () => {
  assert.ok('error' in (upsertRequest([], { kind: '면담 신청', ask: '  ' }, 's1', '2027-Q1', 't', 'a') as any));
  assert.ok('error' in (upsertRequest([], { kind: '자기 평가' }, 's1', '2027-Q1', 't', 'a') as any));
  const l = upsertRequest([], { kind: '자기 평가', good: 'g', wantDiagnosis: '체육' as any }, 's1', '2027-Q1', 't', 'a') as any[];
  assert.equal(l[0].wantDiagnosis, undefined);
  const other = upsertRequest(l, { kind: '자기 평가', good: 'h' }, 's2', '2027-Q1', 't', 'b') as any[];
  assert.equal(other.length, 2);
});

test('면담 신청은 기다리는 것 3개까지', () => {
  let l: any[] = [];
  for (let i = 0; i < 3; i++) l = upsertRequest(l, { kind: '면담 신청', ask: `q${i}` }, 's1', '2027-Q1', 't', `r${i}`) as any[];
  assert.equal(l.length, 3);
  assert.ok('error' in (upsertRequest(l, { kind: '면담 신청', ask: 'q4' }, 's1', '2027-Q1', 't', 'r4') as any));
});
