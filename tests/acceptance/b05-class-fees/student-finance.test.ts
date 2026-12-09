// B-05 1차 범위 추가 12 (개발자 12/9 "응 그렇게 진행해줘"): 학생별 수납 상세 · 학생별 금액 조정 · 중등 이상 통학 사유. 매니저만 고친다.
// 금액은 모두 시험용 가짜 값이다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { invoiceFor, studentAmountFor, feeBreakdown, needsCommuteReason } from '../../../lib/finance.ts';
import type { Discount, FeeItem, Student } from '../../../lib/types.ts';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const exists = (p: string) => fs.existsSync(path.join(ROOT, p));

const st = (id: string, classGroup: string, boarding = true, extra: Partial<Student> = {}) =>
  ({ id, name: `가상${id}`, status: '재학', classGroup, boarding, ...extra }) as Student;

const lesson = (studentAmounts?: FeeItem['studentAmounts']): FeeItem => ({
  id: 'lesson', name: '수업료', amount: 100000, cycle: '매월', dueDay: 10, active: true,
  classAmounts: { 드림반: 120000 }, studentAmounts,
});
const adj = (studentId: string, amount: number, from: string) => ({ studentId, amount, from, reason: '시험 사유', by: '가상관리자', at: `${from}-01T00:00:00Z` });

test('학생별 금액: 시작 달부터 반별 금액 대신 쓴다 (그 전 달은 반별 금액)', () => {
  const fee = lesson([adj('s1', 90000, '2027-03')]);
  assert.equal(invoiceFor(st('s1', '드림반'), fee, '2027-02', []).amount, 120000);
  assert.equal(invoiceFor(st('s1', '드림반'), fee, '2027-03', []).amount, 90000);
  assert.equal(invoiceFor(st('s2', '드림반'), fee, '2027-03', []).amount, 120000, '다른 학생은 그대로');
});

test('학생별 금액이 여럿이면 그달에 해당하는 가장 최근 것', () => {
  const fee = lesson([adj('s1', 90000, '2027-03'), adj('s1', 80000, '2027-06')]);
  assert.equal(studentAmountFor(fee, 's1', '2027-05')?.amount, 90000);
  assert.equal(studentAmountFor(fee, 's1', '2027-07')?.amount, 80000);
  assert.equal(studentAmountFor(fee, 's1', '2027-01'), undefined);
});

test('감면 · 장학은 학생별 금액 위에 적용된다', () => {
  const fee = lesson([adj('s1', 100000, '2027-03')]);
  const d: Discount = { id: 'd1', studentId: 's1', feeId: 'lesson', percent: 50, from: '2027-01-01', reason: '시험 장학' };
  assert.equal(invoiceFor(st('s1', '드림반'), fee, '2027-03', [d]).amount, 50000);
});

test('금액표: 기본(반별) → 학생별 조정 → 감면 → 최종, 최종은 청구 금액과 같다', () => {
  const fee = lesson([adj('s1', 100000, '2027-03')]);
  const d: Discount = { id: 'd1', studentId: 's1', feeId: 'lesson', amount: 10000, from: '2027-01-01', reason: '시험 장학' };
  const b = feeBreakdown(st('s1', '드림반'), fee, '2027-03', [d]);
  assert.equal(b.base, 120000);
  assert.equal(b.adjusted?.amount, 100000);
  assert.equal(b.discount, 10000);
  assert.equal(b.final, 90000);
  assert.equal(b.final, invoiceFor(st('s1', '드림반'), fee, '2027-03', [d]).amount);
});

test('통학 사유: 드림 · 콜링 학생이 통학이고 사유가 없으면 필요, 어니스트는 아님', () => {
  assert.equal(needsCommuteReason(st('a', '드림반', false)), true);
  assert.equal(needsCommuteReason(st('b', '콜링반', false)), true);
  assert.equal(needsCommuteReason(st('c', '어니스트반', false)), false);
  assert.equal(needsCommuteReason(st('d', '드림반', true)), false);
  assert.equal(needsCommuteReason(st('e', '드림반', false, { commuteReason: { reason: '시험 사유', at: '2027-03-01', by: '가상' } })), false);
});

test('데이터 모델: types.ts ↔ schema.sql 같이 (학생별 금액 · 통학 사유)', () => {
  const types = read('lib/types.ts');
  assert.match(types, /studentAmounts\?:/);
  assert.match(types, /commuteReason\?:/);
  const schema = read('supabase/schema.sql');
  assert.match(schema, /student_amounts/);
  assert.match(schema, /commute_reason/);
});

test('화면: 학생별 수납 상세 화면이 있고, 미납 내역 · 수납 내역에서 학생 이름으로 들어간다', () => {
  const page = 'app/admin/finance/student/[id]/page.tsx';
  assert.ok(exists(page), page);
  const src = read(page);
  assert.match(src, /feeBreakdown/, '금액표');
  assert.match(src, /studentAmounts/, '학생별 금액 조정');
  assert.match(src, /reason/, '조정 사유');
  assert.match(src, /can\([^)]*'accounting'\)/, '회계 권한만');
  assert.match(read('components/Finance.tsx'), /\/admin\/finance\/student\//);
});

test('화면: 중등 이상 통학이면 학생 상세에서 사유를 받는다', () => {
  assert.match(read('app/students/[id]/page.tsx'), /needsCommuteReason|commuteReason/);
});

test('명단 파일의 기숙 칸이 비어 있으면 반으로 정한다: 어니스트 = 통학, 드림 · 콜링 = 기숙 (개발자 12/9)', () => {
  const src = read('app/api/roster/route.ts');
  assert.match(src, /어니스트반[\s\S]{0,200}boarding|boarding[\s\S]{0,200}어니스트반/);
});
