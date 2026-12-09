// B-05 1차 범위 추가 19 (개발자 12/9 "청구 만들기 필요 없어, 월별 학기별 그 규칙에 따라서 청구 자동" · "청구는 매달, 10일까지 납부가 원칙").
// 매니저만 고친다. 금액은 가짜. 「청구 시작 달」 칸은 두지 않는다(개발자 12/9).
// 규칙: 비용 항목의 청구는 그 항목의 가장 이른 청구 달(없으면 현재 달)부터 현재 달까지, 규칙(매월 · 쿼터 · 학기) 달마다 자동으로 기록한다.
// 학생은 재학이 된 달부터만(입학 전 달을 거슬러 청구하지 않음). 납부 기한 기본 = 그달 10일.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { dueInvoices } from '../../../lib/finance.ts';
import type { FeeItem, Invoice, Student } from '../../../lib/types.ts';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const st = (id: string, extra: Partial<Student> = {}) => ({ id, name: `가상${id}`, status: '재학', classGroup: '드림반', boarding: true, ...extra }) as Student;
const fee = (id: string, cycle: FeeItem['cycle'], dueDay = 10): FeeItem => ({ id, name: id, amount: 1000, cycle, dueDay, active: true }) as FeeItem;
const inv = (studentId: string, feeId: string, period: string): Invoice =>
  ({ id: `inv-${studentId}-${feeId}-${period}`, studentId, feeId, feeName: feeId, period, amount: 1000, paid: 0, due: `${period}-10`, status: '청구', txIds: [] });

test('처음이면 현재 달만 청구한다 (지난 달을 한꺼번에 만들지 않음), 기한은 그달 10일', () => {
  const out = dueInvoices({ students: [st('a'), st('b')], feeItems: [fee('m', '매월')], discounts: [], invoices: [] }, '2027-04-21');
  assert.deepEqual(out.map(i => i.period), ['2027-04', '2027-04']);
  assert.equal(out[0].due, '2027-04-10');
});

test('빠진 달은 그 항목의 가장 이른 청구 달부터 채운다', () => {
  const out = dueInvoices({ students: [st('a')], feeItems: [fee('m', '매월')], discounts: [], invoices: [inv('a', 'm', '2027-02')] }, '2027-04-21');
  assert.deepEqual(out.map(i => i.period).sort(), ['2027-03', '2027-04']);
});

test('재학이 된 달보다 앞선 달은 청구하지 않는다 (학적 이력 기준)', () => {
  const late = st('n', { history: [{ date: '2027-04-02', status: '재학' }] } as Partial<Student>);
  const out = dueInvoices({ students: [late], feeItems: [fee('m', '매월')], discounts: [], invoices: [inv('a', 'm', '2027-02')] }, '2027-04-21');
  assert.deepEqual(out.map(i => i.period), ['2027-04']);
});

test('이미 있는 청구는 다시 만들지 않는다 · 1회 · 쓰지 않는 항목 · 재학 아닌 학생은 없음', () => {
  const s = { students: [st('a'), st('g', { status: '졸업' })], feeItems: [fee('m', '매월'), fee('once', '한 번'), { ...fee('off', '매월'), active: false }], discounts: [], invoices: [] as Invoice[] };
  const first = dueInvoices(s, '2027-04-21');
  assert.equal(first.length, 1);
  assert.equal(dueInvoices({ ...s, invoices: first }, '2027-04-21').length, 0);
});

test('화면: 「청구 만들기」 단추 · 「청구 시작 달」 칸 없음, 수납 화면이 자동 청구를 기록', () => {
  const fin = read('components/Finance.tsx');
  assert.doesNotMatch(fin, /청구 만들기/);
  assert.doesNotMatch(fin, /청구 시작 달/);
  assert.doesNotMatch(read('lib/types.ts'), /startMonth/);
  assert.match(fin, /dueInvoices/);
});
