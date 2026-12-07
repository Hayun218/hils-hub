import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromRequestData, openRequests, readFromRequest, upsertRequest } from './interviewRequest.ts';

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

test('면담 일지 목록: 쓰는 중 돌아보기만 있는 자기 평가는 뜨지 않고, 묻고 싶은 것 · 진단평가 신청 · 제출된 돌아보기가 있으면 뜬다', () => {
  const base = { studentId: 's1', kind: '자기 평가' as const, period: '2027-Q1', good: '', hard: '', ask: '', createdAt: 't', status: '신청' as const };
  const list = [
    { ...base, id: 'a', good: '가상', draft: true },
    { ...base, id: 'b', ask: '가상 질문' },
    { ...base, id: 'c', wantDiagnosis: '영어' as const },
    { ...base, id: 'd', good: '가상', draft: false, submittedAt: 't' },
    { ...base, id: 'e', good: '가상 옛' }, // 옛 자기 평가 = 제출됨
    { ...base, id: 'f', ask: '가상', status: '면담 완료' as const },
    { ...base, id: 'g', kind: '면담 신청' as const, ask: '가상' },
  ];
  assert.deepEqual(openRequests(list).map(r => r.id).sort(), ['b', 'c', 'd', 'e', 'g']);
  assert.deepEqual(fromRequestData({ ...base, id: 'x', good: '가상 쓰는 중', draft: true, ask: '가상 질문' }), { kind: '자기 평가', period: '2027-Q1', ask: '가상 질문' });
  assert.deepEqual(fromRequestData({ ...base, id: 'y', good: '가상 잘함', next: '가상 다음', submittedAt: 't' }), { kind: '자기 평가', period: '2027-Q1', good: '가상 잘함', next: '가상 다음' });
  assert.deepEqual(readFromRequest({ fromRequest: JSON.stringify({ ask: '가상' }) }), { ask: '가상' });
  assert.equal(readFromRequest({ fromRequest: '{깨짐' }), null);
  assert.equal(readFromRequest({}), null);
});
