// 날짜 고르기(components/ui.tsx DateNav) · 달력 계산. 화면 없이 시험할 수 있게 lib에 둔다 (lib/dateNav.test.ts)
import { today as todayStr } from './rules.ts';

export const DOW_KO = ['일', '월', '화', '수', '목', '금', '토'];
const pad2 = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
export const shiftDate = (d: string, n: number) => { const x = new Date(`${d}T00:00:00`); x.setDate(x.getDate() + n); return ymd(x); };
/** "4월 21일 (수)", 다른 해면 짧은 꼴 "26. 12. 8 (화)" (같은 고정 폭 안에 들어가게, 해는 달력 머리에) */
export function dateLabel(d: string, now = todayStr()) {
  const x = new Date(`${d}T00:00:00`);
  const dow = DOW_KO[x.getDay()];
  if (d.slice(0, 4) !== now.slice(0, 4)) return `${d.slice(2, 4)}. ${x.getMonth() + 1}. ${x.getDate()} (${dow})`;
  return `${x.getMonth() + 1}월 ${x.getDate()}일 (${dow})`;
}
/** 달력 한 장: 늘 6주 42칸 (달을 넘겨도 판 높이가 그대로). 앞뒤 달 날짜는 null(빈 칸) */
export function monthCells(month: string): (string | null)[] {
  const first = new Date(`${month}-01T00:00:00`);
  const start = first.getDay();
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  return Array.from({ length: 42 }, (_, i) => { const n = i - start + 1; return n >= 1 && n <= days ? `${month}-${pad2(n)}` : null; });
}
export const addMonth = (month: string, n: number) => { const x = new Date(`${month}-01T00:00:00`); x.setMonth(x.getMonth() + n); return ymd(x).slice(0, 7); };

/** 데스크톱 달력 판을 위로 열지 (B-14): 아래 공간(화면 높이 − 단추 아래)이 판에 필요한 높이보다 모자라고 위 공간이 더 넉넉할 때만 */
export const popOpensUp = (top: number, bottom: number, need: number, viewH: number) => {
  const below = viewH - bottom;
  return below < need && top > below;
};
/** 데스크톱 달력 판 자리 (창 기준, position: fixed). 잘라내는 조상(.table-wrap 등) 밖 document.body에 그린다(B-14 2바퀴).
    위/아래는 popOpensUp, 가로는 날짜 고르기 가운데 기준이되 창(0 ~ viewW) 밖으로 나가지 않게 맞춘다. 위로 열면 bottom, 아래로 열면 top을 준다 */
export function popPlace(anchor: { top: number; bottom: number; left: number; right: number }, popW: number, popH: number, viewW: number, viewH: number, gap: number) {
  const up = popOpensUp(anchor.top, anchor.bottom, popH + gap, viewH);
  const left = Math.max(0, Math.min((anchor.left + anchor.right) / 2 - popW / 2, viewW - popW));
  return up ? { up, left, bottom: viewH - anchor.top + gap } : { up, left, top: anchor.bottom + gap };
}
