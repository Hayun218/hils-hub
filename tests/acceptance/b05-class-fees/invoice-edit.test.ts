// B-05 1차 범위 추가 3 (개발자 12/9 hub 직접 승인): 청구 탭 줄 누르기 편집. 매니저만 고친다.
// 줄을 누르면 그 줄 아래에 연결 입금 · 메모 · 면제 · 취소 · 입금 연결 풀기. 청구 금액은 직접 고치지 않는다(비용표 · 감면에서만).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { applyPayment, unlinkTx, canCancel } from '../../../lib/finance.ts';
import type { BankTx, Invoice } from '../../../lib/types.ts';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');

const inv = (id: string, amount: number, due: string): Invoice =>
  ({ id, studentId: 's1', feeId: id, feeName: id, period: due.slice(0, 7), amount, paid: 0, due, status: '청구', txIds: [] });
const tx = (id: string, inAmount: number, date: string, ids: string[]): BankTx =>
  ({ id, account: '운영', date, inAmount, outAmount: 0, memo: '가상', link: { kind: 'invoice', ids }, uploadedAt: date });

test('입금 연결 풀기: 입금 하나가 두 청구에 나뉘었으면 둘 다 되돌린다', () => {
  const a = inv('a', 100, '2027-01-10'), b = inv('b', 50, '2027-01-10');
  const t1 = tx('t1', 150, '2027-01-08', ['a', 'b']);
  const paid = applyPayment([a, b], t1, ['a', 'b']);
  const r = unlinkTx(paid, [t1], 't1');
  for (const i of r.invoices) {
    assert.equal(i.paid, 0, i.id);
    assert.equal(i.status, '청구', i.id);
    assert.deepEqual(i.txIds, [], i.id);
  }
  assert.equal(r.bankTx[0].link, undefined, '입금은 다시 「확인할 입금」으로');
  assert.equal(r.bankTx[0].confirmedBy, undefined);
});

test('입금 연결 풀기: 두 입금으로 낸 청구에서 하나만 풀면 남은 입금만큼 「일부」', () => {
  const a = inv('a', 100, '2027-01-10');
  const t1 = tx('t1', 40, '2027-01-05', ['a']);
  const t2 = tx('t2', 60, '2027-01-09', ['a']);
  let list = applyPayment([a], t1, ['a']);
  list = applyPayment(list, t2, ['a']);
  assert.equal(list[0].status, '납부');
  const r = unlinkTx(list, [t1, t2], 't2');
  assert.equal(r.invoices[0].paid, 40);
  assert.equal(r.invoices[0].status, '일부');
  assert.deepEqual(r.invoices[0].txIds, ['t1']);
  assert.deepEqual(r.bankTx.find(t => t.id === 't1')!.link, { kind: 'invoice', ids: ['a'] }, '다른 입금 연결은 그대로');
});

test('입금 연결 풀기: 관계없는 청구 · 면제 · 취소 상태는 건드리지 않는다', () => {
  const a = inv('a', 100, '2027-01-10');
  const z = { ...inv('z', 70, '2027-01-10'), status: '면제' as const };
  const t1 = tx('t1', 100, '2027-01-08', ['a']);
  const r = unlinkTx(applyPayment([a, z], t1, ['a']), [t1], 't1');
  assert.deepEqual(r.invoices.find(i => i.id === 'z'), z);
});

test('취소는 낸 돈이 없을 때만 (먼저 입금 연결을 풀어야 함)', () => {
  assert.equal(canCancel(inv('a', 100, '2027-01-10')), true);
  assert.equal(canCancel({ ...inv('a', 100, '2027-01-10'), paid: 40, status: '일부' }), false);
  assert.equal(canCancel({ ...inv('a', 100, '2027-01-10'), status: '취소' }), false, '이미 취소');
});

test('화면: 청구 줄 편집은 공통 부품(InvoiceEdit) — 학생 수납 상세에서 줄 펼침, 금액 입력 칸 없음 (범위 추가 13으로 옮김)', () => {
  const body = read('components/InvoiceEdit.tsx');
  assert.match(body, /ExpandItem/, '줄을 누르면 그 줄 아래 펼침');
  assert.match(body, /unlinkTx/, '입금 연결 풀기');
  assert.match(body, /canCancel/, '취소 조건');
  assert.match(body, /note/, '메모');
  assert.doesNotMatch(body, /amount:\s*num\(/, '청구 금액을 직접 고치는 칸 없음');
  assert.match(read('app/admin/finance/student/[id]/page.tsx'), /InvoiceEdit/, '학생 수납 상세에서 쓴다');
});
