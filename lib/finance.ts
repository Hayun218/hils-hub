// 재무 계산 (순수 함수, React · Supabase 없음): 비용표 → 학생별 청구, 은행 입금 → 청구 매칭.
// 설계: docs/plan/system-spec.md 4장. 검사: lib/finance.test.ts (npm test)
import type { BankTx, Discount, FeeItem, Invoice, MatchRule, Student } from './types';
import { quarterStartMonths, SEMESTER_CHARGE_MONTHS } from './rules.ts';

/** 그달(YYYY-MM)에 이 비용을 자동으로 청구하는가. '한 번'(입학금 등)은 손으로 청구한다.
 *  쿼터 = 학사일정 개학 달(9월에 3 · 4쿼터가 같이 시작하면 한 번, 결정 대기), 학기 = SEMESTER_CHARGE_MONTHS(결정 대기) */
export function chargesInMonth(fee: FeeItem, ym: string): boolean {
  const m = Number(ym.slice(5, 7));
  if (fee.cycle === '매월') return true;
  if (fee.cycle === '쿼터') return quarterStartMonths(Number(ym.slice(0, 4))).includes(m);
  if (fee.cycle === '학기') return SEMESTER_CHARGE_MONTHS.includes(m);
  return false;
}

const inRange = (d: Discount, ym: string) => d.from.slice(0, 7) <= ym && (!d.to || d.to.slice(0, 7) >= ym);

/** 한 학생 · 한 비용 · 한 달의 청구 (감면 반영). 금액이 0이면 '면제' */
export function invoiceFor(s: Student, fee: FeeItem, ym: string, discounts: Discount[]): Invoice {
  let amount: number = (s.classGroup ? fee.classAmounts?.[s.classGroup] : undefined) ?? fee.amount;
  for (const d of discounts) {
    if (d.studentId !== s.id || (d.feeId && d.feeId !== fee.id) || !inRange(d, ym)) continue;
    if (d.percent) amount -= Math.round((amount * d.percent) / 100);
    if (d.amount) amount -= d.amount;
  }
  amount = Math.max(0, amount);
  const day = String(Math.min(Math.max(fee.dueDay || 1, 1), 28)).padStart(2, '0');
  return {
    id: `inv-${s.id}-${fee.id}-${ym}`, studentId: s.id, feeId: fee.id, feeName: fee.name, period: ym,
    amount, paid: 0, due: `${ym}-${day}`, status: amount ? '청구' : '면제', txIds: [],
  };
}

/** 그달 새로 만들 청구만 돌려준다 (재학 학생 × 그달 청구하는 비용, 이미 있는 것은 빼고) */
export function generateInvoices(
  s: { students: Student[]; feeItems: FeeItem[]; discounts: Discount[]; invoices: Invoice[] },
  ym: string,
): Invoice[] {
  const have = new Set(s.invoices.map(i => i.id));
  const out: Invoice[] = [];
  for (const st of s.students) {
    if (st.status !== '재학') continue;
    for (const fee of s.feeItems) {
      if (!fee.active || !chargesInMonth(fee, ym) || (fee.boardingOnly && !st.boarding)) continue;
      const inv = invoiceFor(st, fee, ym, s.discounts);
      if (!have.has(inv.id)) out.push(inv);
    }
  }
  return out;
}

export const isOpen = (i: Invoice) => i.status === '청구' || i.status === '일부';
export const remaining = (i: Invoice) => Math.max(0, i.amount - i.paid);

/** 기한이 지났는데 다 내지 않은 청구 */
export function unpaidInvoices(invoices: Invoice[], today: string): Invoice[] {
  return invoices.filter(i => isOpen(i) && i.due < today);
}

const norm = (x: string) => x.replace(/\s+/g, '').toLowerCase();

/** memo에 이름이 들어 있는 학생 (다른 학생 이름의 일부인 이름은 빼고, 긴 이름 우선) */
function studentsInMemo(memo: string, students: Student[]): Student[] {
  const m = norm(memo);
  const hits = students.filter(s => norm(s.name).length >= 2 && m.includes(norm(s.name)));
  return hits.filter(s => !hits.some(o => norm(o.name) !== norm(s.name) && norm(o.name).includes(norm(s.name))));
}

/** 그 학생의 미납 청구를 기한 순서로 앞에서부터 더해 금액과 딱 맞는 묶음 */
function exactPrefix(open: Invoice[], amount: number): string[] | null {
  let sum = 0;
  const ids: string[] = [];
  for (const i of open) {
    sum += remaining(i);
    ids.push(i.id);
    if (sum === amount) return ids;
    if (sum > amount) return null;
  }
  return null;
}

export interface MatchSuggestion { studentId?: string; invoiceIds: string[]; auto: boolean; reason: string }

/** 입금 한 건이 누구의 어떤 청구인지 제안. auto면 사람 확인 없이 반영해도 된다 */
export function suggestMatch(tx: BankTx, ctx: { students: Student[]; invoices: Invoice[]; rules: MatchRule[] }): MatchSuggestion {
  if (!(tx.inAmount > 0)) return { invoiceIds: [], auto: false, reason: '출금' };
  const m = norm(tx.memo);
  const rule = ctx.rules.find(r => r.studentId && norm(r.pattern) && m.includes(norm(r.pattern)));
  let studentId = rule?.studentId;
  let reason = rule ? `규칙 "${rule.pattern}"` : '';
  if (!studentId) {
    const hits = studentsInMemo(tx.memo, ctx.students);
    const names = new Set(hits.map(s => norm(s.name)));
    if (names.size !== 1) return { invoiceIds: [], auto: false, reason: hits.length ? '이름이 여럿' : '이름 없음' };
    if (hits.length > 1) return { invoiceIds: [], auto: false, reason: `동명이인 ${hits.length}명` };
    studentId = hits[0].id;
    reason = '이름';
  }
  const open = ctx.invoices.filter(i => i.studentId === studentId && isOpen(i)).sort((a, b) => a.due.localeCompare(b.due));
  const ids = exactPrefix(open, tx.inAmount);
  if (ids) return { studentId, invoiceIds: ids, auto: true, reason: `${reason} · 금액 일치` };
  return { studentId, invoiceIds: open.map(i => i.id), auto: false, reason: open.length ? `${reason} · 금액 다름` : `${reason} · 미납 청구 없음` };
}

/** 입금을 청구에 나눠 넣는다 (기한 오래된 것부터) */
export function applyPayment(invoices: Invoice[], tx: BankTx, invoiceIds: string[]): Invoice[] {
  const order = invoices.filter(i => invoiceIds.includes(i.id)).sort((a, b) => a.due.localeCompare(b.due)).map(i => i.id);
  let left = tx.inAmount;
  const pay = new Map<string, number>();
  for (const id of order) {
    const inv = invoices.find(i => i.id === id)!;
    const n = Math.min(remaining(inv), left);
    if (n > 0) { pay.set(id, n); left -= n; }
  }
  return invoices.map(i => {
    const n = pay.get(i.id);
    if (n === undefined) return i;
    const paid = i.paid + n;
    return { ...i, paid, status: paid >= i.amount ? '납부' : '일부', txIds: i.txIds.includes(tx.id) ? i.txIds : [...i.txIds, tx.id] };
  });
}

/** 아직 연결 안 된 입금 중 확실한 것만 자동으로 반영 */
export function autoMatch(
  s: { students: Student[]; invoices: Invoice[]; matchRules: MatchRule[] },
  txs: BankTx[],
): { invoices: Invoice[]; bankTx: BankTx[]; matched: number } {
  let invoices = s.invoices;
  let matched = 0;
  const byDate = [...txs].sort((a, b) => a.date.localeCompare(b.date));
  const done = new Map<string, BankTx>();
  for (const t of byDate) {
    if (t.link || !(t.inAmount > 0)) continue;
    const m = suggestMatch(t, { students: s.students, invoices, rules: s.matchRules });
    if (!m.auto) continue;
    invoices = applyPayment(invoices, t, m.invoiceIds);
    done.set(t.id, { ...t, link: { kind: 'invoice', ids: m.invoiceIds }, confirmedBy: 'auto' });
    matched++;
  }
  return { invoices, bankTx: txs.map(t => done.get(t.id) || t), matched };
}

/** 손으로 고른 매칭을 규칙으로 남긴다 (같은 memo가 다음 달에 오면 자동) */
export function learnRule(rules: MatchRule[], memo: string, target: { studentId?: string; category?: string }): MatchRule[] {
  const pattern = norm(memo);
  if (!pattern || rules.some(r => norm(r.pattern) === pattern)) return rules;
  return [...rules, { id: `rule-${pattern}`, pattern, ...target }];
}

export const ym = (d: string) => d.slice(0, 7);
