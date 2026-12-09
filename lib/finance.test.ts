// 재무 계산 검사: npm test (node --test, 타입은 Node가 지운다)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyPayment, autoMatch, defaultBoarding, dueInvoices, entryInvoices, periodLabel, byClassName, canUnlink, familyArrears, unlinkTx, chargesInMonth, generateInvoices, learnRule, feeBreakdown, noticeDrafts, invoiceFor, pickEntryFee, previewInvoices, suggestMatch, unpaidInvoices } from './finance.ts';
import type { BankTx, Discount, FeeItem, Invoice, Student } from './types.ts';
import { mergeTx, rowsToTx, timeOf } from './bankFile.ts';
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

test('previewInvoices: generateInvoices와 같은 청구 집합 (반별 금액 · 기숙만 · 감면 · 이미 만든 청구)', () => {
  const fees: FeeItem[] = [
    { ...tuition, classAmounts: { 콜링반: 310000 } },
    { id: 'dorm', name: '기숙비', amount: 40000, cycle: '매월', dueDay: 10, boardingOnly: true, active: true },
    { id: 'once', name: '입학금', amount: 1000, cycle: '한 번', dueDay: 10, active: true },
  ];
  const students = [st('a', '가상가', '재학', { boarding: true, classGroup: '콜링반' }), st('b', '가상나', '재학', { classGroup: undefined }), st('c', '가상다', '졸업')];
  const discounts = [{ id: 'd', studentId: 'a', feeId: 'tuition', percent: 10, from: '2027-01', reason: '형제' }];
  const s = { students, feeItems: fees, discounts, invoices: [generateInvoices({ students, feeItems: fees, discounts, invoices: [] }, '2027-01')[2]] };
  const gen = generateInvoices(s, '2027-01');
  const rows = previewInvoices(s, '2027-01');
  const fromRows = rows.flatMap(r => r.items.map(i => `${r.studentId}|${i.feeId}|${i.amount}`)).sort();
  assert.deepEqual(fromRows, gen.map(i => `${i.studentId}|${i.feeId}|${i.amount}`).sort());
  assert.equal(rows.reduce((n, r) => n + r.total, 0), gen.reduce((n, i) => n + i.amount, 0));
});

test('pickEntryFee: 시기가 반대로 정해진 항목 하나뿐이면 골라 두지 않는다', () => {
  const cal = [{ start: '2027-01-07', title: '1쿼터 개학' }];
  const onlySeason: FeeItem = { id: 'e', name: '입학금', amount: 1000, cycle: '한 번', dueDay: 10, active: true, entrySeason: '시즌' };
  assert.equal(pickEntryFee([onlySeason], '2027-05-10', cal).selected, '');
  assert.equal(pickEntryFee([onlySeason], '2027-01-05', cal).selected, 'e');
});

test('unlinkTx: 남은 입금이 풀린 청구와 다른 청구 둘에 걸쳐 있으면 둘 다 같은 규칙으로 다시 나눈다', () => {
  const a: Invoice = { id: 'a', studentId: 's', feeId: 'a', feeName: 'a', period: '2027-01', amount: 100, paid: 0, due: '2027-01-05', status: '청구', txIds: [] };
  const c: Invoice = { ...a, id: 'c', feeId: 'c', feeName: 'c', amount: 50, due: '2027-01-10' };
  const t1: BankTx = { ...tx('가상', 40, '2027-01-03'), id: 't1', link: { kind: 'invoice', ids: ['a'] } };
  const t2: BankTx = { ...tx('가상', 110, '2027-01-04'), id: 't2', link: { kind: 'invoice', ids: ['a', 'c'] } };
  let list = applyPayment([a, c], t1, ['a']);
  list = applyPayment(list, t2, ['a', 'c']);
  assert.deepEqual(list.map(i => [i.paid, i.status]), [[100, '납부'], [50, '납부']]);
  const r = unlinkTx(list, [t1, t2], 't1');
  const [ra, rc] = r.invoices;
  assert.deepEqual([ra.paid, ra.status, ra.txIds], [100, '납부', ['t2']]);
  assert.deepEqual([rc.paid, rc.status, rc.txIds], [10, '일부', ['t2']]);
  assert.equal(r.bankTx.find(t => t.id === 't1')!.link, undefined);
  assert.deepEqual(r.bankTx.find(t => t.id === 't2')!.link, t2.link);
});

test('unlinkTx: 다시 나눌 범위에 면제 · 취소 청구가 있으면 풀지 않는다 (남은 입금 돈이 두 번 잡히지 않게)', () => {
  const a: Invoice = { id: 'a', studentId: 's', feeId: 'a', feeName: 'a', period: '2027-01', amount: 100, paid: 0, due: '2027-01-05', status: '청구', txIds: [] };
  const b: Invoice = { ...a, id: 'b', feeId: 'b', feeName: 'b', amount: 200, due: '2027-01-10' };
  const t1: BankTx = { ...tx('가상', 50, '2027-01-03'), id: 't1', link: { kind: 'invoice', ids: ['a'] } };
  const t2: BankTx = { ...tx('가상', 150, '2027-01-04'), id: 't2', link: { kind: 'invoice', ids: ['a', 'b'] } };
  let list = applyPayment([a, b], t1, ['a']);
  list = applyPayment(list, t2, ['a', 'b']).map(i => (i.id === 'b' ? { ...i, status: '면제' as const } : i));
  const txs = [t1, t2];
  assert.ok(canUnlink(list, txs, 't1'), '남은 입금 t2가 면제 청구 b에 걸쳐 있다');
  assert.ok(canUnlink(list, txs, 't2'), '푸는 입금 자신이 면제 청구에 걸쳐 있다');
  const r = unlinkTx(list, txs, 't1');
  assert.ok(r.blocked);
  assert.equal(r.invoices, list, '아무것도 바꾸지 않는다');
  assert.equal(r.bankTx, txs);
  // 불변식: 청구에 들어간 돈의 합은 연결된 입금 합을 넘지 않는다
  const paidSum = r.invoices.reduce((n, i) => n + i.paid, 0);
  const linkedIn = r.bankTx.filter(t => t.link?.kind === 'invoice').reduce((n, t) => n + t.inAmount, 0);
  assert.ok(paidSum <= linkedIn, `${paidSum} <= ${linkedIn}`);
});

test('unlinkTx 불변식: 풀고 난 뒤 입금마다 청구에 들어간 몫 합 ≤ 그 입금 금액', () => {
  const mk = (id: string, amount: number, due: string): Invoice => ({ id, studentId: 's', feeId: id, feeName: id, period: '2027-01', amount, paid: 0, due, status: '청구', txIds: [] });
  const t1: BankTx = { ...tx('가상', 70, '2027-01-02'), id: 't1', link: { kind: 'invoice', ids: ['a', 'b'] } };
  const t2: BankTx = { ...tx('가상', 90, '2027-01-03'), id: 't2', link: { kind: 'invoice', ids: ['b', 'c'] } };
  const t3: BankTx = { ...tx('가상', 30, '2027-01-04'), id: 't3', link: { kind: 'invoice', ids: ['c'] } };
  const txs = [t1, t2, t3];
  let list = [mk('a', 50, '2027-01-05'), mk('b', 60, '2027-01-06'), mk('c', 80, '2027-01-07')];
  for (const t of txs) list = applyPayment(list, t, t.link!.ids);
  for (const off of ['t1', 't2', 't3']) {
    const r = unlinkTx(list, txs, off);
    assert.equal(r.blocked, undefined);
    // 몫 다시 계산: 남은 입금을 날짜 순서로 기한 순서대로 나눈 결과를 그대로 따라가며 입금별 합을 센다
    for (const t of r.bankTx.filter(x => x.link?.kind === 'invoice')) {
      const got = r.invoices.filter(i => i.txIds.includes(t.id));
      assert.ok(got.every(i => t.link!.ids.includes(i.id)), `${off}: ${t.id}는 연결된 청구에만`);
    }
    const paidSum = r.invoices.reduce((n, i) => n + i.paid, 0);
    const linkedIn = r.bankTx.filter(t => t.link?.kind === 'invoice').reduce((n, t) => n + t.inAmount, 0);
    assert.ok(paidSum <= linkedIn, `${off}: ${paidSum} <= ${linkedIn}`);
    for (const i of r.invoices) assert.ok(i.paid <= i.amount, `${off}: ${i.id}`);
    assert.equal(r.bankTx.find(t => t.id === off)!.link, undefined);
  }
});

test('familyArrears: 졸업 학생 미납도 넣고, 합계가 같으면 오래된 기한 먼저', () => {
  const mk = (id: string, studentId: string, due: string): Invoice => ({ id, studentId, feeId: 'f', feeName: 'f', period: due.slice(0, 7), amount: 100, paid: 0, due, status: '청구', txIds: [] });
  const students = [st('g', '가상졸업', '졸업', { guardianPhone: '' }), st('h', '가상재학', '재학', { guardianPhone: '010-0000-0001' })];
  const rows = familyArrears(students, [mk('1', 'h', '2027-02-10'), mk('2', 'g', '2027-01-10')], '2027-03-01');
  assert.deepEqual(rows.map(r => r.studentIds), [['g'], ['h']]);
});

test('모든 비용 100% 감면이면 금액표 최종 0원 · 청구 면제 (B-05 학생 수납 상세)', () => {
  const s = { id: 'z1', name: '가상학생', status: '재학', classGroup: '드림반', boarding: true } as Student;
  const fee: FeeItem = { id: 'f1', name: '수업료', amount: 100000, cycle: '매월', dueDay: 10, active: true, studentAmounts: [{ studentId: 'z1', amount: 80000, from: '2027-01', reason: '시험', by: '가상', at: '2027-01-01T00:00:00Z' }] };
  const d: Discount = { id: 'd1', studentId: 'z1', percent: 100, from: '2027-01-01', reason: '시험 장학' };
  const b = feeBreakdown(s, fee, '2027-03', [d]);
  assert.equal(b.final, 0);
  assert.equal(b.discount, 80000);
  assert.equal(invoiceFor(s, fee, '2027-03', [d]).status, '면제');
});

test('입금자명에 다른 보호자 이름 둘이 섞이면 자동 기입하지 않는다 (이름이 여럿)', () => {
  const students = [
    { id: 'g1', name: '가상하나', guardian: '가상엄마', status: '재학', boarding: true },
    { id: 'g2', name: '가상둘', guardian: '가상아빠', status: '재학', boarding: true },
  ] as Student[];
  const tx = { id: 't', account: 'x', date: '2027-01-10', inAmount: 100, outAmount: 0, memo: '가상엄마 가상아빠', uploadedAt: 'x' } as BankTx;
  const m = suggestMatch(tx, { students, invoices: [], rules: [] });
  assert.equal(m.auto, false);
  assert.equal(m.reason, '이름이 여럿');
});

test('재무 표 학생 순서: 반(어니스트 → 드림 → 콜링 → 반 없음) → 이름', () => {
  const xs = [{ name: '나', classGroup: '드림반' }, { name: '가', classGroup: '콜링반' }, { name: '다', classGroup: '어니스트반' }, { name: '가', classGroup: '드림반' }, { name: '라', classGroup: undefined }];
  assert.deepEqual([...xs].sort(byClassName).map(x => `${x.classGroup || '-'}${x.name}`), ['어니스트반다', '드림반가', '드림반나', '콜링반가', '-라']);
});

test('납부 안내: 지난 미납만 있는 가정도 안내하고, 보냄 표시는 그 미납 청구에 남긴다', () => {
  const s = [{ id: 'n1', name: '가상하나', guardian: '가상보호', guardianPhone: '010-0000-0009', status: '재학', boarding: true }] as Student[];
  const inv: Invoice[] = [{ id: 'old', studentId: 'n1', feeId: 'f', feeName: '수업료', period: '2027-03', amount: 200, paid: 0, due: '2027-03-10', status: '청구', txIds: [] }];
  const d = noticeDrafts({ students: s, invoices: inv, ym: '2027-04', today: '2027-04-21', account: '' });
  assert.equal(d.length, 1);
  assert.deepEqual(d[0].invoiceIds, ['old']);
  assert.match(d[0].text, /이전 달 미납 200원/);
});

// ── B-05 2바퀴 보완 ──
const sib = (id: string, name: string, phone: string) => ({ id, name, guardian: '가상보호', guardianPhone: phone, status: '재학', boarding: true, classGroup: '드림반' }) as Student;
const due = (id: string, sid: string, d: string, amount: number): Invoice => ({ id, studentId: sid, feeId: 'f', feeName: '수업료', period: d.slice(0, 7), amount, paid: 0, due: d, status: '청구', txIds: [] });

test('P1-1 보호자 이름만 같은 다른 가정(연락처 다름)이면 자동 기입하지 않는다', () => {
  const students = [sib('a', '가상가', '010-0000-0001'), sib('b', '가상나', '010-0000-0002')];
  const invoices = [due('ib', 'b', '2027-03-10', 300000), due('ia', 'a', '2027-03-10', 300000)];
  const m = suggestMatch(tx('가상보호', 300000, '2027-03-05'), { students, invoices, rules: [] });
  assert.equal(m.auto, false);
  assert.equal(m.reason, '같은 보호자 이름 가정 여럿');
  assert.equal(autoMatch({ students, invoices, matchRules: [] }, [tx('가상보호', 300000, '2027-03-05')]).matched, 0);
});

test('P1-1 한 가정 형제: 같은 기한 청구가 남으면 확인, 기한 경계에서 끝나면 자동', () => {
  const students = [sib('a', '가상가', '010-0000-0001'), sib('b', '가상나', '010-0000-0001')];
  const invoices = [due('ia', 'a', '2027-03-10', 300000), due('ib', 'b', '2027-03-10', 300000), due('ia4', 'a', '2027-04-10', 300000)];
  assert.equal(suggestMatch(tx('가상보호', 300000), { students, invoices, rules: [] }).auto, false, '형제 중 누구 것인지 모름');
  const both = suggestMatch(tx('가상보호', 600000), { students, invoices, rules: [] });
  assert.equal(both.auto, true);
  assert.deepEqual([...both.invoiceIds].sort(), ['ia', 'ib']);
});

test('P1-2 다른 형식 파일로 같은 입금을 다시 올리면 자동 기입하지 않고 확인 (같은 입금이 이미 있음)', () => {
  const students = [st('a', '가상가')];
  let invoices = [due('mar', 'a', '2027-03-10', 300000), due('apr', 'a', '2027-04-10', 300000)];
  let bank: BankTx[] = [];
  const runs: number[] = [];
  for (const rows of [[['거래일자', '입금', '출금', '내용', '잔액'], ['2027-03-05', '300000', '0', '가상가', '1000000']], [['거래일자', '입금자명', '입금액'], ['2027-03-05', '가상가', '300000']]]) {
    const m = mergeTx(bank, rowsToTx(rows, '운영 계좌', 'x'));
    const a = autoMatch({ students, invoices, matchRules: [] }, m.all);
    bank = a.bankTx; invoices = a.invoices; runs.push(a.matched);
  }
  assert.deepEqual(runs, [1, 0]);
  assert.equal(invoices.find(i => i.id === 'apr')!.paid, 0);
  const second = bank.find(t => !t.link)!;
  assert.equal(suggestMatch(second, { students, invoices, rules: [], bankTx: bank }).reason, '같은 입금이 이미 있음');
});

test('P1-3 금액 0원 항목은 자동 청구하지 않고, 꺼 둔 달은 켠 달(activeFrom)부터만 채운다', () => {
  const students = [{ ...st('a', '가상가'), history: [] }] as Student[];
  const zero: FeeItem = { id: 'z', name: '새 항목', amount: 0, cycle: '매월', dueDay: 10, active: true };
  assert.equal(dueInvoices({ students, feeItems: [zero], discounts: [], invoices: [] }, '2027-04-21').length, 0);
  const old = { ...due('inv-a-f2-2026-12', 'a', '2026-12-10', 100), feeId: 'f2', paid: 100, status: '납부' as const };
  const back: FeeItem = { id: 'f2', name: '수업료', amount: 100, cycle: '매월', dueDay: 10, active: true, activeFrom: '2027-04' };
  assert.deepEqual(dueInvoices({ students, feeItems: [back], discounts: [], invoices: [old] }, '2027-04-21').map(i => i.period), ['2027-04']);
  // activeFrom이 없는 항목은 예전 규칙(가장 이른 청구 달부터)
  assert.equal(dueInvoices({ students, feeItems: [{ ...back, activeFrom: undefined }], discounts: [], invoices: [old] }, '2027-04-21').length, 4);
});

test('P2-4 납부 안내: 그달 청구가 없는 가정은 「모두 납부」 없이 이전 달 미납만, 그달 다 낸 가정은 「모두 납부」', () => {
  const s = [sib('a', '가상가', '010-0000-0001')];
  const past = due('old', 'a', '2027-03-10', 200);
  const noMonth = noticeDrafts({ students: s, invoices: [past], ym: '2027-04', today: '2027-04-21', account: '' })[0];
  assert.doesNotMatch(noMonth.text, /모두 납부/);
  const paidMonth = { ...due('apr', 'a', '2027-04-10', 300), paid: 300, status: '납부' as const };
  const withMonth = noticeDrafts({ students: s, invoices: [past, paidMonth], ym: '2027-04', today: '2027-04-21', account: '' })[0];
  assert.match(withMonth.text, /4월 교육비는 모두 납부되었습니다/);
});

test('M4 달 범위 글자 · M7 새 학생 기숙 기본값', () => {
  assert.equal(periodLabel('2027-01'), '2027년 1월부터');
  assert.equal(periodLabel('2027-01', '2027-06'), '2027년 1월 ~ 6월');
  assert.equal(periodLabel('2027-11', '2028-02'), '2027년 11월 ~ 2028년 2월');
  assert.equal(defaultBoarding('초등'), false);
  assert.equal(defaultBoarding('중고등'), true);
});

// ── B-05 범위 추가 22 · reviewer 2바퀴 P1 ──
test('거래 시각 읽기 (거래일시 칸 · 엑셀 숫자), 시각은 id에 넣지 않는다', () => {
  assert.equal(timeOf('2027-03-05 10:11:12'), '10:11:12');
  assert.equal(timeOf('2027.03.05 9:05'), '09:05');
  assert.equal(timeOf('2027-03-05'), undefined);
  assert.equal(timeOf('46086.5'), '12:00:00');
  const [a] = rowsToTx([['거래일시', '입금자명', '입금액'], ['2027-03-05 10:11:12', '가상', '100']], '운영', 'x');
  const [b] = rowsToTx([['거래일자', '입금자명', '입금액'], ['2027-03-05', '가상', '100']], '운영', 'x');
  assert.equal(a.time, '10:11:12');
  assert.equal(a.id, b.id, '저장된 id 규칙 그대로');
});

test('같은 보호자 이름 여러 학생: 모두 같은 연락처일 때만 형제 자동, 한 명이라도 연락처가 없으면 확인', () => {
  const invoices = [due('ia', 'a', '2027-03-10', 300000), due('ib', 'b', '2027-04-10', 300000)];
  const run = (students: Student[]) => suggestMatch(tx('가상보호', 600000), { students, invoices, rules: [] });
  const mixed = run([sib('a', '가상가', '010-0000-0001'), sib('b', '가상나', '')]);
  assert.deepEqual([mixed.auto, mixed.reason], [false, '보호자 연락처로 가정을 확인할 수 없음']);
  assert.equal(run([sib('a', '가상가', ''), sib('b', '가상나', '')]).auto, false);
  assert.equal(run([sib('a', '가상가', '010-0000-0001'), sib('b', '가상나', '010-0000-0001')]).auto, true);
  // 보호자 이름으로 한 명만 걸리면 연락처가 없어도 금액이 맞으면 자동
  assert.equal(suggestMatch(tx('가상보호', 300000), { students: [sib('a', '가상가', '')], invoices: [invoices[0]], rules: [] }).auto, true);
});

test('입금 한 파일 안의 같은 날 · 같은 금액 입금 두 건은 서로 막지 않는다 (이미 처리된 입금만 비교)', () => {
  const students = [st('a', '가상가'), st('b', '가상나')];
  const invoices = [due('ia', 'a', '2027-03-10', 300000), due('ib', 'b', '2027-03-10', 300000)];
  assert.equal(autoMatch({ students, invoices, matchRules: [] }, [tx('가상가', 300000), tx('가상나', 300000)]).matched, 2);
});

test('입학금 자동 청구: 감면 반영 · 기한은 달을 넘겨 입학일 + 30일 · 입학금 항목이 없으면 없음', () => {
  const fee: FeeItem = { id: 'in', name: '입학금', amount: 1000, cycle: '한 번', dueDay: 10, active: true, activeFrom: '2027-01' };
  const s = [{ ...st('a', '가상가'), admittedAt: '2027-01-20' }] as Student[];
  const disc: Discount[] = [{ id: 'd', studentId: 'a', feeId: 'in', percent: 50, from: '2027-01', reason: '형제' }];
  const [i] = entryInvoices({ students: s, feeItems: [fee], discounts: disc, invoices: [], calendar: [] }, '2027-04-21');
  assert.equal(i.amount, 500);
  assert.equal(i.due, '2027-02-19');
  assert.equal(i.period, '2027-01');
  assert.equal(entryInvoices({ students: s, feeItems: [{ ...fee, active: false }], discounts: [], invoices: [], calendar: [] }, '2027-04-21').length, 0);
});
