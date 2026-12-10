// 교육비 납입 증명서 (기획 4장, 연말정산용): 기간(시작 달 ~ 끝 달, 기본 한 해 1–12월) 동안 은행에서 실제로 들어온 교육비를 학생별로 모은다.
// 기준은 "입금된 날" (청구 달이 아니라). 청구에 연결된 입금(link.kind = invoice)만 센다 — 후원금 · 확인 안 된 입금은 넣지 않는다.
// 발급 기록(TuitionCertIssue)은 재무 모음 tuitionCerts (회계 권한만, B-64).
import type { BankTx, Invoice, TuitionCertIssue } from './types';

export interface TuitionLine { date: string; items: string; amount: number }
/** 기간: 'YYYY-MM' ~ 'YYYY-MM' (둘 다 포함) */
export interface TuitionRange { from: string; to: string }
export interface TuitionSummary {
  /** 시작 달의 해 (예전 호출 호환) */
  year: number;
  from: string;
  to: string;
  lines: TuitionLine[];
  /** 기간 안 달마다 합계 (months와 같은 순서). 해 하나면 1–12월 12칸 */
  byMonth: number[];
  months: string[];
  total: number;
}

const ym = (y: number, m: number) => { const d = new Date(y, m - 1, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };

/** 숫자면 그해 1–12월 */
export const toRange = (range: number | TuitionRange): TuitionRange => (typeof range === 'number' ? { from: `${range}-01`, to: `${range}-12` } : range);

/** 기간 안 달 목록 (from > to면 빈 목록) */
export function rangeMonths(r: TuitionRange): string[] {
  const out: string[] = [];
  for (let i = 0, cur = r.from; cur <= r.to && i < 240; i++) { out.push(cur); cur = ym(Number(cur.slice(0, 4)), Number(cur.slice(5, 7)) + 1); }
  return out;
}

export function tuitionSummary(invoices: Invoice[], txs: BankTx[], studentId: string, range: number | TuitionRange): TuitionSummary {
  const r = toRange(range);
  const mine = new Map(invoices.filter(i => i.studentId === studentId).map(i => [i.id, i]));
  const lines: TuitionLine[] = [];
  for (const t of txs) {
    const m = t.date.slice(0, 7);
    if (!(t.inAmount > 0) || t.link?.kind !== 'invoice' || m < r.from || m > r.to) continue;
    const inv = t.link.ids.map(id => mine.get(id)).filter((x): x is Invoice => !!x);
    if (!inv.length) continue;
    lines.push({ date: t.date, items: [...new Set(inv.map(i => i.feeName))].join(' · '), amount: t.inAmount });
  }
  lines.sort((a, b) => a.date.localeCompare(b.date));
  const months = rangeMonths(r);
  const byMonth = months.map(mm => lines.filter(l => l.date.startsWith(mm)).reduce((a, l) => a + l.amount, 0));
  return { year: Number(r.from.slice(0, 4)), from: r.from, to: r.to, lines, byMonth, months, total: lines.reduce((a, l) => a + l.amount, 0) };
}

/** 기본 기간: 연말정산은 지난해 것을 1월에 낸다 → 1–2월이면 지난해 1–12월, 그 밖은 올해 1월 ~ 현재 달 */
export function defaultTuitionRange(today: string): TuitionRange {
  const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7));
  return m <= 2 ? { from: `${y - 1}-01`, to: `${y - 1}-12` } : { from: `${y}-01`, to: today.slice(0, 7) };
}

/** 발급 기록 한 줄 */
export function tuitionIssue(o: { studentId: string; range: TuitionRange; summary: TuitionSummary; by: string; at: string; payer?: string }): TuitionCertIssue {
  return {
    id: `tc-${o.studentId}-${o.at.replace(/\D/g, '').slice(0, 14)}-${Math.random().toString(36).slice(2, 6)}`,
    studentId: o.studentId, from: o.range.from, to: o.range.to,
    total: o.summary.total, count: o.summary.lines.length,
    ...(o.payer ? { payer: o.payer } : {}),
    issuedAt: o.at, issuedBy: o.by,
  };
}

/** 다시 인쇄할 때 납입자: 기록에 저장된 값 그대로 (빈 칸으로 발급했으면 빈 칸, 보호자 이름으로 채우지 않는다) */
export const reprintPayer = (rec: Pick<TuitionCertIssue, 'payer'>): string => rec.payer ?? '';

/** 기간 글: 2027. 1. 1. – 2027. 12. 31. (끝 달 말일) */
export function rangeText(r: TuitionRange): string {
  const fy = Number(r.from.slice(0, 4)), fm = Number(r.from.slice(5, 7)), ty = Number(r.to.slice(0, 4)), tm = Number(r.to.slice(5, 7));
  const last = new Date(ty, tm, 0).getDate();
  return `${fy}. ${fm}. 1. – ${ty}. ${tm}. ${last}.`;
}
