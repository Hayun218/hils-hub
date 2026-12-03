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
