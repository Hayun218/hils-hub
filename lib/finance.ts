// 재무 계산 (순수 함수, React · Supabase 없음): 비용표 → 학생별 청구, 은행 입금 → 청구 매칭.
// 설계: docs/plan/system-spec.md 4장. 검사: lib/finance.test.ts (npm test)
import type { BankTx, CalendarEvent, Discount, FeeItem, Invoice, MatchRule, Student } from './types';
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

/** 이 학생에게 그달 이 항목을 청구하는가. 지금은 항목 주기(chargesInMonth)만 본다.
 *  가정별 납부 방식(1개월 · 쿼터, 개발자 확인 대기)이 정해지면 여기 한 곳에서 학생 값을 본다 */
export const chargesFor = (_s: Student, fee: FeeItem, ym: string) => chargesInMonth(fee, ym);

const inRange = (d: Discount, ym: string) => d.from.slice(0, 7) <= ym && (!d.to || d.to.slice(0, 7) >= ym);

/** 학생 줄 순서: 반(어니스트 → 드림 → 콜링, 반 없음은 뒤) → 이름 (명단 내보내기와 같은 반 순서). 재무 표 공통 */
const CLASS_ORDER = ['어니스트반', '드림반', '콜링반'];
export function byClassName(a: Pick<Student, 'classGroup' | 'name'>, b: Pick<Student, 'classGroup' | 'name'>) {
  const ca = CLASS_ORDER.indexOf(a.classGroup || ''), cb = CLASS_ORDER.indexOf(b.classGroup || '');
  return (ca < 0 ? 9 : ca) - (cb < 0 ? 9 : cb) || a.name.localeCompare(b.name, 'ko');
}

/** 그달 그 학생에게 적용되는 학생별 금액 조정 (시작 달 ≤ 그달 중 가장 최근 것) */
export function studentAmountFor(fee: FeeItem, studentId: string, ym: string) {
  return (fee.studentAmounts || []).filter(a => a.studentId === studentId && a.from.slice(0, 7) <= ym).sort((a, b) => a.from.localeCompare(b.from) || a.at.localeCompare(b.at)).pop();
}

/** 금액표 한 줄: 기본(반별 또는 기본) → 학생별 조정 → 감면 · 장학 → 최종. 청구(invoiceFor)도 이 계산을 그대로 쓴다 */
export function feeBreakdown(s: Student, fee: FeeItem, ym: string, discounts: Discount[]) {
  const base: number = (s.classGroup ? fee.classAmounts?.[s.classGroup] : undefined) ?? fee.amount;
  const adjusted = studentAmountFor(fee, s.id, ym);
  let amount = adjusted?.amount ?? base;
  const before = amount;
  for (const d of discounts) {
    if (d.studentId !== s.id || (d.feeId && d.feeId !== fee.id) || !inRange(d, ym)) continue;
    if (d.percent) amount -= Math.round((amount * d.percent) / 100);
    if (d.amount) amount -= d.amount;
  }
  const final = Math.max(0, amount);
  return { base, adjusted, discount: before - final, final };
}

/** 통학 사유가 필요한가: 드림 · 콜링(중등 이상) 학생이 통학이고 사유가 없을 때 */
export const needsCommuteReason = (s: Student) => (s.classGroup === '드림반' || s.classGroup === '콜링반') && !s.boarding && !s.commuteReason?.reason?.trim();

/** 한 학생 · 한 비용 · 한 달의 청구 (학생별 금액 · 감면 반영, feeBreakdown). 금액이 0이면 '면제' */
export function invoiceFor(s: Student, fee: FeeItem, ym: string, discounts: Discount[]): Invoice {
  const amount = feeBreakdown(s, fee, ym, discounts).final;
  const day = String(Math.min(Math.max(fee.dueDay || 10, 1), 28)).padStart(2, '0'); // 납부 기한 기본 그달 10일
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
      if (!fee.active || !chargesFor(st, fee, ym) || (fee.boardingOnly && !st.boarding)) continue;
      const inv = invoiceFor(st, fee, ym, s.discounts);
      if (!have.has(inv.id)) out.push(inv);
    }
  }
  return out;
}

const nextYm = (ym: string) => { const y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7)); return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`; };

/** 학생이 재학이 된 달 (학적 이력에서 status '재학'인 가장 최근 줄). 없으면 제한 없음 */
export function enrolledMonth(s: Student): string | undefined {
  return (s.history || []).filter(h => h.status === '재학' && h.date).map(h => h.date.slice(0, 7)).sort().pop();
}

/** 규칙대로 지금까지 생겨야 하는데 아직 없는 청구 (자동 기록용, 「청구 만들기」 단추 대신).
 *  항목마다 시작 = 그 항목의 가장 이른 기존 청구 달(없으면 현재 달), 시작 ~ 현재 달을 generateInvoices 규칙(재학 · 기숙만 · chargesFor · 이미 있는 id 빼기)으로.
 *  학생은 재학이 된 달부터만. 한 번 기록하면 다시 부르면 0건 */
export function dueInvoices(s: { students: Student[]; feeItems: FeeItem[]; discounts: Discount[]; invoices: Invoice[] }, today: string): Invoice[] {
  const now = today.slice(0, 7);
  const out: Invoice[] = [];
  for (const fee of s.feeItems) {
    if (!fee.active || fee.cycle === '한 번') continue;
    const first = s.invoices.filter(i => i.feeId === fee.id).map(i => i.period).sort()[0];
    let start = first && first < now ? first : now;
    // 켠 달(activeFrom)보다 앞 달은 채우지 않는다 (꺼 둔 동안의 달)
    if (fee.activeFrom && fee.activeFrom > start) start = fee.activeFrom;
    for (let ym = start; ym <= now; ym = nextYm(ym)) {
      const students = s.students.filter(st => {
        const e = enrolledMonth(st);
        if (e && e > ym) return false;
        // 그 학생 금액이 0원인 항목(새로 추가해 금액을 아직 안 넣은 항목 등)은 청구하지 않는다. 감면으로 0원이 된 것은 그대로 기록
        const b = feeBreakdown(st, fee, ym, s.discounts);
        return (b.adjusted?.amount ?? b.base) > 0;
      });
      out.push(...generateInvoices({ ...s, students, feeItems: [fee], invoices: [...s.invoices, ...out] }, ym));
    }
  }
  return out;
}

/** 반별 금액 한 칸을 넣거나(값) 비운다(undefined). 반 값이 모두 비면 classAmounts를 없앤다. 원본은 그대로 */
export function withClassAmount(fee: FeeItem, cls: string, value: number | undefined): FeeItem {
  const next: Record<string, number> = { ...(fee.classAmounts || {}) };
  if (value === undefined) delete next[cls];
  else next[cls] = value;
  const { classAmounts: _drop, ...rest } = fee;
  return Object.keys(next).length ? { ...rest, classAmounts: next } : rest;
}

export interface PreviewItem { feeId: string; feeName: string; base: number; discount: number; amount: number }
export interface PreviewRow {
  studentId: string; classGroup?: string; boarding: boolean; noClass: boolean;
  items: PreviewItem[]; discount: number; total: number;
}

/** 아직 기록되지 않은 청구의 학생별 미리보기 (generateInvoices와 같은 대상 · 같은 invoiceFor 계산). 새로 만들 청구가 없는 학생은 뺀다 */
export function previewInvoices(
  s: { students: Student[]; feeItems: FeeItem[]; discounts: Discount[]; invoices: Invoice[] },
  ym: string,
): PreviewRow[] {
  const made = generateInvoices(s, ym);
  const rows: PreviewRow[] = [];
  for (const st of s.students) {
    const mine = made.filter(i => i.studentId === st.id);
    if (!mine.length) continue;
    const items = mine.map(inv => {
      const fee = s.feeItems.find(f => f.id === inv.feeId)!;
      const base = invoiceFor(st, fee, ym, []).amount;
      return { feeId: inv.feeId, feeName: inv.feeName, base, discount: base - inv.amount, amount: inv.amount };
    });
    rows.push({
      studentId: st.id, classGroup: st.classGroup, boarding: !!st.boarding, noClass: !st.classGroup, items,
      discount: items.reduce((n, i) => n + i.discount, 0), total: items.reduce((n, i) => n + i.amount, 0),
    });
  }
  return rows;
}

/** 입학 시즌 창: 1 · 3쿼터 개학 SEASON_BEFORE_DAYS일 전 ~ SEASON_AFTER_DAYS일 뒤 (양끝 포함) */
export const SEASON_BEFORE_DAYS = 30;
export const SEASON_AFTER_DAYS = 14;
const dayNo = (d: string) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10))) / 86400000;

/** 그 날짜의 입학 시기. 학사일정의 "1쿼터 개학" · "3쿼터 개학"(setQuarterStarts와 같은 해석) 기준, 일정이 없으면 시즌 밖 */
export function entrySeason(date: string, cal: Pick<CalendarEvent, 'start' | 'title'>[]): '시즌' | '시즌 밖' {
  const d = dayNo(date);
  for (const e of cal) {
    const m = e.title.match(/([1-4])쿼터 개학/);
    if (!m || (m[1] !== '1' && m[1] !== '3')) continue;
    const diff = d - dayNo(e.start);
    if (diff >= -SEASON_BEFORE_DAYS && diff <= SEASON_AFTER_DAYS) return '시즌';
  }
  return '시즌 밖';
}

/** 입학 처리 창의 입학금 후보(활성 '한 번' 항목 전부)와 기본으로 고를 것 ('' = 청구 안 함) */
export function pickEntryFee(fees: FeeItem[], date: string, cal: Pick<CalendarEvent, 'start' | 'title'>[]): { options: FeeItem[]; selected: string } {
  const options = fees.filter(f => f.active && f.cycle === '한 번');
  const season = entrySeason(date, cal);
  const pick = options.find(f => f.entrySeason === season)
    || options.find(f => !f.entrySeason && f.name.includes('입학'))
    || (options.length === 1 && !options[0].entrySeason ? options[0] : undefined);
  return { options, selected: pick?.id || '' };
}

export const isOpen = (i: Invoice) => i.status === '청구' || i.status === '일부';
export const remaining = (i: Invoice) => Math.max(0, i.amount - i.paid);

/** 기한이 지났는데 다 내지 않은 청구 */
export function unpaidInvoices(invoices: Invoice[], today: string): Invoice[] {
  return invoices.filter(i => isOpen(i) && i.due < today);
}

export interface FamilyArrears { key: string; studentIds: string[]; total: number; oldestDue: string; months: number; invoiceIds: string[] }

/** 가정별 누적 미납: 기한 지난 미납(unpaidInvoices)을 보호자 연락처(숫자만)가 같은 학생끼리 합친다.
 *  연락처가 없으면 학생 한 명이 한 가정. 졸업 · 퇴교 학생 미납도 넣는다. 합계 큰 순서(같으면 오래된 기한 먼저) */
/** 가정 묶기 열쇠: 보호자 연락처 숫자가 같으면 한 가정(형제), 연락처가 없으면 학생 한 명이 한 가정 */
export const familyKeyOf = (students: Student[]) => (id: string) => {
  const phone = (students.find(s => s.id === id)?.guardianPhone || '').replace(/\D/g, '');
  return phone ? `tel-${phone}` : `st-${id}`;
};

export function familyArrears(students: Student[], invoices: Invoice[], today: string): FamilyArrears[] {
  const keyOf = familyKeyOf(students);
  const groups = new Map<string, FamilyArrears & { periods: Set<string> }>();
  for (const i of unpaidInvoices(invoices, today)) {
    const key = keyOf(i.studentId);
    const g = groups.get(key) || { key, studentIds: [], total: 0, oldestDue: i.due, months: 0, invoiceIds: [], periods: new Set<string>() };
    if (!g.studentIds.includes(i.studentId)) g.studentIds.push(i.studentId);
    g.total += remaining(i);
    if (i.due < g.oldestDue) g.oldestDue = i.due;
    g.periods.add(i.period);
    g.invoiceIds.push(i.id);
    groups.set(key, g);
  }
  return [...groups.values()]
    .map(({ periods, ...g }) => ({ ...g, months: periods.size }))
    .sort((a, b) => b.total - a.total || a.oldestDue.localeCompare(b.oldestDue));
}

export interface NoticeDraft { key: string; studentIds: string[]; guardian: string; phone: string; text: string; total: number; arrears: number; invoiceIds: string[] }
const wonText = (n: number) => `${n.toLocaleString('ko-KR')}원`;

/** 가정별 납부 안내문 초안 (복사해 보내고 「보냄 표시」, 알림톡 발송은 후속 카드에서 이 초안을 그대로 보낸다).
 *  가정 = familyKeyOf. 그달(ym) 남은 청구가 있거나 지난 달 미납(기한 지남)이 있는 가정만. 글에는 그 가정 학생 이름 · 금액 · 기한 · 이전 달 미납 · 납부 안내만 */
export function noticeDrafts(o: { students: Student[]; invoices: Invoice[]; ym: string; today: string; account: string }): NoticeDraft[] {
  const keyOf = familyKeyOf(o.students);
  const open = o.invoices.filter(i => isOpen(i) && remaining(i) > 0);
  const past = unpaidInvoices(o.invoices, o.today).filter(i => i.period < o.ym);
  const groups = new Map<string, NoticeDraft & { dues: string[]; pastIds: string[] }>();
  const add = (i: Invoice, now: boolean) => {
    const key = keyOf(i.studentId);
    const s = o.students.find(x => x.id === i.studentId);
    const g = groups.get(key) || { key, studentIds: [], guardian: s?.guardian?.trim() || '', phone: s?.guardianPhone || '', text: '', total: 0, arrears: 0, invoiceIds: [], dues: [], pastIds: [] };
    if (!g.studentIds.includes(i.studentId)) g.studentIds.push(i.studentId);
    if (now) { g.total += remaining(i); g.dues.push(i.due); g.invoiceIds.push(i.id); } else { g.arrears += remaining(i); g.pastIds.push(i.id); }
    groups.set(key, g);
  };
  for (const i of open.filter(i => i.period === o.ym)) add(i, true);
  for (const i of past) add(i, false);
  const monthKeys = new Set(o.invoices.filter(i => i.period === o.ym && i.status !== '취소').map(i => keyOf(i.studentId)));
  const y = Number(o.ym.slice(0, 4)), m = Number(o.ym.slice(5, 7));
  return [...groups.values()].map(({ dues, pastIds, ...g }) => {
    const names = g.studentIds.map(id => o.students.find(x => x.id === id)?.name || '').filter(Boolean).join(' · ');
    const due = dues.sort()[0];
    const parts = [
      `[HILS] ${g.guardian || names} 학부모님, ${y}년 ${m}월 교육비 안내입니다.`,
      g.total ? `${names}: ${wonText(g.total)}${due ? `(기한 ${Number(due.slice(5, 7))}/${Number(due.slice(8, 10))})` : ''}.`
        // 그달 청구가 실제로 있고 다 낸 가정만 「모두 납부」, 그달 청구가 없으면 이 줄을 빼고 이전 달 미납만
        : monthKeys.has(g.key) ? `${names}: ${m}월 교육비는 모두 납부되었습니다.` : '',
      g.arrears ? `이전 달 미납 ${wonText(g.arrears)}.` : '',
      o.account.trim() ? `납부 계좌: ${o.account.trim()}` : '',
    ];
    // 「보냄 표시」를 남길 청구: 그달 청구, 그달 청구가 없으면(지난 미납만) 그 미납 청구
    return { ...g, invoiceIds: g.invoiceIds.length ? g.invoiceIds : pastIds, text: parts.filter(Boolean).join(' ') };
  }).sort((a, b) => (b.total + b.arrears) - (a.total + a.arrears));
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
export function suggestMatch(tx: BankTx, ctx: { students: Student[]; invoices: Invoice[]; rules: MatchRule[]; bankTx?: BankTx[] }): MatchSuggestion {
  if (!(tx.inAmount > 0)) return { invoiceIds: [], auto: false, reason: '출금' };
  // 다른 파일 형식으로 같은 입금을 다시 올리면 id가 달라진다: 날짜 · 입금액이 같은 입금이 이미 처리(연결)되어 있고 시각이 같거나 한쪽이라도 시각이 없으면 사람 확인
  // (시각이 둘 다 있고 다르면 다른 입금. 적요는 파일마다 달라 비교하지 않는다. 한 번에 올린 아직 처리 안 된 입금끼리는 서로 막지 않는다)
  if (ctx.bankTx?.some(o => o.id !== tx.id && o.link && o.date === tx.date && o.inAmount === tx.inAmount && (!o.time || !tx.time || o.time === tx.time))) {
    return { invoiceIds: [], auto: false, reason: '같은 입금이 이미 있음' };
  }
  const m = norm(tx.memo);
  const rule = ctx.rules.find(r => r.studentId && norm(r.pattern) && m.includes(norm(r.pattern)));
  let studentId = rule?.studentId;
  let reason = rule ? `규칙 "${rule.pattern}"` : '';
  if (!studentId) {
    const hits = studentsInMemo(tx.memo, ctx.students);
    const names = new Set(hits.map(s => norm(s.name)));
    // 보호자 이름(2글자 이상, 공백 무시)으로도 찾는다. 같은 보호자 = 형제
    const gHits = ctx.students.filter(s => norm(s.guardian || '').length >= 2 && m.includes(norm(s.guardian || '')));
    const guardians = new Set(gHits.map(s => norm(s.guardian || '')));
    if (names.size > 1 || guardians.size > 1) return { invoiceIds: [], auto: false, reason: '이름이 여럿' };
    if (names.size === 1 && guardians.size === 1 && !hits.every(h => gHits.includes(h))) return { invoiceIds: [], auto: false, reason: '이름이 여럿' };
    if (names.size === 1) {
      if (hits.length > 1) return { invoiceIds: [], auto: false, reason: `동명이인 ${hits.length}명` };
      studentId = hits[0].id;
      reason = '이름';
    } else if (gHits.length === 1) {
      studentId = gHits[0].id;
      reason = '보호자 이름';
    } else if (gHits.length > 1) {
      // 형제: 그 학생들의 미납 청구를 합쳐 기한 순 앞에서부터 더해 금액이 딱 맞을 때만 자동 (청구는 여러 학생 것)
      const ids = new Set(gHits.map(x => x.id));
      const open = ctx.invoices.filter(i => ids.has(i.studentId) && isOpen(i)).sort((a, b) => a.due.localeCompare(b.due));
      // 보호자 이름만 같은 다른 가정(familyKeyOf 다름)이면 누구 돈인지 모른다
      const keyOf = familyKeyOf(ctx.students);
      // 모두 같은 보호자 연락처(tel- 가정 키 하나)일 때만 형제로 합산. 한 명이라도 연락처가 없으면 가정을 확인할 수 없어 확인으로
      const keys = new Set(gHits.map(x => keyOf(x.id)));
      if ([...keys].some(k => !k.startsWith('tel-'))) return { invoiceIds: open.map(i => i.id), auto: false, reason: '보호자 연락처로 가정을 확인할 수 없음' };
      if (keys.size > 1) return { invoiceIds: open.map(i => i.id), auto: false, reason: '같은 보호자 이름 가정 여럿' };
      const hit = exactPrefix(open, tx.inAmount);
      // 금액이 맞아도 같은 기한의 청구가 남으면(형제 중 누구 것인지 모름) 확인으로
      const atBoundary = hit && !open.slice(hit.length).some(i => i.due === open[hit.length - 1].due);
      if (hit && atBoundary) return { studentId: ctx.invoices.find(i => i.id === hit[0])?.studentId, invoiceIds: hit, auto: true, reason: `보호자 이름 · 형제 ${gHits.length}명 · 금액 일치` };
      return { studentId: gHits[0].id, invoiceIds: open.map(i => i.id), auto: false, reason: `보호자 이름 · 형제 ${gHits.length}명 · 금액 다름` };
    } else return { invoiceIds: [], auto: false, reason: '이름 없음' };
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

/** 취소는 낸 돈이 없을 때만 (먼저 입금 연결을 풀어야 한다) */
export const canCancel = (i: Invoice) => i.paid === 0 && i.status !== '취소';

/** 연결을 풀 때 다시 나눌 범위: 푸는 입금이 닿은 청구 + 남은 입금으로 그 청구와 이어진 청구 · 입금 (나눔 순서가 서로 얽히므로) */
function unlinkScope(invoices: Invoice[], bankTx: BankTx[], txId: string) {
  const t0 = bankTx.find(t => t.id === txId);
  const linked = (t: BankTx, i: Invoice) => i.txIds.includes(t.id) || (t.link?.kind === 'invoice' && t.link.ids.includes(i.id));
  const ids = new Set(t0 ? invoices.filter(i => linked(t0, i)).map(i => i.id) : []);
  const others = bankTx.filter(t => t.id !== txId && t.link?.kind === 'invoice');
  const touching = new Set<BankTx>();
  for (let grew = true; grew;) {
    grew = false;
    for (const t of others) {
      if (touching.has(t) || !invoices.some(i => ids.has(i.id) && linked(t, i))) continue;
      touching.add(t);
      for (const i of invoices) if (linked(t, i) && !ids.has(i.id)) { ids.add(i.id); grew = true; }
    }
  }
  return { t0, ids, touching };
}

export const UNLINK_BLOCKED = '면제 · 취소된 청구에 걸친 입금이라 연결을 풀 수 없습니다';

/** 연결을 풀 수 있는가: 다시 나눌 범위에 면제 · 취소 청구가 있으면 그 청구가 받은 몫을 알 수 없어 막는다 ('' = 풀 수 있음) */
export function canUnlink(invoices: Invoice[], bankTx: BankTx[], txId: string): string {
  const { t0, ids } = unlinkScope(invoices, bankTx, txId);
  if (!t0) return '';
  return invoices.some(i => ids.has(i.id) && (i.status === '면제' || i.status === '취소')) ? UNLINK_BLOCKED : '';
}

/** 입금 하나의 청구 연결을 푼다. 그 입금이 닿은 청구(과 남은 입금으로 이어진 청구)를 비운 뒤 남은 입금을 날짜 순서로
 *  applyPayment 규칙 그대로 다시 넣는다. 관계없는 청구는 그대로, 그 입금은 다시 「확인할 입금」으로.
 *  범위에 면제 · 취소 청구가 있으면(canUnlink) 아무것도 바꾸지 않고 blocked에 이유를 돌려준다 */
export function unlinkTx(invoices: Invoice[], bankTx: BankTx[], txId: string): { invoices: Invoice[]; bankTx: BankTx[]; blocked?: string } {
  const { t0, ids, touching } = unlinkScope(invoices, bankTx, txId);
  if (!t0) return { invoices, bankTx };
  const blocked = canUnlink(invoices, bankTx, txId);
  if (blocked) return { invoices, bankTx, blocked };
  let list = invoices.map(i => (ids.has(i.id) ? { ...i, paid: 0, status: '청구' as const, txIds: [] } : i));
  for (const t of [...touching].sort((a, b) => a.date.localeCompare(b.date))) {
    list = applyPayment(list, t, t.link!.ids.filter(id => ids.has(id)));
  }
  return {
    invoices: list,
    bankTx: bankTx.map(t => {
      if (t.id !== txId) return t;
      const { link: _l, confirmedBy: _c, ...rest } = t;
      return rest;
    }),
  };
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
    const m = suggestMatch(t, { students: s.students, invoices, rules: s.matchRules, bankTx: txs });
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

/** 달 범위 글자: 「2027년 1월부터」 · 「2027년 1월 ~ 6월」 · 「2027년 11월 ~ 2028년 2월」 (YYYY-MM 그대로 보이지 않게) */
export function periodLabel(from: string, to?: string): string {
  const y = (m: string) => `${m.slice(0, 4)}년`, mo = (m: string) => `${Number(m.slice(5, 7))}월`;
  if (!to) return `${y(from)} ${mo(from)}부터`;
  return from.slice(0, 4) === to.slice(0, 4) ? `${y(from)} ${mo(from)} ~ ${mo(to)}` : `${y(from)} ${mo(from)} ~ ${y(to)} ${mo(to)}`;
}

/** 새 학생의 기숙 기본값: 초등(어니스트반)은 통학, 중등 이상(드림 · 콜링)은 기숙(기숙 필수). 저장된 값은 바꾸지 않는다 */
export const defaultBoarding = (schoolLevel?: string) => schoolLevel !== '초등';

/** 입학일부터 n일 뒤 날짜 YYYY-MM-DD */
const plusDays = (d: string, n: number) => new Date((dayNo(d) + n) * 86400000).toISOString().slice(0, 10);
export const ENTRY_DUE_DAYS = 30; // 학칙 제28조 제7항: 입학금은 정식 입학일부터 30일 이내

/** 입학금 자동 청구 (B-05 범위 추가 22): 재학 · 입학일(admittedAt)이 있고 아직 1회 항목 청구가 없는 학생에게
 *  입학일의 시기(시즌 · 시즌 밖)에 맞는 1회 항목(pickEntryFee)을 감면까지 반영해(invoiceFor) 청구. 달 = 입학일 달, 기한 = 입학일 + 30일.
 *  입학금 항목을 켠 달(activeFrom, 없으면 현재 달)보다 앞서 입학한 학생은 청구하지 않는다(예전 재학생에게 소급 청구 안 함) */
export function entryInvoices(
  s: { students: Student[]; feeItems: FeeItem[]; discounts: Discount[]; invoices: Invoice[]; calendar: Pick<CalendarEvent, 'start' | 'title'>[] },
  today: string,
): Invoice[] {
  const once = new Set(s.feeItems.filter(f => f.cycle === '한 번').map(f => f.id));
  const out: Invoice[] = [];
  for (const st of s.students) {
    const at = st.admittedAt?.slice(0, 10);
    if (st.status !== '재학' || !at || at > today) continue;
    if (s.invoices.some(i => i.studentId === st.id && once.has(i.feeId))) continue;
    const fee = s.feeItems.find(f => f.id === pickEntryFee(s.feeItems, at, s.calendar).selected);
    if (!fee || at.slice(0, 7) < (fee.activeFrom || today.slice(0, 7))) continue;
    out.push({ ...invoiceFor(st, fee, at.slice(0, 7), s.discounts), due: plusDays(at, ENTRY_DUE_DAYS) });
  }
  return out;
}
