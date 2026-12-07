// 홈 할 일 · 쿼터 KPI (묶음 K5, spec 5절 E): 시기가 아니라 상태로 센다.
// review = 이번 쿼터 검토 대기(늘), missing = 마감 창(끝 14일 전) 전까지 아직 내지 않은 학생(장 없음 · 쓰는 중 · 돌려받음, KPI는 쿼터 초 필수 — 오더 Q 하윤 11:15),
// late = 첫 주가 지났는데도 missing이 있음(빨강), evaluate = 마감 제출(지난 쿼터 장 포함),
// notClosed = 쿼터 마지막 주에만 아직 승인(진행 중)인 장. students는 부르는 쪽이 범위(담임이면 내 담임 학생)를 정해 넘긴다.
// confirm = 홈 "쿼터 KPI · 돌아보기 확인" 한 줄 = kpiNow(…).length — /students/kpi "지금 할 일" 탭(이번 쿼터) + "지난 쿼터 … 대기" 한 줄과 같은 목록 (manager 12:40).
import type { CalendarEvent, InterviewRequest, QuarterKpi, Student } from './types';
import { quarterOf, setQuarterStarts } from './rules.ts';
import { kpiId, kpiWindow } from './quarterKpi.ts';
import { reflectionSubmitted } from './quarterReflection.ts';

/** 교사가 쿼터 돌아보기를 "확인할 것"으로 세는 쿼터: 이번 쿼터는 끝 2주 전부터, 지난 쿼터는 이번 쿼터 첫 주까지 (홈 할 일 · KPI 목록 탭이 같이 쓴다) */
export function reflectionCheckPeriods(cal: CalendarEvent[], today: string): Set<string> {
  setQuarterStarts(cal);
  const period = `${today.slice(0, 4)}-Q${quarterOf(today)}`;
  const w = kpiWindow(cal, period, today);
  // 지난 쿼터는 쿼터 이름에서 바로 (날짜로 구하면 1월 개학 전날이 그해 1쿼터로 읽혀 지난해 4쿼터를 놓쳤다 — check Q 반드시 2)
  const [y, q] = [Number(period.slice(0, 4)), Number(period.slice(6))];
  const prevPeriod = q === 1 ? `${y - 1}-Q4` : `${y}-Q${q - 1}`;
  return new Set([...(w.finalOpen ? [period] : []), ...(w.firstWeek ? [prevPeriod] : [])]);
}

/** "지금 할 일" 한 줄 = (학생, 쿼터) 하나 */
export interface KpiNowRow { sid: string; period: string; review: boolean; evaluate: boolean; reflection: boolean }
/** 돌아보기 확인이 필요한가: 제출됨 + 확정 전 + 기간 안. KPI 상태와 무관 (manager 12:40).
 *  이번 쿼터(끝 2주)는 피드백을 남기면 빠진다 — 같은 학생이 2주 내내 떠 있지 않게.
 *  지난 쿼터(다음 쿼터 첫 주)는 피드백과 무관하게 확정 안 된 것 전부 — 쿼터마다 한 번은 반드시 닫게 (manager 13:00).
 *  첫 주가 지나면 홈 · 이번 쿼터 목록에서는 빠지고, KPI 화면에서 그 쿼터를 고르면 지금 할 일에 남아 보인다(kpiNow의 leftover) */
export const reflectionNeedsCheck = (r: InterviewRequest, periods: Set<string>, current: string) =>
  r.kind === '자기 평가' && periods.has(r.period) && reflectionSubmitted(r) && !r.confirmedAt && (r.period !== current || !r.feedback);

/** 교사 "지금 할 일" 목록 한 곳 (홈 배지 · KPI 화면 탭 · 지난 쿼터 줄이 모두 이것을 센다):
 *  이번 쿼터 = 검토 대기(쿼터가 끝나기 전) ∪ 마감 제출 ∪ 돌아보기 확인 / 지난 쿼터 = 마감 제출 ∪ 돌아보기 확인(다음 쿼터 첫 주까지) */
export function kpiNow(list: QuarterKpi[], students: Student[], cal: CalendarEvent[], today: string, reqs: InterviewRequest[] = [], leftover?: string): KpiNowRow[] {
  setQuarterStarts(cal);
  const period = `${today.slice(0, 4)}-Q${quarterOf(today)}`;
  const w = kpiWindow(cal, period, today);
  const ids = new Set(students.filter(s => s.status === '재학').map(s => s.id));
  const rfPeriods = reflectionCheckPeriods(cal, today);
  // KPI 화면에서 지난 쿼터를 고르면(leftover): 첫 주가 지나도 그 쿼터의 확정 안 된 돌아보기를 지금 할 일에 (홈 수에는 넣지 않는다)
  if (leftover && leftover < period) rfPeriods.add(leftover);
  const rows = new Map<string, KpiNowRow>();
  const row = (sid: string, p: string) => { const key = `${sid}|${p}`; if (!rows.has(key)) rows.set(key, { sid, period: p, review: false, evaluate: false, reflection: false }); return rows.get(key)!; };
  for (const k of list || []) {
    if (!ids.has(k.studentId) || k.period > period) continue;
    if (k.status === '마감 제출') row(k.studentId, k.period).evaluate = true;
    if (k.status === '검토 대기' && k.period === period && !w.ended) row(k.studentId, k.period).review = true;
  }
  for (const r of reqs || []) if (ids.has(r.studentId) && reflectionNeedsCheck(r, rfPeriods, period)) row(r.studentId, r.period).reflection = true;
  return [...rows.values()];
}

export function kpiTodos(list: QuarterKpi[], students: Student[], cal: CalendarEvent[], today: string, reqs: InterviewRequest[] = []): { review: number; missing: number; late: boolean; evaluate: number; notClosed: number; confirm: number } {
  setQuarterStarts(cal); // 쿼터 경계는 학사일정 기준 (store가 넣는 값과 같다)
  const period = `${today.slice(0, 4)}-Q${quarterOf(today)}`; // lib/reports.ts periodOf와 같은 식
  const w = kpiWindow(cal, period, today);
  const ids = new Set(students.filter(s => s.status === '재학').map(s => s.id));
  const mine = (list || []).filter(x => ids.has(x.studentId));
  const now = mine.filter(x => x.period === period);
  const missing = w.ended || w.finalOpen ? 0 : [...ids].filter(id => { const k = mine.find(x => x.id === kpiId(id, period)); return !k || k.status === '작성 중' || k.status === '돌려받음'; }).length;
  const evaluating = mine.filter(x => x.status === '마감 제출');
  return {
    confirm: kpiNow(list, students, cal, today, reqs).length,
    review: w.ended ? 0 : now.filter(x => x.status === '검토 대기').length,
    missing,
    late: missing > 0 && !w.firstWeek,
    evaluate: evaluating.length,
    notClosed: w.lastWeek ? now.filter(x => x.status === '승인').length : 0,
  };
}
