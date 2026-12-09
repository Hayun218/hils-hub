// B-05 1차 범위 추가 16 (개발자 12/9 "입금내역 엑셀 업로드하면 자동으로 기입할 수 있는 기능"). 매니저만 고친다. 이름 · 금액은 가짜.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { rowsToTx } from '../../../lib/bankFile.ts';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('입금만 있는 엑셀(거래일자 · 입금자명 · 입금액)도 읽는다', () => {
  const tx = rowsToTx([['거래일자', '입금자명', '입금액'], ['2027-01-10', '가상보호자', '750,000'], ['2027-01-11', '가상둘', '']], '수납', '2027-01-12T00:00:00Z');
  assert.equal(tx.length, 1);
  assert.equal(tx[0].inAmount, 750000);
  assert.equal(tx[0].outAmount, 0);
  assert.equal(tx[0].memo, '가상보호자');
});

test('입금 · 출금이 다 있는 은행 파일은 예전처럼 읽는다', () => {
  const tx = rowsToTx([['거래일시', '적요', '입금', '출금', '잔액'], ['2027.01.10', '가상', '1000', '', '5000'], ['2027.01.11', '가상', '', '300', '4700']], '은행', 'x');
  assert.equal(tx.length, 2);
  assert.equal(tx[1].outAmount, 300);
});

test('수납 화면(월별 내역)에서 바로 입금 내역을 올리고, 결과를 자동 기입 · 확인 필요로 알린다', () => {
  const up = read('components/DepositUpload.tsx');
  assert.match(up, /rowsToTx/);
  assert.match(up, /autoMatch/);
  assert.match(up, /\.xlsx/);
  assert.match(up, /확인/, '못 맞춘 입금은 확인할 입금으로');
  assert.match(read('components/Finance.tsx'), /DepositUpload/, '수납 월별 내역');
});

// 범위 추가 18 (개발자 12/9 "자동 기입 버튼, 학부모님 명 혹은 학생명으로 서치, 확인 필요한 것은 화면에 떠서 확인")
import { suggestMatch, autoMatch } from '../../../lib/finance.ts';
import type { BankTx, Invoice, Student } from '../../../lib/types.ts';

const stu = (id: string, name: string, guardian: string, guardianPhone?: string) => ({ id, name, guardian, guardianPhone, status: '재학', classGroup: '드림반', boarding: true }) as unknown as Student;
const inv = (id: string, studentId: string, amount: number, due = '2027-01-10'): Invoice =>
  ({ id, studentId, feeId: 'f', feeName: '수업료', period: due.slice(0, 7), amount, paid: 0, due, status: '청구', txIds: [] });
const tx = (memo: string, inAmount: number): BankTx => ({ id: `t-${memo}-${inAmount}`, account: '수납', date: '2027-01-10', inAmount, outAmount: 0, memo, uploadedAt: 'x' }) as BankTx;

test('학부모 이름으로도 찾는다 (금액이 맞으면 자동)', () => {
  const students = [stu('s1', '가상하나', '가상보호'), stu('s2', '가상둘', '다른보호')];
  const m = suggestMatch(tx('가상보호', 500), { students, invoices: [inv('i1', 's1', 500)], rules: [] });
  assert.equal(m.studentId, 's1');
  assert.equal(m.auto, true);
});

test('형제(같은 보호자 연락처)면 두 학생 청구 합계가 맞을 때 함께 자동 기입', () => {
  const students = [stu('s1', '가상하나', '가상보호', '010-0000-0001'), stu('s2', '가상둘', '가상보호', '010-0000-0001')];
  const invoices = [inv('i1', 's1', 500), inv('i2', 's2', 300)];
  const m = suggestMatch(tx('가상보호', 800), { students, invoices, rules: [] });
  assert.equal(m.auto, true);
  assert.deepEqual([...m.invoiceIds].sort(), ['i1', 'i2']);
  const r = autoMatch({ students, invoices, matchRules: [] }, [tx('가상보호', 800)]);
  assert.equal(r.matched, 1);
  assert.equal(r.invoices.every(i => i.paid === i.amount), true);
});

// 개발자 12/9 "연락처 없는 가정은 확인으로 넘겨": 보호자 이름만 같고 연락처가 없으면 같은 가정인지 알 수 없다
test('보호자 이름이 같아도 연락처가 없으면 합계가 맞아도 자동 기입하지 않고 확인으로', () => {
  const students = [stu('s1', '가상하나', '가상보호'), stu('s2', '가상둘', '가상보호')];
  const m = suggestMatch(tx('가상보호', 800), { students, invoices: [inv('i1', 's1', 500), inv('i2', 's2', 300)], rules: [] });
  assert.equal(m.auto, false);
});

test('형제 보호자 이름인데 합계가 안 맞으면 자동 기입하지 않고 확인으로', () => {
  const students = [stu('s1', '가상하나', '가상보호', '010-0000-0001'), stu('s2', '가상둘', '가상보호', '010-0000-0001')];
  const m = suggestMatch(tx('가상보호', 650), { students, invoices: [inv('i1', 's1', 500), inv('i2', 's2', 300)], rules: [] });
  assert.equal(m.auto, false);
});

test('수납 단추 「자동 기입」 · 올린 뒤 확인 필요 입금은 화면(창)에 바로 떠서 하나씩 확인', () => {
  const up = read('components/DepositUpload.tsx');
  assert.match(up, /자동 기입/);
  assert.match(up, /DepositReview|확인할 입금/);
  assert.match(read('components/Finance.tsx') + up, /DepositReview/);
});
