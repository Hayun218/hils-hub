// B-64 교육비 납입 증명서 바로 발급 (위키 카드 요청 12/10). 매니저만 고친다.
// 금액은 모두 시험용 가짜 값이다. 이름은 가상.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as tc from '../../../lib/tuitionCert.ts';
import type { BankTx, Invoice } from '../../../lib/types.ts';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');

const inv = (id: string, studentId: string, period: string, feeName = '수업료'): Invoice =>
  ({ id, studentId, feeId: 'lesson', feeName, period, amount: 100000, paid: 100000, due: `${period}-10`, status: '납부', txIds: [] }) as Invoice;
const tx = (id: string, date: string, amount: number, ids: string[]): BankTx =>
  ({ id, account: '시험 계좌', date, inAmount: amount, outAmount: 0, memo: '가상보호자', link: { kind: 'invoice', ids } }) as BankTx;

const invoices = [inv('i1', 's1', '2027-01'), inv('i2', 's1', '2027-03'), inv('i3', 's1', '2027-09'), inv('i4', 's2', '2027-03')];
const txs = [tx('t1', '2027-01-08', 100000, ['i1']), tx('t2', '2027-03-09', 100000, ['i2']), tx('t3', '2027-09-10', 100000, ['i3']), tx('t4', '2027-03-09', 100000, ['i4'])];

test('기간 지정: 시작 달 ~ 끝 달 사이에 입금된 것만 더한다', () => {
  const sum = (tc as any).tuitionSummary(invoices, txs, 's1', { from: '2027-02', to: '2027-08' });
  assert.equal(sum.total, 100000);
  assert.equal(sum.lines.length, 1);
  assert.equal(sum.lines[0].date, '2027-03-09');
});

test('해 하나(예전 호출)는 그대로 1–12월', () => {
  assert.equal(tc.tuitionSummary(invoices, txs, 's1', 2027 as any).total, 300000);
});

test('다른 학생 입금 · 청구와 연결 안 된 입금은 넣지 않는다', () => {
  const extra = [...txs, { ...tx('t5', '2027-04-01', 50000, []), link: undefined } as BankTx];
  assert.equal((tc as any).tuitionSummary(invoices, extra, 's1', { from: '2027-01', to: '2027-12' }).total, 300000);
});

test('기본 기간: 1–2월이면 지난해 1–12월, 그 밖은 올해 1월 ~ 현재 달', () => {
  const d = (tc as any).defaultTuitionRange;
  assert.equal(typeof d, 'function');
  assert.deepEqual(d('2028-01-12'), { from: '2027-01', to: '2027-12' });
  assert.deepEqual(d('2027-07-03'), { from: '2027-01', to: '2027-07' });
});

test('발급 기록: 학생 · 기간 · 합계 · 건수 · 발급일 · 발급자를 남긴다', () => {
  const mk = (tc as any).tuitionIssue;
  assert.equal(typeof mk, 'function');
  const sum = (tc as any).tuitionSummary(invoices, txs, 's1', { from: '2027-01', to: '2027-12' });
  const r = mk({ studentId: 's1', range: { from: '2027-01', to: '2027-12' }, summary: sum, by: '가상교사', at: '2028-01-12T09:00:00Z' });
  assert.equal(r.studentId, 's1');
  assert.equal(r.from, '2027-01');
  assert.equal(r.to, '2027-12');
  assert.equal(r.total, 300000);
  assert.equal(r.count, 3);
  assert.equal(r.issuedBy, '가상교사');
  assert.ok(r.issuedAt.startsWith('2028-01-12'));
  assert.ok(r.id);
});

test('발급 기록은 재무 모음(회계 권한만)에 둔다: 타입 · financeOf · 스키마 · RLS 변경 SQL', () => {
  assert.match(read('lib/types.ts'), /tuitionCerts\?:\s*TuitionCertIssue\[\]/);
  assert.match(read('lib/store.tsx'), /tuitionCerts:\s*x\.tuitionCerts \|\| \[\]/);
  assert.match(read('supabase/schema.sql'), /create table if not exists tuition_certs/);
  const changes = fs.readdirSync(path.join(ROOT, 'supabase/changes')).filter(f => /tuition/.test(f));
  const sql = changes.map(f => read(`supabase/changes/${f}`)).join('\n');
  assert.match(sql, /is_finance_key[\s\S]*'tuitionCerts'/, '재무 키 목록에 tuitionCerts');
  assert.ok(changes.some(f => /revert|되돌/.test(f)) || /되돌리/.test(sql), '되돌리는 SQL');
});

test('학생 수납 상세에서 바로 발급: 교육비 납입 증명서 구역 + 발급 기록', () => {
  const page = read('app/admin/finance/student/[id]/page.tsx');
  assert.match(page, /TuitionCert/);
  assert.match(page, /교육비 납입 증명서/);
  const comp = read('components/TuitionCert.tsx');
  assert.match(comp, /tuitionIssue/, '발급하면 기록을 남긴다');
  assert.match(comp, /발급 기록/);
});
