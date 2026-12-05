// 재무 2단계 틀 (기획 4장): 출금 항목 자동 분류 · 예산 대비 집행 · 월 결산.
// 예산 값은 아직 비워 둔다: 지난 내역을 올리면 분석해서 항목 · 금액을 채울 예정 (사용자 2026-12-03). 지금은 틀만.
// 순수 함수라 화면과 테스트가 같은 계산을 쓴다.
import type { BankTx, BudgetLine, Invoice, MatchRule, PurchaseRequest } from './types';

/** 지출 항목 (예산 항목). 구입 신청 항목과 같은 이름을 앞에 두고, 고정 지출 항목을 더한다 */
export const EXPENSE_CATEGORIES = [
  '학습 소모품', '교재비', '청소·생활용품', '시설·비품', '행사비', '급식·기숙', '차량·교통',
  '인건비', '임대료', '공과금', '통신비', '보험료', '세금·수수료', '기타',
] as const;
/** 고정 지출로 시작하는 항목 (매달 같은 곳에 같은 금액) */
export const FIXED_CATEGORIES = new Set(['인건비', '임대료', '공과금', '통신비', '보험료']);

const norm = (x: string) => x.replace(/\s+/g, '').toLowerCase();
const days = (a: string, b: string) => Math.abs(new Date(`${a}T00:00:00`).getTime() - new Date(`${b}T00:00:00`).getTime()) / 864e5;

/** 회계 연도: 시작 달(SchoolInfo.fiscalStartMonth, 기본 1월 = 달력 해) 전이면 지난해. 시작 달은 결정 대기라 화면 칸 없이 값만 */
export const schoolYearOf = (date: string, startMonth = 1) => Number(date.slice(0, 4)) - (Number(date.slice(5, 7)) < startMonth ? 1 : 0);

/** 그 날짜가 든 회계 연도의 열두 달 YYYY-MM (수납 화면 달 목록) */
export function fiscalMonths(today: string, startMonth = 1): string[] {
  const y = schoolYearOf(today, startMonth);
  return Array.from({ length: 12 }, (_, i) => {
    const m0 = startMonth - 1 + i;
    return `${y + Math.floor(m0 / 12)}-${String((m0 % 12) + 1).padStart(2, '0')}`;
  });
}

/**
 * 출금 자동 분류: 아직 항목이 없는 출금만.
 * ① 손으로 한 번 고른 받는 분 규칙(MatchRule.category) ② 구입 완료된 구입 신청과 금액이 같고 날짜가 7일 안이면 그 신청의 항목 + 연결.
 * 확실하지 않으면 비워 둔다 (거래 내역 "분류 필요").
 */
export function autoCategorize(txs: BankTx[], rules: MatchRule[], purchases: PurchaseRequest[]): { bankTx: BankTx[]; done: number } {
  let done = 0;
  const used = new Set(txs.flatMap(t => (t.link?.kind === 'purchase' ? t.link.ids : [])));
  const out = txs.map(t => {
    if (!(t.outAmount > 0) || t.category) return t;
    const memo = norm(t.memo);
    const rule = rules.find(r => r.category && memo && memo.includes(norm(r.pattern)));
    if (rule) { done++; return { ...t, category: rule.category, confirmedBy: 'auto' }; }
    const hits = purchases.filter(p => !used.has(p.id) && (p.status === '구매완료' || p.status === '전표등록')
      && (p.actualAmount ?? p.amount) === t.outAmount && days(p.purchasedAt || p.date, t.date) <= 7);
    if (hits.length === 1) {
      used.add(hits[0].id); done++;
      return { ...t, category: hits[0].category, link: { kind: 'purchase' as const, ids: [hits[0].id] }, confirmedBy: 'auto' };
    }
    return t;
  });
  return { bankTx: out, done };
}

export interface BudgetRow { category: string; kind: BudgetLine['kind']; budget: number; actual: number; rate: number | null; note?: string }

/** 예산 대비 집행 (학년도). 예산 줄이 없는 항목도 쓴 돈이 있으면 보여 준다 */
export function budgetReport(lines: BudgetLine[], txs: BankTx[], year: number, startMonth = 1): { rows: BudgetRow[]; uncategorized: number; totalBudget: number; totalActual: number } {
  const spent = new Map<string, number>();
  let uncategorized = 0;
  for (const t of txs) {
    if (!(t.outAmount > 0) || schoolYearOf(t.date, startMonth) !== year) continue;
    if (!t.category) { uncategorized += t.outAmount; continue; }
    spent.set(t.category, (spent.get(t.category) || 0) + t.outAmount);
  }
  const mine = lines.filter(l => l.year === year);
  const cats = [...new Set([...mine.map(l => l.category), ...spent.keys()])];
  const rows = cats.map(c => {
    const l = mine.find(x => x.category === c);
    const budget = l?.amount || 0, actual = spent.get(c) || 0;
    return { category: c, kind: l?.kind || (FIXED_CATEGORIES.has(c) ? '고정' : '변동'), budget, actual, rate: budget ? Math.round((actual / budget) * 100) : null, note: l?.note };
  }).sort((a, b) => order(a.category) - order(b.category));
  return { rows, uncategorized, totalBudget: rows.reduce((a, r) => a + r.budget, 0), totalActual: rows.reduce((a, r) => a + r.actual, 0) + uncategorized };
}
const order = (c: string) => { const i = (EXPENSE_CATEGORIES as readonly string[]).indexOf(c); return i < 0 ? 99 : i; };

export interface MonthClose {
  month: string;
  income: { label: string; amount: number }[]; // 교육비(청구 연결) · 후원금 · 지원사업 …
  expense: { label: string; amount: number }[]; // 항목별
  totalIn: number; totalOut: number; net: number;
  closingBalance?: number; // 그 달 마지막 거래의 잔액
  toCheck: { unlinkedIn: number; uncategorizedOut: number; unpaidInvoices: number };
}

/** 월 결산 한 장: 들어온 돈 · 나간 돈 · 남은 돈과 아직 확인할 것 */
export function monthClose(month: string, txs: BankTx[], invoices: Invoice[], today: string): MonthClose {
  const mine = txs.filter(t => t.date.startsWith(month)).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const add = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) || 0) + v);
  const inc = new Map<string, number>(), exp = new Map<string, number>();
  for (const t of mine) {
    if (t.inAmount > 0) add(inc, t.link?.kind === 'invoice' ? '교육비' : t.category || '확인할 입금', t.inAmount);
    if (t.outAmount > 0) add(exp, t.category || '분류 필요', t.outAmount);
  }
  const list = (m: Map<string, number>) => [...m].map(([label, amount]) => ({ label, amount })).sort((a, b) => b.amount - a.amount);
  const totalIn = mine.reduce((a, t) => a + t.inAmount, 0), totalOut = mine.reduce((a, t) => a + t.outAmount, 0);
  const last = [...mine].reverse().find(t => t.balance !== undefined);
  return {
    month, income: list(inc), expense: list(exp), totalIn, totalOut, net: totalIn - totalOut,
    closingBalance: last?.balance,
    toCheck: {
      unlinkedIn: mine.filter(t => t.inAmount > 0 && !t.link && !t.category).length,
      uncategorizedOut: mine.filter(t => t.outAmount > 0 && !t.category).length,
      unpaidInvoices: invoices.filter(i => i.period === month && (i.status === '청구' || i.status === '일부') && i.due < today).length,
    },
  };
}

/** 지원사업별 모음 (학년도): 거래에 붙인 사업 이름으로 들어온 돈 · 쓴 돈. 정산 자료(거래 목록)를 사업별로 뽑는 데 쓴다 */
export function projectSummary(txs: BankTx[], year: number, startMonth = 1): { project: string; inAmount: number; outAmount: number; count: number }[] {
  const m = new Map<string, { project: string; inAmount: number; outAmount: number; count: number }>();
  for (const t of txs) {
    const p = t.project?.trim();
    if (!p || schoolYearOf(t.date, startMonth) !== year) continue;
    const x = m.get(p) || { project: p, inAmount: 0, outAmount: 0, count: 0 };
    x.inAmount += t.inAmount; x.outAmount += t.outAmount; x.count++;
    m.set(p, x);
  }
  return [...m.values()].sort((a, b) => a.project.localeCompare(b.project));
}
