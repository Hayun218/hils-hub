'use client';
// 재무 학생 표 (공통, B-05 범위 추가 17): 월별 내역 · 수납 내역이 같은 표기법을 쓴다. 기준 = 학적 > 학생 명단.
// 첫 칸 = 이름(명단과 같은 굵기) + 같은 칸 흐린 작은 글자(반 · 통학), 숫자 칸은 오른쪽 · 고정폭 숫자, 값 없음은 「–」(0원과 섞지 않음),
// 상태는 배지, 끝에 ›, 줄 전체 row-link → 학생 수납 상세. 합계 줄은 누를 수 없음(.t-sum). 순서는 반 → 이름(byClassName).
import { byClassName } from '@/lib/finance';
import { won } from '@/lib/rules';
import { Badge } from '@/components/ui';
import type { Student } from '@/lib/types';

export type MoneyCol = { label: string; minus?: boolean }; // minus = 감면처럼 빼는 금액(「−」 붙임)
export type MoneyRow = { s: Student; values: (number | undefined)[]; badge?: { label: string; tone: 'green' | 'orange' | 'red' | 'line' }; noClass?: boolean };

/** 금액 한 칸: undefined = 값 없음 「–」, 0 = 실제 0원, 감면 칸은 0도 「–」 */
export const money = (n: number | undefined, minus = false) => (n === undefined || (minus && !n) ? '–' : `${minus ? '−' : ''}${won(n)}`);

/** rowProps = 줄 전체 누르기(공통 rowLink)를 부르는 쪽에서 넘긴다: 어디로 가는지는 화면이 정한다 */
export default function FinanceStudentTable({ cols, rows, sum, badgeHead, rowProps, empty }: {
  cols: MoneyCol[]; rows: MoneyRow[]; sum?: (number | undefined)[]; badgeHead?: string; rowProps: (id: string) => object; empty: string;
}) {
  const list = [...rows].sort((a, b) => byClassName(a.s, b.s));
  const span = 1 + cols.length + (badgeHead ? 1 : 0) + 1;
  return (
    <div className="table-wrap"><table className="t rows-m fin-st">
      <thead><tr><th>이름</th>{cols.map(c => <th key={c.label} className="num">{c.label}</th>)}{badgeHead && <th>{badgeHead}</th>}<th /></tr></thead>
      <tbody>
        {list.map(r => (
          <tr key={r.s.id} {...rowProps(r.s.id)}>
            <td className="nowrap" data-label="이름">
              <b className="fin-st-name">{r.s.name}</b>
              <span className="tiny muted"> · {r.noClass || !r.s.classGroup ? '반 없음' : r.s.classGroup}{!r.s.boarding && ' · 통학'}</span>
            </td>
            {cols.map((c, k) => <td key={c.label} className="num" data-label={c.label}>{money(r.values[k], c.minus)}</td>)}
            {badgeHead && <td data-label={badgeHead}>{r.badge && <Badge tone={r.badge.tone}>{r.badge.label}</Badge>}</td>}
            <td className="chev" aria-hidden>›</td>
          </tr>
        ))}
        {list.length === 0 && <tr><td colSpan={span} className="empty-cell">{empty}</td></tr>}
      </tbody>
      {sum && list.length > 0 && (
        <tfoot><tr className="t-sum">
          <td data-label="이름">합계</td>
          {cols.map((c, k) => <td key={c.label} className="num" data-label={c.label}>{money(sum[k], c.minus)}</td>)}
          {badgeHead && <td />}<td />
        </tr></tfoot>
      )}
    </table></div>
  );
}
