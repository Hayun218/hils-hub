import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tuitionSummary } from './tuitionCert.ts';

const inv = (id: string, sid: string, name: string) => ({ id, studentId: sid, feeId: 'f', feeName: name, period: '2027-01', amount: 1, paid: 1, due: '', status: '납부', txIds: [] }) as any;
const tx = (id: string, date: string, amt: number, link?: object) => ({ id, account: '', date, inAmount: amt, outAmount: 0, memo: '', uploadedAt: '', link }) as any;

test('교육비 납입: 그해 입금된 날 기준, 내 청구에 연결된 입금만', () => {
  const invoices = [inv('a', 's1', '교육비'), inv('b', 's1', '급식비'), inv('c', 's2', '교육비')];
  const s = tuitionSummary(invoices, [
    tx('1', '2027-01-10', 300000, { kind: 'invoice', ids: ['a', 'b'] }),
    tx('2', '2027-03-10', 300000, { kind: 'invoice', ids: ['a'] }),
    tx('3', '2026-12-30', 300000, { kind: 'invoice', ids: ['a'] }), // 지난해
    tx('4', '2027-02-10', 300000, { kind: 'invoice', ids: ['c'] }), // 다른 학생
    tx('5', '2027-02-11', 50000, { kind: 'other', ids: [] }), // 후원금
    tx('6', '2027-02-12', 70000), // 확인 안 된 입금
  ], 's1', 2027);
  assert.equal(s.total, 600000);
  assert.deepEqual(s.lines.map(l => [l.date, l.items]), [['2027-01-10', '교육비 · 급식비'], ['2027-03-10', '교육비']]);
  assert.equal(s.byMonth[0], 300000);
  assert.equal(s.byMonth[1], 0);
  assert.equal(s.byMonth[2], 300000);
});

// B-64: 기간 지정 · 발급 기록 (가짜 금액)
import { defaultTuitionRange, rangeMonths, rangeText, reprintPayer, tuitionIssue } from './tuitionCert.ts';

test('기간이 해를 넘으면 그 사이 입금만, 달 표는 기간 안 달만', () => {
  const invoices = [inv('a', 's1', '교육비')];
  const s = tuitionSummary(invoices, [
    tx('1', '2026-11-30', 100, { kind: 'invoice', ids: ['a'] }), // 기간 앞
    tx('2', '2026-12-01', 200, { kind: 'invoice', ids: ['a'] }),
    tx('3', '2027-02-28', 300, { kind: 'invoice', ids: ['a'] }),
    tx('4', '2027-03-01', 400, { kind: 'invoice', ids: ['a'] }), // 기간 뒤
  ], 's1', { from: '2026-12', to: '2027-02' });
  assert.equal(s.total, 500);
  assert.deepEqual(s.months, ['2026-12', '2027-01', '2027-02']);
  assert.deepEqual(s.byMonth, [200, 0, 300]);
  assert.equal(s.from, '2026-12');
  assert.equal(s.to, '2027-02');
});

test('시작 달이 끝 달보다 뒤면 빈 기간', () => {
  assert.deepEqual(rangeMonths({ from: '2027-05', to: '2027-03' }), []);
  assert.equal(tuitionSummary([inv('a', 's1', '교육비')], [tx('1', '2027-04-01', 100, { kind: 'invoice', ids: ['a'] })], 's1', { from: '2027-05', to: '2027-03' }).total, 0);
});

test('기본 기간 경계: 2월 말은 지난해, 3월 1일은 올해 1–3월', () => {
  assert.deepEqual(defaultTuitionRange('2028-02-29'), { from: '2027-01', to: '2027-12' });
  assert.deepEqual(defaultTuitionRange('2028-03-01'), { from: '2028-01', to: '2028-03' });
});

test('기간 글은 끝 달 말일까지 (윤년 2월 포함)', () => {
  assert.equal(rangeText({ from: '2027-01', to: '2027-12' }), '2027. 1. 1. – 2027. 12. 31.');
  assert.equal(rangeText({ from: '2028-01', to: '2028-02' }), '2028. 1. 1. – 2028. 2. 29.');
});

test('발급 기록: 납입자는 넣었을 때만, 같은 시각 두 번 발급해도 번호가 다르다', () => {
  const sum = tuitionSummary([], [], 's1', 2027);
  const at = '2028-01-12T09:00:00Z';
  const a = tuitionIssue({ studentId: 's1', range: { from: '2027-01', to: '2027-12' }, summary: sum, by: '가상교사', at });
  const b = tuitionIssue({ studentId: 's1', range: { from: '2027-01', to: '2027-12' }, summary: sum, by: '가상교사', at, payer: '가상보호자' });
  assert.equal('payer' in a, false);
  assert.equal(b.payer, '가상보호자');
  assert.notEqual(a.id, b.id);
});

test('다시 인쇄: 빈 납입자로 발급한 기록은 다시 인쇄해도 빈 값', () => {
  const sum = tuitionSummary([], [], 's1', 2027);
  const blank = tuitionIssue({ studentId: 's1', range: { from: '2027-01', to: '2027-12' }, summary: sum, by: '가상교사', at: '2028-01-12T09:00:00Z' });
  assert.equal(reprintPayer(blank), '');
  assert.equal(reprintPayer({ payer: '가상보호자' }), '가상보호자');
});
