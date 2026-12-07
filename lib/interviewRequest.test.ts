import { test } from 'node:test';
import assert from 'node:assert/strict';
import { upsertRequest } from './interviewRequest.ts';

test('면담 신청: 빈 글은 안 됨, 자기 평가는 이 길로 받지 않는다(quarterReflection으로)', () => {
  assert.ok('error' in (upsertRequest([], { kind: '면담 신청', ask: '  ' }, 's1', '2027-Q1', 't', 'a') as any));
  assert.ok('error' in (upsertRequest([], { kind: '자기 평가', good: 'g' }, 's1', '2027-Q1', 't', 'a') as any));
  const l = upsertRequest([], { kind: '면담 신청', ask: '가상' }, 's1', '2027-Q1', 't', 'a') as any[];
  const other = upsertRequest(l, { kind: '면담 신청', ask: '가상' }, 's2', '2027-Q1', 't', 'b') as any[];
  assert.equal(other.length, 2);
});

test('면담 신청은 기다리는 것 3개까지', () => {
  let l: any[] = [];
  for (let i = 0; i < 3; i++) l = upsertRequest(l, { kind: '면담 신청', ask: `q${i}` }, 's1', '2027-Q1', 't', `r${i}`) as any[];
  assert.equal(l.length, 3);
  assert.ok('error' in (upsertRequest(l, { kind: '면담 신청', ask: 'q4' }, 's1', '2027-Q1', 't', 'r4') as any));
});
