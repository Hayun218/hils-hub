// 오더 Q 쿼터 돌아보기 (설계 docs/superpowers/specs/2026-12-07-quarter-reflection-design.md).
// 데이터는 지금 자기 평가(InterviewRequest kind '자기 평가')를 넓혀 쓴다(A안): 옛 자기 평가가 그대로 그 쿼터의 돌아보기.
// - 돌아보기 칸(good · hard · next · kpiNotes): 계획 탭, 쿼터 끝 14일 전부터, 교사 확정으로만 잠김
// - 정기 면담 전 칸(ask · wantDiagnosis): 신청 탭, 쿼터 내내, 그 쿼터 정기 면담을 마치면 잠김
// 지표는 순수 함수 하나(학생 · 교사 · Word가 같은 값). 부르는 쪽이 "이 학생 것 · 비공개 아님"으로 먼저 거르고, 여기서도 한 번 더 거른다.
import type { AttendanceEntry, CalendarEvent, HubState, InterviewRequest, QuarterKpi, StudentRecord, StudyPlan, Submission } from './types';
import { achievement, currentOf, kpiWindow, quarterRate } from './quarterKpi.ts';
import { isNoClassDay } from './weeks.ts';

const addDays = (d: string, n: number) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const mondayOf = (d: string) => { const x = new Date(`${d}T00:00:00Z`); return addDays(d, -((x.getUTCDay() + 6) % 7)); };
const cut = (v: unknown, n: number) => String(v ?? '').trim().slice(0, n);
const DIAG = ['영어', '수학', '문해력'] as const;

export interface MetricsInput {
  studyPlans: StudyPlan[];
  attendance: Record<string, Record<string, AttendanceEntry>>;
  records: StudentRecord[];
  submissions: Submission[];
}
export interface QuarterMetrics {
  weeks: string[]; // 지난 수업 주(월요일)
  kpis: { id: string; name: string; unit: string; start: number; target: number; now: number | null; rate: number; byWeek: (number | null)[] }[];
  planWeeks: number; reflectWeeks: number;
  tasks: { done: number; total: number }; tasksByWeek: { week: string; done: number; total: number }[];
  attendance: { absent: number; late: number; early: number };
  merit: number; demerit: number; reading: number;
}

/** 지난 수업 주: 쿼터 범위 ∩ 오늘까지에서 수업일(isNoClassDay가 아닌 평일)이 하루라도 있는 주의 월요일 */
export function classWeeks(range: { start: string; end: string }, today: string, cal: CalendarEvent[]): string[] {
  const end = today < range.end ? today : range.end;
  const out: string[] = [];
  for (let m = mondayOf(range.start); m <= end; m = addDays(m, 7)) {
    const days = [0, 1, 2, 3, 4].map(i => addDays(m, i)).filter(d => d >= range.start && d <= end);
    if (days.some(d => !isNoClassDay(cal, d))) out.push(m);
  }
  return out;
}

/** 돌아보기 · 교사 점검 창의 KPI 줄. "지금" 값과 달성은 계획 탭 KPI 띠와 **같은 함수**(currentOf · achievement)에서 나온다 —
 *  최종 값도 그 주 log 값이라 가장 최근 값이 곧 최종 값이다 (manager Q 12:08). 승인된 장만 보인다(shownKpi와 같은 규칙) */
export function kpiRows(kpi: QuarterKpi | null | undefined, sid: string, weeks: string[]): QuarterMetrics['kpis'] {
  if (!kpi || kpi.studentId !== sid || !['승인', '마감 제출', '확정'].includes(kpi.status)) return [];
  return kpi.items.map(x => ({
    id: x.id, name: x.name, unit: x.unit, start: x.start ?? 0, target: x.target ?? 0, now: currentOf(x), rate: achievement(x) ?? 0,
    byWeek: weeks.map(w => (x.log && w in x.log ? x.log[w] : null)),
  }));
}
/** 학생 화면: 서버가 불러올 때 만든 지표에 KPI 줄만 지금 KPI 장으로 다시 얹는다(값을 저장한 직후에도 계획 탭과 같은 숫자) */
export const withLiveKpi = (m: QuarterMetrics, kpi: QuarterKpi | null | undefined, sid: string): QuarterMetrics => ({ ...m, kpis: kpiRows(kpi, sid, m.weeks) });

export function quarterMetrics(input: MetricsInput, sid: string, range: { start: string; end: string }, today: string, cal: CalendarEvent[], kpi?: QuarterKpi): QuarterMetrics {
  const end = today < range.end ? today : range.end;
  const inQ = (d: string) => d >= range.start && d <= end;
  const weeks = classWeeks(range, today, cal);
  const plans = input.studyPlans.filter(p => p.studentId === sid && weeks.includes(p.week));
  const planOf = (w: string) => plans.find(p => p.week === w);
  const tasksByWeek = weeks.map(w => { const it = planOf(w)?.items || []; return { week: w, done: it.filter(x => x.done).length, total: it.length }; });
  const att = Object.entries(input.attendance).filter(([d]) => inQ(d) && !isNoClassDay(cal, d)).map(([, v]) => v[sid]?.status).filter(Boolean); // 수업 있는 날만 (설계 4장)
  const recs = input.records.filter(r => r.studentId === sid && !r.private && inQ(r.date));
  const pts = (t: 'merit' | 'demerit') => recs.filter(r => r.type === t).reduce((a, r) => a + Number(r.data.points || 0), 0);
  return {
    weeks,
    kpis: kpiRows(kpi, sid, weeks),
    planWeeks: plans.filter(p => (p.items || []).length > 0 || p.goals.trim()).length,
    reflectWeeks: plans.filter(p => p.reflection.trim()).length,
    tasks: tasksByWeek.reduce((a, w) => ({ done: a.done + w.done, total: a.total + w.total }), { done: 0, total: 0 }),
    tasksByWeek,
    attendance: { absent: att.filter(s => s === '결석').length, late: att.filter(s => s === '지각').length, early: att.filter(s => s === '조퇴').length },
    merit: pts('merit'), demerit: pts('demerit'),
    // graduation.readingCount와 같은 기준(독서록 제출 + 교사가 적은 독서 기록), 이번 쿼터 날짜만
    reading: input.submissions.filter(x => x.studentId === sid && x.kind === '독서록' && inQ(x.date)).length + recs.filter(r => r.type === 'reading').length,
  };
}

/** 돌아보기가 제출됐는가: 제출 표시, 또는 옛 자기 평가(쓰는 중 표시 없이 잘한 것 · 어려운 것이 있음) */
export const reflectionSubmitted = (r: Pick<InterviewRequest, 'submittedAt' | 'draft' | 'good' | 'hard'>) => !!r.submittedAt || (!r.draft && !!(r.good || r.hard));

/** 교사 점검 창의 돌아보기 닫는 길 (manager 13:02 fix/q-past-close).
 *  "돌아보기만 확인": 이번 쿼터는 KPI가 없거나 쓰는 중 · 돌려받음 · 검토 대기일 때(예외), 끝난 쿼터는 KPI 상태와 무관하게 — 학생은 더 마감 제출하지 않으니 교사가 닫을 길이 있어야 한다.
 *  안내: KPI가 진행 중(승인)일 때 무엇을 하면 되는지 한 줄 */
export interface ReflectionCloseIn { sent: boolean; confirmed: boolean; status?: QuarterKpi['status']; ended: boolean }
export function reflectionOnlyConfirm(o: ReflectionCloseIn): boolean {
  if (!o.sent || o.confirmed) return false;
  return o.ended || !o.status || o.status === '작성 중' || o.status === '돌려받음' || o.status === '검토 대기';
}
/** 끝난 쿼터에 승인 전 상태로 남은 KPI(없음 · 쓰는 중 · 돌려받음 · 검토 대기): 창 머리 한 줄. 그 밖은 null (manager 13:30)
 *  이 묶음은 KPI 칸 · 초안 · 승인 · 돌려보내기를 내지 않고, 주요 단추는 "돌아보기만 확인" */
export function endedKpiNote(status: QuarterKpi['status'] | undefined, ended: boolean): string | null {
  if (!ended) return null;
  if (!status) return '이 쿼터에는 성장 목표를 쓰지 않았습니다.';
  if (status === '작성 중') return '이 쿼터 성장 목표는 작성 중인 채 끝났습니다.';
  if (status === '돌려받음') return '이 쿼터 성장 목표는 반려한 채 끝났습니다.';
  if (status === '검토 대기') return '이 쿼터 성장 목표는 승인 대기 중에 끝났습니다.';
  return null;
}
export function reflectionCloseHint(o: ReflectionCloseIn): string | null {
  if (!o.sent || o.confirmed || o.status !== '승인') return null;
  return o.ended ? '쿼터가 끝났습니다. 대신 마감하고 발표 평가와 함께 확정하거나, 돌아보기만 확인합니다.' : '확정은 학생이 마감 제출한 뒤 발표 평가와 함께 합니다.';
}

export interface SelfEvalCtx { sid: string; period: string; now: string; newId: string; finalOpen: boolean; kpiItemIds: string[]; young: boolean }
export type SelfEvalReq =
  | { part: 'reflection'; good?: string; hard?: string; next?: string; kpiNotes?: Record<string, string>; submit?: boolean }
  | { part: 'ask'; ask?: string; wantDiagnosis?: string };

/** 학생 쓰기 (서버 /api/me와 미리보기가 같이 쓴다). 보낸 무리만 바꾸고 나머지 칸은 그대로. 피드백 · 확정 · 대신 적기 표시는 학생이 못 바꾼다 */
export function upsertSelfEval(list: InterviewRequest[], req: SelfEvalReq, c: SelfEvalCtx): InterviewRequest[] | { error: string } {
  const old = list.find(r => r.studentId === c.sid && r.kind === '자기 평가' && r.period === c.period);
  const base: InterviewRequest = old || { id: c.newId, studentId: c.sid, kind: '자기 평가', period: c.period, good: '', hard: '', ask: '', createdAt: c.now, status: '신청' };
  let next: InterviewRequest;
  if (req.part === 'ask') {
    if (old?.status === '면담 완료') return { error: '정기 면담이 끝나 수정할 수 없어요. 더 이야기하고 싶으면 면담을 요청해 주세요' };
    const ask = cut(req.ask, 1000);
    const wantDiagnosis = DIAG.find(d => d === req.wantDiagnosis);
    // 둘 다 비우기 = 신청 취소: 전에 낸 것이 있을 때만 (오더 X, 신청 내역의 "취소"). 처음부터 빈 신청은 거절
    if (!ask && !wantDiagnosis && !(old?.ask || old?.wantDiagnosis)) return { error: '정기 면담 때 나눌 이야기를 적거나 진단평가 재응시 과목을 골라 주세요' };
    next = { ...base, ask, wantDiagnosis };
  } else {
    if (!c.finalOpen) return { error: '쿼터 돌아보기는 쿼터 끝 2주 전부터 써요' };
    if (old?.confirmedAt) return { error: '선생님이 확정한 돌아보기는 고칠 수 없어요' };
    const good = cut(req.good, 1000), hard = cut(req.hard, 1000);
    if (req.submit && !good && !hard) return { error: '잘한 것이나 어려웠던 것을 적어 주세요' };
    const notes = c.young ? undefined : Object.fromEntries(Object.entries(req.kpiNotes || {}).filter(([k]) => c.kpiItemIds.includes(k)).map(([k, v]) => [k, cut(v, 500)]).filter(([, v]) => v));
    next = {
      ...base, good, hard,
      next: c.young ? undefined : cut(req.next, 1000) || undefined,
      kpiNotes: notes && Object.keys(notes).length ? notes : undefined,
      draft: !req.submit && !(old && reflectionSubmitted(old)) ? true : false,
      submittedAt: req.submit ? c.now : old?.submittedAt,
    };
  }
  return old ? list.map(r => (r.id === old.id ? next : r)) : [...list, next];
}

/** 교사: 피드백만 저장(확정 아님, 학생에게 보인다) */
export const saveFeedback = (r: InterviewRequest, text: string, by: string, now: string): InterviewRequest => ({ ...r, feedback: text.trim() || undefined, feedbackBy: by, feedbackAt: now });
/** 교사: 확정(돌아보기 칸 잠김). 적은 피드백이 있으면 함께 */
export const confirmReflection = (r: InterviewRequest, by: string, now: string, feedback?: string): InterviewRequest =>
  ({ ...(feedback !== undefined ? saveFeedback(r, feedback, by, now) : r), confirmedAt: now, confirmedBy: by });
export const unconfirmReflection = (r: InterviewRequest): InterviewRequest => { const { confirmedAt: _a, confirmedBy: _b, ...rest } = r; return rest; };

/** 교사가 대신 적기 (초1 · 2): 잘한 것 · 어려웠던 것, 바로 제출된 것으로 */
export function writeFor(list: InterviewRequest[], v: { good: string; hard: string }, c: { sid: string; period: string; by: string; now: string; newId: string }): InterviewRequest[] {
  const old = list.find(r => r.studentId === c.sid && r.kind === '자기 평가' && r.period === c.period);
  const base: InterviewRequest = old || { id: c.newId, studentId: c.sid, kind: '자기 평가', period: c.period, good: '', hard: '', ask: '', createdAt: c.now, status: '신청' };
  const next = { ...base, good: cut(v.good, 1000), hard: cut(v.hard, 1000), draft: false, submittedAt: c.now, writtenBy: c.by };
  return old ? list.map(r => (r.id === old.id ? next : r)) : [...list, next];
}

/** 지난 쿼터들: 이번 쿼터 전의 KPI 달성 · 발표 평가 · 돌아보기(제출된 것) · 피드백, 최근 것부터 */
export function pastQuarters(kpis: QuarterKpi[], reqs: InterviewRequest[], sid: string, period: string) {
  const ks = kpis.filter(k => k.studentId === sid && k.period < period);
  const rs = reqs.filter(r => r.studentId === sid && r.kind === '자기 평가' && r.period < period && reflectionSubmitted(r));
  const periods = [...new Set([...ks.map(k => k.period), ...rs.map(r => r.period)])].sort().reverse();
  return periods.map(p => {
    const k = ks.find(x => x.period === p);
    return { period: p, rate: k ? quarterRate(k) : null, grade: k?.presentation?.grade, reflection: rs.find(x => x.period === p) };
  });
}

/** 돌아보기에 보이는 KPI: 승인된 장만 (초안 · 돌려받음은 아직 이번 쿼터 목표가 아니다) */
export const shownKpi = (kpis: QuarterKpi[], sid: string, period: string) =>
  kpis.find(k => k.studentId === sid && k.period === period && ['승인', '마감 제출', '확정'].includes(k.status));

/** 화면에서 부르는 길: 이 학생 것 · 비공개 아님으로 **먼저** 거른 입력으로 지표를 만든다 (학생 /api/me · 미리보기 · 교사 점검 창 · Word) */
export function metricsFor(h: Partial<HubState>, sid: string, period: string, today: string): QuarterMetrics {
  const w = kpiWindow(h.calendar || [], period, today);
  const input: MetricsInput = {
    studyPlans: (h.studyPlans || []).filter(p => p.studentId === sid),
    attendance: Object.fromEntries(Object.entries(h.attendance || {}).map(([d, v]) => [d, v[sid] ? { [sid]: v[sid] } : {}])),
    records: (h.records || []).filter(r => r.studentId === sid && !r.private),
    submissions: (h.submissions || []).filter(x => x.studentId === sid),
  };
  return quarterMetrics(input, sid, { start: w.start, end: w.end }, today, h.calendar || [], shownKpi(h.quarterKpis || [], sid, period));
}
