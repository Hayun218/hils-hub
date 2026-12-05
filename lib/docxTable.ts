// Word 표 열 너비 (오더 Z): 너비 없이 100%만 주면 보는 프로그램(미리보기 · 일부 Word)에서 칸이 한 글자 폭으로 접힌다.
// 칸 글 길이로 열 너비(DXA)를 나누고, 표 · 칸 모두에 너비를 적고, 고정 배치(FIXED)로 쓴다.
import { Table, TableCell, TableLayoutType, TableRow, WidthType } from 'docx';

/** 칸 하나: 글과 합칠 열 수 */
export interface Span { text: string; span: number }

/** 본문 폭(DXA): A4 너비 11906 − 왼쪽 · 오른쪽 여백 */
export const bodyWidth = (margin: number) => 11906 - margin * 2;

/** 글 폭: 한글 · 한자 등은 2, 나머지는 1 (가장 긴 줄) */
const units = (s: string) => Math.max(0, ...(s || '').split('\n').map(l => [...l].reduce((a, c) => a + (c.charCodeAt(0) >= 0x2e80 ? 2 : 1), 0)));

/** 열마다 머리행(첫 줄) 아래 빈 칸 수 (손으로 적을 자리) */
function emptyCounts(rows: Span[][], n: number): number[] {
  const out = Array<number>(n).fill(0);
  for (const r of rows.slice(1)) {
    let i = 0;
    for (const c of r) { if (!c.text.trim()) for (let k = i; k < i + c.span && k < n; k++) out[k]++; i += c.span; }
  }
  return out;
}

/** 열 너비 나누기: 짧은 열은 글 폭만큼 먼저 받고, 남는 폭은 긴 열들이 글 폭 비율로 나눈다. 다 짧으면 남는 폭은 빈 칸이 많은 열에(빈 칸 수 비율), 빈 칸이 없으면 글 폭 비율로 나눠 본문 폭을 채운다 */
export function colWidths(rows: Span[][], total: number): number[] {
  const n = Math.max(1, ...rows.map(r => r.reduce((a, c) => a + c.span, 0)));
  const need = Array<number>(n).fill(0);
  for (const r of rows) {
    let i = 0;
    for (const c of r) { if (c.span === 1 && i < n) need[i] = Math.max(need[i], units(c.text)); i += c.span; }
  }
  const nat = need.map(u => Math.max(u, 2) * 100 + 240); // 글 1칸 ≈ 100 DXA(9.5pt 반각) + 칸 안쪽 여백
  const w = Array<number>(n).fill(0);
  let left = total;
  let open = nat.map((_, i) => i);
  for (;;) {
    const fair = left / open.length;
    const small = open.filter(i => nat[i] <= fair);
    if (!small.length) break;
    for (const i of small) { w[i] = nat[i]; left -= nat[i]; }
    open = open.filter(i => !small.includes(i));
    if (!open.length) break;
  }
  if (open.length) {
    const sum = open.reduce((a, i) => a + nat[i], 0);
    for (const i of open) w[i] = (left * nat[i]) / sum;
  } else {
    // 다 짧으면 남는 폭은 빈 칸(손으로 적을 자리)이 많은 열에 그 수만큼 준다. 빈 칸이 없으면 글 폭 비율로(긴 글 열이 더)
    const e = emptyCounts(rows, n);
    const weight = e.some(x => x > 0) ? e : nat;
    const sum = weight.reduce((a, b) => a + b, 0);
    for (let i = 0; i < n; i++) w[i] += (left * weight[i]) / sum;
  }
  const out = w.map(Math.floor);
  out[n - 1] += total - out.reduce((a, b) => a + b, 0);
  return out;
}

/** 너비를 정한 표. cell은 칸 하나를 만든다(받은 width를 TableCell에 넣는다). header = 머리행 수(여러 쪽이면 반복) */
export function fitTable(rows: Span[][], total: number, cell: (c: Span, row: number, col: number, width: { size: number; type: typeof WidthType.DXA }) => TableCell, header = 0, widths?: number[]) {
  const w = widths || colWidths(rows, total);
  return new Table({
    width: { size: total, type: WidthType.DXA },
    layout: TableLayoutType.FIXED,
    columnWidths: w,
    rows: rows.map((r, ri) => {
      let col = 0;
      return new TableRow({
        tableHeader: ri < header || undefined,
        children: r.map(c => {
          const size = w.slice(col, col + c.span).reduce((a, b) => a + b, 0);
          const made = cell(c, ri, col, { size, type: WidthType.DXA });
          col += c.span;
          return made;
        }),
      });
    }),
  });
}

/** 글만 있는 줄들을 Span으로 */
export const spans = (rows: string[][]): Span[][] => rows.map(r => r.map(text => ({ text, span: 1 })));
