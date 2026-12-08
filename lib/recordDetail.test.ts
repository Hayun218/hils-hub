import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recordDetail } from './recordDetail.ts';

const rec = (type: string, data: Record<string, unknown>) => ({ type, data }) as Parameters<typeof recordDetail>[0];

test('상점: 영역이 없으면 가운뎃점과 함께 뺀다 ("+2점 · undefined" 없음)', () => {
  assert.equal(recordDetail(rec('merit', { points: 2 })), '+2점');
  assert.equal(recordDetail(rec('merit', { points: 2, area: '공동체' })), '+2점 · 공동체');
  assert.equal(recordDetail(rec('demerit', { points: 1, area: '생활', action: '반성문' })), '−1점 · 생활 · 반성문');
});

test('독서: 분류가 없으면 빈 줄(그리지 않음), 보고서만 있으면 그것만', () => {
  assert.equal(recordDetail(rec('reading', {})), '');
  assert.equal(recordDetail(rec('reading', { report: true })), '보고서 제출');
  assert.equal(recordDetail(rec('reading', { category: '문학', report: true })), '문학 · 보고서 제출');
});

test('어떤 종류도 "undefined" · "null" 글자를 찍지 않는다', () => {
  for (const t of ['merit', 'demerit', 'incident', 'interview', 'level', 'reading', 'diagnosis']) {
    const out = recordDetail(rec(t, { points: undefined, area: undefined, x: null, y: undefined }));
    assert.doesNotMatch(out, /undefined|null/, t);
  }
});

test('지도 사유 · 면담 · 레벨: 있는 값만 이어 붙인다', () => {
  assert.equal(recordDetail(rec('incident', { reason: '지각 반복', step: 2 })), '지각 반복 · 2단계');
  assert.equal(recordDetail(rec('interview', { story: '이야기', promise: '숙제' })), '이야기 / 합의: 숙제');
  assert.equal(recordDetail(rec('level', { subject: '영어', to: 'B' })), '영어 - → B');
  assert.equal(recordDetail(rec('level', {})), '');
});
