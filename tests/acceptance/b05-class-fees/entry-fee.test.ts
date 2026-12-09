// B-05 1차 범위 추가 22 (개발자 12/9): "입학금은 입학일 기준 30일 이내 납부 원칙, 서명도 같이. 1회 청구 따로 하지 말고 입학 처리 때 자연스럽게 청구.
// 학칙 · 서식에 반영, 「1회 납부 청구」 단추는 없애라" + "같은 입금은 날짜가 아니라 시간을 보고 확인". 매니저만 고친다. 금액 · 이름은 가짜.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { entryInvoices, autoMatch } from '../../../lib/finance.ts';
import { rowsToTx, mergeTx } from '../../../lib/bankFile.ts';
import type { FeeItem, Invoice, Student } from '../../../lib/types.ts';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const CAL = [{ start: '2027-01-05', title: '1쿼터 개학' }, { start: '2027-04-19', title: '2쿼터 개학' }, { start: '2027-09-06', title: '3쿼터 개학' }];
const fee = (id: string, season: '시즌' | '시즌 밖', amount: number): FeeItem =>
  ({ id, name: `입학금 ${season}`, amount, cycle: '한 번', dueDay: 10, active: true, entrySeason: season, activeFrom: '2027-01' }) as FeeItem;
const FEES = [fee('in', '시즌', 300), fee('out', '시즌 밖', 500)];
const st = (id: string, admittedAt?: string, status: Student['status'] = '재학') =>
  ({ id, name: `가상${id}`, status, classGroup: '드림반', boarding: true, admittedAt }) as Student;

test('입학 처리한 학생에게 입학 시기에 맞는 입학금이 자동 청구되고, 기한은 입학일부터 30일', () => {
  const out = entryInvoices({ students: [st('a', '2027-04-05'), st('b', '2027-01-07')], feeItems: FEES, discounts: [], invoices: [], calendar: CAL }, '2027-04-21');
  const a = out.find(i => i.studentId === 'a')!;
  assert.equal(a.feeId, 'out', '2쿼터 개학 앞 = 시즌 밖');
  assert.equal(a.amount, 500);
  assert.equal(a.due, '2027-05-05');
  assert.equal(a.period, '2027-04');
  assert.equal(out.find(i => i.studentId === 'b')!.feeId, 'in', '1쿼터 개학 직후 = 시즌');
});

test('이미 입학금 청구가 있거나 · 입학일이 없거나 · 입학금 항목을 켜기 전에 입학한 학생은 청구 없음', () => {
  const have: Invoice = { id: 'x', studentId: 'a', feeId: 'in', feeName: '입학금', period: '2027-04', amount: 300, paid: 0, due: '2027-05-05', status: '청구', txIds: [] };
  const out = entryInvoices({
    students: [st('a', '2027-04-05'), st('n'), st('old', '2026-03-02'), st('q', '2027-04-01', '문의')],
    feeItems: FEES, discounts: [], invoices: [have], calendar: CAL,
  }, '2027-04-21');
  assert.equal(out.length, 0);
});

test('같은 입금 판정은 시간을 본다: 시간이 같으면 확인, 시간이 다르면 다른 입금', () => {
  const students = [{ id: 'a', name: '가나다', status: '재학', boarding: true, classGroup: '드림반' } as Student];
  const inv = (id: string, due: string): Invoice => ({ id, studentId: 'a', feeId: 'f', feeName: '수업료', period: due.slice(0, 7), amount: 300000, paid: 0, due, status: '청구', txIds: [] });
  const run = (files: string[][][]) => {
    let invoices = [inv('mar', '2027-03-10'), inv('apr', '2027-04-10')]; let bank: ReturnType<typeof rowsToTx> = [];
    const matched: number[] = [];
    for (const rows of files) {
      const m = mergeTx(bank, rowsToTx(rows, '운영 계좌', 'x'));
      const r = autoMatch({ students, invoices, matchRules: [] }, m.all);
      bank = r.bankTx; invoices = r.invoices; matched.push(r.matched);
    }
    return { matched, apr: invoices.find(i => i.id === 'apr')!.paid };
  };
  const full = [['거래일시', '적요', '입금', '출금', '내용', '잔액'], ['2027-03-05 10:11:12', '타행이체', '300000', '0', '가나다', '1000000']];
  const sameTime = [['거래일시', '입금자명', '입금액'], ['2027-03-05 10:11:12', '가나다', '300000']];
  const noTime = [['거래일자', '입금자명', '입금액'], ['2027-03-05', '가나다', '300000']];
  const otherTime = [['거래일시', '입금자명', '입금액'], ['2027-03-05 15:00:00', '가나다', '300000']];
  assert.deepEqual(run([full, sameTime]), { matched: [1, 0], apr: 0 }, '같은 시각 = 같은 입금 → 자동 안 함');
  assert.deepEqual(run([full, noTime]), { matched: [1, 0], apr: 0 }, '한쪽에 시각이 없으면 날짜 · 금액이 같을 때 확인');
  assert.equal(run([full, otherTime]).matched[1], 1, '시각이 다르면 다른 입금 → 자동');
});

test('화면 · 학칙 · 서식: 「1회 납부 청구」 단추 없음, 입학 처리 창에 30일 안내, 학칙 제28조 · 별지 11에 반영', () => {
  assert.doesNotMatch(read('components/Finance.tsx'), /1회 납부 청구/);
  const admit = read('app/students/[id]/page.tsx');
  assert.doesNotMatch(admit, />입학금 청구</, '입학 처리 창의 입학금 청구 체크 칸 없음');
  assert.match(admit, /30일/);
  const hak = read('content/hakchik.md');
  const a28 = hak.slice(hak.indexOf('### 제28조'), hak.indexOf('### 제29조'));
  assert.match(a28, /⑦ 학부모는 별지 11을 제출할 때 입학금 납부를 함께 확인하며, 입학금은 정식 입학일부터 30일 이내에 낸다/);
  const f11 = read('content/forms/byeolji-11.md');
  assert.match(f11, /입학금 납부 확인/);
  assert.match(f11, /30일/);
  assert.match(f11, /우리는 위 내용을 지킬 것을 서약합니다\./, '서약 원문은 그대로');
  assert.match(read('lib/types.ts'), /time\?:/, 'BankTx 거래 시각');
});
