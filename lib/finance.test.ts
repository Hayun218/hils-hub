// 재무 계산 검사: npm test (node --test, 타입은 Node가 지운다)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyPayment, autoMatch, chargesInMonth, generateInvoices, learnRule, suggestMatch, unpaidInvoices } from './finance.ts';
import type { BankTx, FeeItem, Invoice, Student } from './types.ts';
import { quarterStartMonths, setQuarterStarts } from './rules.ts';
import { CALENDAR_2027 } from './calendar.ts';

const st = (id: string, name: string, status: Student['status'] = '재학', extra: Partial<Student> = {}) =>
  ({ id, name, status, classGroup: '드림반', boarding: false, ...extra }) as Student;
const tuition: FeeItem = { id: 'tuition', name: '등록금', amount: 300000, cycle: '매월', dueDay: 10, active: true };
const semester: FeeItem = { id: 'sem', name: '교재비', amount: 100000, cycle: '학기', dueDay: 10, active: true };
const tx = (memo: string, inAmount: number, date = '2027-03-08'): BankTx =>
  ({ id: memo + inAmount + date, account: '운영', date, inAmount, outAmount: 0, memo, uploadedAt: '2027-03-31' });

test('chargesInMonth: 주기별', () => {
  assert.equal(chargesInMonth(tuition, '2027-04'), true);
  assert.equal(chargesInMonth(semester, '2027-03'), true);
  assert.equal(chargesInMonth(semester, '2027-04'), false);
  assert.equal(chargesInMonth({ ...tuition, cycle: '한 번' }, '2027-03'), false);
});

test('quarterStartMonths: 그해 학사일정 개학 달 (겹치면 한 번), 없으면 1 · 4 · 7 · 10', () => {
  setQuarterStarts(CALENDAR_2027);
  assert.deepEqual(quarterStartMonths(2027), [1, 4, 9]);
  assert.deepEqual(quarterStartMonths(2028), [1, 4, 7, 10]);
  setQuarterStarts([]);
});

test('chargesInMonth 쿼터: 학사일정 개학 달', () => {
  const q = { ...tuition, cycle: '쿼터' as const };
  setQuarterStarts(CALENDAR_2027);
  assert.deepEqual(['2027-01', '2027-03', '2027-04', '2027-09', '2027-10'].map(m => chargesInMonth(q, m)), [true, false, true, true, false]);
  setQuarterStarts([]);
  assert.equal(chargesInMonth(q, '2027-04'), true);
  assert.equal(chargesInMonth(q, '2027-06'), false);
});

test('9월에 3 · 4쿼터가 함께 시작하면 쿼터 청구는 학생당 한 건 (지금 동작, 결정 대기)', () => {
  setQuarterStarts(CALENDAR_2027);
  const inv = generateInvoices({ students: [st('a', '김하윤')], feeItems: [{ ...tuition, cycle: '쿼터' }], discounts: [], invoices: [] }, '2027-09');
  assert.equal(inv.length, 1);
  setQuarterStarts([]);
});

test('generateInvoices: 재학만, 겹치지 않게, 감면', () => {
  const students = [st('a', '김하윤'), st('b', '이도윤'), st('c', '박서준', '퇴교')];
  const base = { students, feeItems: [tuition, semester], discounts: [], invoices: [] as Invoice[] };
  const first = generateInvoices(base, '2027-03');
  assert.equal(first.length, 4); // 2명 × (등록금 + 교재비)
  assert.equal(first[0].due, '2027-03-10');
  assert.equal(generateInvoices({ ...base, invoices: first }, '2027-03').length, 0);
  const disc = generateInvoices({ ...base, discounts: [{ id: 'd', studentId: 'a', feeId: 'tuition', percent: 50, from: '2027-03', reason: '형제' }] }, '2027-04');
  assert.deepEqual(disc.map(i => [i.studentId, i.amount]), [['a', 150000], ['b', 300000]]);
  const byClass = generateInvoices({ ...base, feeItems: [{ ...tuition, classAmounts: { 드림반: 250000 } }] }, '2027-04');
  assert.equal(byClass[0].amount, 250000);
  const boarding = generateInvoices({ ...base, feeItems: [{ ...tuition, id: 'dorm', boardingOnly: true }] }, '2027-04');
  assert.equal(boarding.length, 0);
});

test('unpaidInvoices: 기한 지난 청구 · 일부', () => {
  const inv = generateInvoices({ students: [st('a', '김하윤')], feeItems: [tuition], discounts: [], invoices: [] }, '2027-03');
  assert.equal(unpaidInvoices(inv, '2027-03-09').length, 0);
  assert.equal(unpaidInvoices(inv, '2027-03-11').length, 1);
});

const twoMonths = () => {
  const students = [st('a', '김하윤'), st('b', '김하'), st('c', '이도윤'), st('d', '이도윤')];
  const s1 = generateInvoices({ students, feeItems: [tuition], discounts: [], invoices: [] }, '2027-03');
  const s2 = generateInvoices({ students, feeItems: [tuition], discounts: [], invoices: s1 }, '2027-04');
  return { students, invoices: [...s1, ...s2], rules: [] as { id: string; pattern: string; studentId?: string }[] };
};

test('suggestMatch: 이름 + 금액이면 자동', () => {
  const ctx = twoMonths();
  const m = suggestMatch(tx('김하윤3월', 300000), ctx);
  assert.equal(m.studentId, 'a');
  assert.equal(m.auto, true);
  assert.deepEqual(m.invoiceIds, ['inv-a-tuition-2027-03']);
  const two = suggestMatch(tx('김하윤', 600000), ctx);
  assert.deepEqual(two.invoiceIds, ['inv-a-tuition-2027-03', 'inv-a-tuition-2027-04']);
  assert.equal(suggestMatch(tx('김하윤', 250000), ctx).auto, false); // 금액이 안 맞음 → 학생만 제안
});

test('suggestMatch: 부모 이름 · 동명이인 · 이름 일부', () => {
  const ctx = twoMonths();
  assert.equal(suggestMatch(tx('박영희', 300000), ctx).auto, false);
  assert.equal(suggestMatch(tx('박영희', 300000), ctx).studentId, undefined);
  assert.equal(suggestMatch(tx('이도윤', 300000), ctx).auto, false); // 동명이인 2명
  assert.equal(suggestMatch(tx('김하 3월', 300000), ctx).studentId, 'b');
});

test('learnRule → 다음부터 자동', () => {
  const ctx = twoMonths();
  const rules = learnRule([], '박 영희', { studentId: 'a' });
  assert.equal(rules.length, 1);
  assert.equal(learnRule(rules, '박영희', { studentId: 'a' }).length, 1);
  const m = suggestMatch(tx('박영희', 300000), { ...ctx, rules });
  assert.equal(m.studentId, 'a');
  assert.equal(m.auto, true);
});

test('applyPayment · autoMatch', () => {
  const ctx = twoMonths();
  const t = tx('김하윤', 450000);
  const inv = applyPayment(ctx.invoices, t, ['inv-a-tuition-2027-03', 'inv-a-tuition-2027-04']);
  const a3 = inv.find(i => i.id === 'inv-a-tuition-2027-03')!;
  const a4 = inv.find(i => i.id === 'inv-a-tuition-2027-04')!;
  assert.equal(a3.status, '납부');
  assert.equal(a4.status, '일부');
  assert.equal(a4.paid, 150000);
  assert.deepEqual(a3.txIds, [t.id]);

  const r = autoMatch({ students: ctx.students, invoices: ctx.invoices, matchRules: [] }, [tx('김하윤', 300000), tx('박영희', 300000)]);
  assert.equal(r.matched, 1);
  assert.equal(r.bankTx[0].link?.kind, 'invoice');
  assert.equal(r.bankTx[0].confirmedBy, 'auto');
  assert.equal(r.bankTx[1].link, undefined);
  // 이미 연결된 거래는 다시 매칭하지 않는다
  const again = autoMatch({ students: ctx.students, invoices: r.invoices, matchRules: [] }, r.bankTx);
  assert.equal(again.matched, 0);
});
