import { test } from 'node:test';
import assert from 'node:assert/strict';
import { autoCategorize, budgetReport, fiscalMonths, monthClose, schoolYearOf } from './budget.ts';

const tx = (id: string, date: string, out: number, memo: string, extra: object = {}) => ({ id, account: '운영', date, inAmount: 0, outAmount: out, memo, uploadedAt: '', ...extra }) as any;

test('schoolYearOf (회계 연도): 기본 1월, 설정으로 바꿈', () => {
  assert.equal(schoolYearOf('2027-01-15'), 2027);
  assert.equal(schoolYearOf('2026-12-31'), 2026);
  assert.equal(schoolYearOf('2027-02-28', 3), 2026);
  assert.equal(schoolYearOf('2027-03-01', 3), 2027);
});

test('fiscalMonths: 1월 시작이면 1–12월, 3월 시작이면 3월–다음 해 2월', () => {
  const m = fiscalMonths('2027-01-15');
  assert.equal(m.length, 12); assert.equal(m[0], '2027-01'); assert.equal(m[11], '2027-12');
  const m3 = fiscalMonths('2027-01-15', 3);
  assert.equal(m3[0], '2026-03'); assert.equal(m3[11], '2027-02');
});

test('budgetReport · projectSummary: 1월 거래가 그해 예산에 (시작 달을 넘기면 그 기준)', async () => {
  const { projectSummary } = await import('./budget.ts');
  const lines = [{ id: 'l', year: 2027, category: '공과금', kind: '고정', amount: 100000 }] as any;
  const txs = [tx('a', '2027-01-20', 30000, '', { category: '공과금', project: '지원' })];
  assert.equal(budgetReport(lines, txs, 2027).rows.find(x => x.category === '공과금')?.actual, 30000);
  assert.equal(budgetReport(lines, txs, 2027, 3).rows.find(x => x.category === '공과금')?.actual ?? 0, 0);
  assert.equal(projectSummary(txs, 2027)[0]?.outAmount, 30000);
  assert.equal(projectSummary(txs, 2026, 3)[0]?.outAmount, 30000);
});

test('출금 분류: 받는 분 규칙 → 항목, 구입 완료와 금액 · 날짜가 맞으면 연결, 애매하면 비움', () => {
  const rules = [{ id: 'r', pattern: '한국전력', category: '공과금' }];
  const purchases = [
    { id: 'p1', date: '2027-03-02', item: '복사지', amount: 30000, actualAmount: 28000, category: '학습 소모품', reason: '', requester: 't', status: '구매완료', purchasedAt: '2027-03-05' },
    { id: 'p2', date: '2027-03-02', item: 'A', amount: 9000, category: '행사비', reason: '', requester: 't', status: '구매완료', purchasedAt: '2027-03-05' },
    { id: 'p3', date: '2027-03-02', item: 'B', amount: 9000, category: '교재비', reason: '', requester: 't', status: '구매완료', purchasedAt: '2027-03-05' },
  ] as any;
  const r = autoCategorize([
    tx('a', '2027-03-10', 120000, '한국전력 3월'),
    tx('b', '2027-03-06', 28000, '쿠팡'),
    tx('c', '2027-03-06', 9000, '다이소'), // 같은 금액 신청 2건 → 애매
    tx('d', '2027-03-06', 5000, '모르는 곳'),
    tx('e', '2027-03-06', 7000, '이미 분류', { category: '기타' }),
  ], rules, purchases);
  const by = Object.fromEntries(r.bankTx.map(t => [t.id, t]));
  assert.equal(by.a.category, '공과금');
  assert.equal(by.b.category, '학습 소모품');
  assert.deepEqual(by.b.link, { kind: 'purchase', ids: ['p1'] });
  assert.equal(by.c.category, undefined);
  assert.equal(by.d.category, undefined);
  assert.equal(by.e.category, '기타');
  assert.equal(r.done, 2);
});

test('예산 대비 집행: 회계 연도로 거르고, 예산 없는 항목 · 분류 안 된 출금도 보인다', () => {
  const lines = [{ id: 'l', year: 2027, category: '공과금', kind: '고정', amount: 1000000 }] as any;
  const r = budgetReport(lines, [
    tx('a', '2027-03-10', 250000, '', { category: '공과금' }),
    tx('b', '2026-12-10', 999999, '', { category: '공과금' }), // 지난 회계 연도
    tx('c', '2027-04-01', 50000, '', { category: '행사비' }),
    tx('d', '2027-04-02', 7000, ''),
  ], 2027);
  assert.deepEqual(r.rows.map(x => [x.category, x.budget, x.actual, x.rate]), [['행사비', 0, 50000, null], ['공과금', 1000000, 250000, 25]]);
  assert.equal(r.uncategorized, 7000);
  assert.equal(r.totalActual, 307000);
});

test('월 결산: 교육비 · 기타 수입 · 항목별 지출 · 남은 확인', () => {
  const c = monthClose('2027-03', [
    { ...tx('i1', '2027-03-05', 0, '가상학생'), inAmount: 300000, link: { kind: 'invoice', ids: ['x'] } },
    { ...tx('i2', '2027-03-06', 0, '후원'), inAmount: 50000, category: '후원금' },
    { ...tx('i3', '2027-03-07', 0, '?'), inAmount: 10000 },
    tx('o1', '2027-03-08', 120000, '', { category: '공과금', balance: 240000 }),
    tx('o2', '2027-03-09', 5000, ''),
  ], [{ id: 'x', studentId: 's', feeId: 'f', feeName: '교육비', period: '2027-03', amount: 300000, paid: 0, due: '2027-03-10', status: '청구', txIds: [] }] as any, '2027-03-20');
  assert.equal(c.totalIn, 360000);
  assert.equal(c.totalOut, 125000);
  assert.equal(c.net, 235000);
  assert.deepEqual(c.income.map(x => x.label), ['교육비', '후원금', '확인할 입금']);
  assert.deepEqual(c.toCheck, { unlinkedIn: 1, uncategorizedOut: 1, unpaidInvoices: 1 });
  assert.equal(c.closingBalance, 240000);
});

test('지원사업별: 회계 연도 안에서 사업 이름으로 들어온 돈 · 쓴 돈', async () => {
  const { projectSummary } = await import('./budget.ts');
  const r = projectSummary([
    { ...tx('a', '2027-03-02', 0, ''), inAmount: 5000000, project: '청소년 진로 지원' },
    tx('b', '2027-04-02', 120000, '', { project: '청소년 진로 지원' }),
    tx('c', '2027-04-03', 80000, '', { project: ' 독서 캠프 ' }),
    tx('d', '2026-12-03', 99999, '', { project: '청소년 진로 지원' }), // 지난 회계 연도 (기본 1월 시작)
    tx('e', '2027-04-03', 7000, ''),
  ], 2027);
  assert.deepEqual(r, [
    { project: '독서 캠프', inAmount: 0, outAmount: 80000, count: 1 },
    { project: '청소년 진로 지원', inAmount: 5000000, outAmount: 120000, count: 2 },
  ]);
});
