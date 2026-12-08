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

