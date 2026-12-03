// 교육비 납입 증명서 (기획 4장, 연말정산용): 한 해(1–12월) 동안 은행에서 실제로 들어온 교육비를 학생별로 모은다.
// 기준은 "입금된 날" (청구 달이 아니라). 청구에 연결된 입금(link.kind = invoice)만 센다 — 후원금 · 확인 안 된 입금은 넣지 않는다.
import type { BankTx, Invoice } from './types';

export interface TuitionLine { date: string; items: string; amount: number }
export interface TuitionSummary { year: number; lines: TuitionLine[]; byMonth: number[]; total: number }

export function tuitionSummary(invoices: Invoice[], txs: BankTx[], studentId: string, year: number): TuitionSummary {
  const mine = new Map(invoices.filter(i => i.studentId === studentId).map(i => [i.id, i]));
  const lines: TuitionLine[] = [];
  for (const t of txs) {
    if (!(t.inAmount > 0) || t.link?.kind !== 'invoice' || !t.date.startsWith(`${year}-`)) continue;
    const inv = t.link.ids.map(id => mine.get(id)).filter((x): x is Invoice => !!x);
    if (!inv.length) continue;
    lines.push({ date: t.date, items: [...new Set(inv.map(i => i.feeName))].join(' · '), amount: t.inAmount });
  }
  lines.sort((a, b) => a.date.localeCompare(b.date));
  const byMonth = Array.from({ length: 12 }, (_, m) => lines.filter(l => Number(l.date.slice(5, 7)) === m + 1).reduce((a, l) => a + l.amount, 0));
  return { year, lines, byMonth, total: lines.reduce((a, l) => a + l.amount, 0) };
}
