// 홈 할 일 · 쿼터 KPI (묶음 K5, spec 5절 E): 시기가 아니라 상태로 센다.
// review = 이번 쿼터 검토 대기(늘), missing = 마감 창(끝 14일 전) 전까지 아직 내지 않은 학생(장 없음 · 쓰는 중 · 돌려받음, KPI는 쿼터 초 필수 — 오더 Q 하윤 11:15),
// late = 첫 주가 지났는데도 missing이 있음(빨강), evaluate = 마감 제출(지난 쿼터 장 포함),
// notClosed = 쿼터 마지막 주에만 아직 승인(진행 중)인 장. students는 부르는 쪽이 범위(담임이면 내 담임 학생)를 정해 넘긴다.
// confirm = "쿼터 KPI · 돌아보기 확인" 한 줄(manager 12:22, 홈 줄 수를 늘리지 않는다): 발표 평가 대기(마감 제출, 지난 쿼터 포함)인 학생 ∪
//   제출됐고 확정 전인 쿼터 돌아보기의 학생 — 돌아보기는 쿼터 끝 2주 전부터(이번 쿼터) · 다음 쿼터 첫 주까지(지난 쿼터)만 센다. 학생 수(겹치면 한 번).
import type { CalendarEvent, InterviewRequest, QuarterKpi, Student } from './types';
import { quarterOf, setQuarterStarts } from './rules.ts';
import { kpiId, kpiWindow } from './quarterKpi.ts';
import { reflectionSubmitted } from './quarterReflection.ts';

/** 교사가 쿼터 돌아보기를 "확인할 것"으로 세는 쿼터: 이번 쿼터는 끝 2주 전부터, 지난 쿼터는 이번 쿼터 첫 주까지 (홈 할 일 · KPI 목록 탭이 같이 쓴다) */
export function reflectionCheckPeriods(cal: CalendarEvent[], today: string): Set<string> {
  setQuarterStarts(cal);
  const period = `${today.slice(0, 4)}-Q${quarterOf(today)}`;
  const w = kpiWindow(cal, period, today);
  const prevDay = new Date(`${w.start}T00:00:00`); prevDay.setDate(prevDay.getDate() - 1);
  const pd = `${prevDay.getFullYear()}-${String(prevDay.getMonth() + 1).padStart(2, '0')}-${String(prevDay.getDate()).padStart(2, '0')}`;
  const prevPeriod = `${pd.slice(0, 4)}-Q${quarterOf(pd)}`;
  return new Set([...(w.finalOpen ? [period] : []), ...(w.firstWeek ? [prevPeriod] : [])]);
}

export function kpiTodos(list: QuarterKpi[], students: Student[], cal: CalendarEvent[], today: string, reqs: InterviewRequest[] = []): { review: number; missing: number; late: boolean; evaluate: number; notClosed: number; confirm: number } {
  setQuarterStarts(cal); // 쿼터 경계는 학사일정 기준 (store가 넣는 값과 같다)
  const period = `${today.slice(0, 4)}-Q${quarterOf(today)}`; // lib/reports.ts periodOf와 같은 식
  const w = kpiWindow(cal, period, today);
  const ids = new Set(students.filter(s => s.status === '재학').map(s => s.id));
  const mine = (list || []).filter(x => ids.has(x.studentId));
  const now = mine.filter(x => x.period === period);
  const missing = w.ended || w.finalOpen ? 0 : [...ids].filter(id => { const k = mine.find(x => x.id === kpiId(id, period)); return !k || k.status === '작성 중' || k.status === '돌려받음'; }).length;
  const rfPeriods = reflectionCheckPeriods(cal, today);
  const rfWait = (reqs || []).filter(r => ids.has(r.studentId) && r.kind === '자기 평가' && rfPeriods.has(r.period) && reflectionSubmitted(r) && !r.confirmedAt);
  const evaluating = mine.filter(x => x.status === '마감 제출');
  return {
    confirm: new Set([...evaluating.map(x => x.studentId), ...rfWait.map(r => r.studentId)]).size,
    review: w.ended ? 0 : now.filter(x => x.status === '검토 대기').length,
    missing,
    late: missing > 0 && !w.firstWeek,
    evaluate: evaluating.length,
    notClosed: w.lastWeek ? now.filter(x => x.status === '승인').length : 0,
  };
}
