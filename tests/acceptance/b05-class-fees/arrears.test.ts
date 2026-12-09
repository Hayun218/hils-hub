// B-05 1차 범위 추가 4 (개발자 12/9 hub 직접 승인): 가정별 누적 미납. 매니저만 고친다.
// 보호자 연락처가 같은 학생(형제)을 한 가정으로 묶어 기한 지난 미납을 합친다. 합계가 큰 순서, 줄을 누르면 그 가정의 밀린 청구.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { familyArrears } from '../../../lib/finance.ts';
import type { Invoice, Student } from '../../../lib/types.ts';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');

const st = (id: string, guardianPhone: string) => ({ id, name: `가상${id}`, status: '재학', guardianPhone, boarding: false }) as Student;
const inv = (id: string, studentId: string, amount: number, due: string, extra: Partial<Invoice> = {}): Invoice =>
  ({ id, studentId, feeId: 'f', feeName: '수업료', period: due.slice(0, 7), amount, paid: 0, due, status: '청구', txIds: [], ...extra });

const students = [st('a', '010-1111-2222'), st('b', '01011112222'), st('c', '010-3333-4444'), st('d', ''), st('e', '')];
const TODAY = '2027-03-15';

test('형제(보호자 연락처 같음, 하이픈 무시)는 한 가정으로 합친다', () => {
  const rows = familyArrears(students, [
    inv('1', 'a', 100, '2027-01-10'),
    inv('2', 'b', 100, '2027-02-10'),
    inv('3', 'b', 100, '2027-03-10', { paid: 40, status: '일부' }),
  ], TODAY);
  assert.equal(rows.length, 1);
  assert.deepEqual([...rows[0].studentIds].sort(), ['a', 'b']);
  assert.equal(rows[0].total, 260, '남은 돈 합 (일부 낸 것은 남은 만큼)');
  assert.equal(rows[0].oldestDue, '2027-01-10');
  assert.equal(rows[0].months, 3, '밀린 달 수 = 서로 다른 청구 달');
  assert.deepEqual([...rows[0].invoiceIds].sort(), ['1', '2', '3']);
});

test('기한 안 지난 것 · 납부 · 면제 · 취소는 빼고, 연락처 없으면 학생 한 명이 한 가정', () => {
  const rows = familyArrears(students, [
    inv('1', 'c', 100, '2027-03-20'),
    inv('2', 'c', 100, '2027-01-10', { paid: 100, status: '납부' }),
    inv('3', 'c', 100, '2027-01-10', { status: '면제' }),
    inv('4', 'c', 100, '2027-01-10', { status: '취소' }),
    inv('5', 'd', 50, '2027-02-10'),
    inv('6', 'e', 70, '2027-02-10'),
  ], TODAY);
  assert.deepEqual(rows.map(r => r.studentIds), [['e'], ['d']], '합계 큰 순서, 연락처 빈 학생끼리는 묶지 않음');
  assert.deepEqual(rows.map(r => r.total), [70, 50]);
});

test('화면: 미납 내역 탭은 가정별 줄 펼침 (범위 추가 11로 그달 탭에서 옮김)', () => {
  const fin = read('components/Finance.tsx');
  assert.match(fin, /familyArrears/);
  const start = fin.search(/(function|const) ArrearsTab/);
  const end = fin.indexOf('\n}', start);
  assert.match(fin.slice(start, end), /ExpandItem/, '가정 줄을 누르면 그 가정의 밀린 청구');
});
