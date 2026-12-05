// 정기 업무 · 문서 만료 (기획 7장 7번): 주기마다 돌아오는 일과 만료가 다가오는 보험 · 계약 · 점검을 홈에 띄운다.
// 순수 함수: 다음 기한 계산은 "마지막으로 한 날" 다음의 첫 기한. 한 번도 안 했으면 오늘 이후(오늘 포함) 첫 기한.
import type { CalendarEvent, RecurringTask, SchoolDocument } from './types';
import { nextQuarter, quarterDeadline, quarterIn } from './rules.ts';

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const at = (s: string) => new Date(`${s}T00:00:00`);
const lastDayOf = (y: number, m: number) => new Date(y, m + 1, 0).getDate(); // m: 0–11
/** y년 m월(0–11)의 day일 (달에 없는 날이면 그 달 마지막 날: 31일 → 2월 28일) */
const dayIn = (y: number, m: number, day: number) => new Date(y, m, Math.min(Math.max(1, day), lastDayOf(y, m)));
export const daysBetween = (a: string, b: string) => Math.round((at(b).getTime() - at(a).getTime()) / 864e5);

/** 그 주기의 기한이 되는 달 (0–11). 학기 = 6 · 12월 (학기 말 점검, 제16조 제5항). 쿼터는 학사일정에서 (quarterDeadline) */
const MONTHS: Record<string, number[]> = { 매월: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], 학기: [5, 11] };

/** from(포함) 이후 첫 기한 */
function firstOnOrAfter(t: RecurringTask, from: string): string {
  const f = at(from);
  if (t.cadence === '매주') {
    const want = ((t.dueDay ?? 1) % 7 + 7) % 7; // 1 월 … 7 일 → JS 0 일 … 6 토
    const d = new Date(f); d.setDate(d.getDate() + ((want - d.getDay() + 7) % 7));
    return iso(d);
  }
  if (t.cadence === '매년') {
    const [mm, dd] = (t.dueMonthDay || '03-01').split('-').map(Number);
    let d = dayIn(f.getFullYear(), mm - 1, dd);
    if (d < f) d = dayIn(f.getFullYear() + 1, mm - 1, dd);
    return iso(d);
  }
  const months = MONTHS[t.cadence];
  for (let k = 0; k < 30; k++) {
    const y = f.getFullYear() + Math.floor((f.getMonth() + k) / 12), m = (f.getMonth() + k) % 12;
    if (!months.includes(m)) continue;
    const d = dayIn(y, m, t.dueDay ?? lastDayOf(y, m));
    if (d >= f) return iso(d);
  }
  return from;
}

/** 다음 기한. 한 번도 안 했으면 오늘(포함) 이후 첫 기한.
 *  쿼터 · 학기는 한 날이 든 기간을 끝낸 것으로 보고 다음 기간의 기한 (기한 전에 끝내도 같은 기한이 다시 뜨지 않게).
 *  쿼터 기한 = 학사일정의 쿼터 기간 끝 (cal, 하윤 결정 2026-12-05). 쿼터에는 날짜(dueDay)를 쓰지 않는다 */
export function nextDue(t: RecurringTask, today: string, cal: CalendarEvent[] = []): string {
  if (t.cadence === '쿼터') {
    if (t.lastDone) { const n = quarterIn(cal, t.lastDone); const x = nextQuarter(n.year, n.q); return quarterDeadline(x.year, x.q, cal); }
    const y = Number(today.slice(0, 4));
    for (const yy of [y, y + 1]) for (const q of [1, 2, 3, 4]) { const d = quarterDeadline(yy, q, cal); if (d >= today) return d; }
    return today;
  }
  if (!t.lastDone) return firstOnOrAfter(t, today);
  if (t.cadence === '학기') { const y = Number(t.lastDone.slice(0, 4)); return firstOnOrAfter(t, Number(t.lastDone.slice(5, 7)) <= 6 ? `${y}-07-01` : `${y + 1}-01-01`); }
  const d = at(t.lastDone); d.setDate(d.getDate() + 1);
  return firstOnOrAfter(t, iso(d));
}

/** 미리 보는 날 수: 매주 2일 · 매월 5일 · 그 밖 14일 전부터 "곧" */
const LEAD: Record<string, number> = { 매주: 2, 매월: 5, 쿼터: 14, 학기: 14, 매년: 30 };

export type DueState = '지남' | '곧' | '여유';
export function dueState(t: RecurringTask, today: string, cal: CalendarEvent[] = []): DueState {
  const left = daysBetween(today, nextDue(t, today, cal));
  return left < 0 ? '지남' : left <= LEAD[t.cadence] ? '곧' : '여유';
}

/** 홈에 띄울 정기 업무 (지난 것 + 곧, 기한 순) */
export function dueSoon(tasks: RecurringTask[], today: string, cal: CalendarEvent[] = []) {
  return tasks.map(t => ({ t, due: nextDue(t, today, cal), state: dueState(t, today, cal) }))
    .filter(x => x.state !== '여유').sort((a, b) => a.due.localeCompare(b.due));
}

export type ExpiryState = '만료' | '곧 만료' | '유효';
export function expiryState(d: SchoolDocument, today: string): ExpiryState {
  const left = daysBetween(today, d.expiresAt);
  return left < 0 ? '만료' : left <= (d.remindDays ?? 30) ? '곧 만료' : '유효';
}
/** 홈에 띄울 문서 (만료 + 곧 만료, 만료일 순) */
export function expiring(docs: SchoolDocument[], today: string) {
  return docs.map(d => ({ d, state: expiryState(d, today), left: daysBetween(today, d.expiresAt) }))
    .filter(x => x.state !== '유효').sort((a, b) => a.d.expiresAt.localeCompare(b.d.expiresAt));
}
