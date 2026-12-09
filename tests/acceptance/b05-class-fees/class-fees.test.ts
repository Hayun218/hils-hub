// B-05 1차 · 1월 청구용 반별 금액 입력과 청구 미리보기 (위키 카드 12/9, P1). 매니저만 고친다.
// 금액은 모두 시험용 가짜 값이다. 실제(예상) 금액은 코드 · 커밋 · 시드에 넣지 않는다(개발자가 재무 화면에서 입력).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { invoiceFor, previewInvoices, withClassAmount, entrySeason, pickEntryFee } from '../../../lib/finance.ts';
import type { CalendarEvent, Discount, FeeItem, Invoice, Student } from '../../../lib/types.ts';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');

const st = (id: string, classGroup: string | undefined, boarding: boolean, status: Student['status'] = '재학') =>
  ({ id, name: `가상${id}`, status, classGroup, boarding }) as Student;
const lesson: FeeItem = { id: 'lesson', name: '수업료', amount: 100000, cycle: '매월', dueDay: 10, active: true,
  classAmounts: { 어니스트반: 110000, 드림반: 120000, 콜링반: 130000 } };
const dorm: FeeItem = { id: 'dorm', name: '기숙사비', amount: 50000, cycle: '매월', dueDay: 10, boardingOnly: true, active: true };
const entryIn: FeeItem = { id: 'entry-in', name: '입학금 시즌', amount: 1000, cycle: '한 번', dueDay: 10, active: true, entrySeason: '시즌' };
const entryOut: FeeItem = { id: 'entry-out', name: '입학금 시즌 밖', amount: 2000, cycle: '한 번', dueDay: 10, active: true, entrySeason: '시즌 밖' };
const CAL = [
  { start: '2027-01-07', title: '1쿼터 개학', kind: '학사' },
  { start: '2027-04-19', title: '2쿼터 개학', kind: '학사' },
  { start: '2027-09-01', title: '3쿼터 개학', kind: '학사' },
  { start: '2027-09-20', title: '4쿼터 개학', kind: '학사' },
] as CalendarEvent[];

test('1. 반별 금액: 반 칸을 넣으면 그 반 금액, 비우면 기본 금액', () => {
  assert.equal(invoiceFor(st('a', '콜링반', false), lesson, '2027-01', []).amount, 130000);
  assert.equal(invoiceFor(st('b', undefined, false), lesson, '2027-01', []).amount, 100000, '반이 없는 학생은 기본 금액');
  const cleared = withClassAmount(lesson, '콜링반', undefined);
  assert.equal(cleared.classAmounts?.콜링반, undefined, '비우면 그 반 값이 지워진다(0이 아님)');
  assert.equal(invoiceFor(st('a', '콜링반', false), cleared, '2027-01', []).amount, 100000);
  const set = withClassAmount({ ...lesson, classAmounts: undefined }, '드림반', 140000);
  assert.deepEqual(set.classAmounts, { 드림반: 140000 });
  assert.equal(withClassAmount(set, '드림반', undefined).classAmounts, undefined, '반 값이 모두 비면 classAmounts도 없앤다');
  assert.equal(lesson.classAmounts?.콜링반, 130000, '원본은 바꾸지 않는다');
});

test('2. 기숙생만 항목은 기숙 학생에게만', () => {
  const rows = previewInvoices({ students: [st('a', '드림반', true), st('b', '드림반', false)], feeItems: [lesson, dorm], discounts: [], invoices: [] }, '2027-01');
  const a = rows.find(r => r.studentId === 'a')!;
  const b = rows.find(r => r.studentId === 'b')!;
  assert.ok(a.items.some(i => i.feeId === 'dorm'));
  assert.ok(!b.items.some(i => i.feeId === 'dorm'), '통학생은 기숙사비 없음');
});

test('3. 미리보기: 학생 · 반 · 기숙 · 항목별 금액 · 감면 · 합계, 재학만, 이미 만든 청구는 빼고', () => {
  const disc: Discount[] = [{ id: 'd1', studentId: 'a', feeId: 'lesson', percent: 50, from: '2027-01', reason: '선교사 자녀' }];
  const made: Invoice = { ...invoiceFor(st('c', '어니스트반', false), lesson, '2027-01', []) };
  const rows = previewInvoices({
    students: [st('a', '콜링반', true), st('b', undefined, false), st('c', '어니스트반', false), st('z', '드림반', false, '졸업')],
    feeItems: [lesson, dorm, entryIn], discounts: disc, invoices: [made],
  }, '2027-01');
  assert.deepEqual(rows.map(r => r.studentId), ['a', 'b'], '졸업생 제외, 1월 청구를 이미 다 만든 학생은 줄에서 빠짐');
  const a = rows[0];
  assert.equal(a.classGroup, '콜링반');
  assert.equal(a.boarding, true);
  const l = a.items.find(i => i.feeId === 'lesson')!;
  assert.equal(l.base, 130000);
  assert.equal(l.discount, 65000);
  assert.equal(l.amount, 65000);
  assert.equal(a.discount, 65000);
  assert.equal(a.total, 65000 + 50000);
  assert.ok(!a.items.some(i => i.feeId === 'entry-in'), "'한 번' 항목은 미리보기 · 일괄 청구에 들어가지 않는다");
  assert.equal(rows[1].noClass, true, '반이 비어 있으면 점검 표시(기본 금액 적용)');
  assert.equal(a.noClass, false);
});

test('4. 입학 시즌: 1 · 3쿼터 개학 30일 전부터 14일 뒤까지, 그 밖은 시즌 밖', () => {
  assert.equal(entrySeason('2027-01-07', CAL), '시즌');
  assert.equal(entrySeason('2026-12-08', CAL), '시즌', '1쿼터 개학 30일 전');
  assert.equal(entrySeason('2026-12-07', CAL), '시즌 밖');
  assert.equal(entrySeason('2027-01-21', CAL), '시즌', '개학 14일 뒤');
  assert.equal(entrySeason('2027-01-22', CAL), '시즌 밖');
  assert.equal(entrySeason('2027-04-19', CAL), '시즌 밖', '2쿼터 개학은 시즌이 아니다');
  assert.equal(entrySeason('2027-09-10', CAL), '시즌', '3쿼터');
  assert.equal(entrySeason('2028-03-02', CAL), '시즌 밖', '그해 일정이 없으면 시즌 밖(사람이 고름)');
});

test('4-1. 입학금 고르기: 시즌에 맞는 항목이 기본, 후보는 활성 한 번 항목 전부', () => {
  const fees = [lesson, entryIn, entryOut, { ...entryOut, id: 'old', active: false }];
  const p1 = pickEntryFee(fees, '2027-01-05', CAL);
  assert.equal(p1.selected, 'entry-in');
  assert.deepEqual(p1.options.map(f => f.id), ['entry-in', 'entry-out'], '사용 중인 한 번 항목만, 사람이 바꿀 수 있게');
  assert.equal(pickEntryFee(fees, '2027-05-10', CAL).selected, 'entry-out');
  const one = pickEntryFee([{ ...entryIn, entrySeason: undefined }], '2027-05-10', CAL);
  assert.equal(one.selected, 'entry-in', '시기 표시가 없는 항목 하나면 그것');
  assert.equal(pickEntryFee([lesson], '2027-01-05', CAL).selected, '', '한 번 항목이 없으면 청구 없음');
});

test('6. 장학은 지금처럼 감면 + 사유로 (반별 금액에 %)', () => {
  const d: Discount[] = [{ id: 'd', studentId: 'a', feeId: 'lesson', percent: 50, from: '2027-01', reason: '선교사 자녀' }];
  assert.equal(invoiceFor(st('a', '드림반', false), lesson, '2027-01', d).amount, 60000);
  assert.equal(invoiceFor(st('a', '드림반', false), dorm, '2027-01', d).amount, 50000, '다른 항목은 그대로');
});

test('화면 연결: 비용표 반별 칸 · 미리보기 · 입학 처리 창 고르기', () => {
  const fin = read('components/Finance.tsx');
  assert.match(fin, /withClassAmount/, '비용표에서 반별 금액을 넣고 비운다');
  assert.match(fin, /previewInvoices/, '청구 만들기 전에 미리보기 표');
  assert.match(fin, /entrySeason/, "'한 번' 항목에 입학 시기(시즌 · 시즌 밖)를 정한다");
  const page = read('app/students/[id]/page.tsx');
  assert.match(page, /pickEntryFee/, '입학 처리 창은 입학금을 골라 둔다');
  assert.doesNotMatch(page, /f\.name\.includes\('입학'\)/, '이름에 "입학"이 든 첫 항목만 쓰지 않는다');
});

test('실제 금액을 코드에 넣지 않는다', () => {
  for (const p of ['lib/seed.ts', 'lib/finance.ts', 'components/Finance.tsx']) {
    assert.doesNotMatch(read(p), /550000|750000|200000|3000000|5000000|550,000|750,000/, p);
  }
});
