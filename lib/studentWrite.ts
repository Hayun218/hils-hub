// 학생이 하는 저장(학생 계정 /api/me POST의 JSON 요청)의 규칙 한 곳.
// 서버(app/api/me: mutateKey로 저장소 한 키를 고침)와 로컬 검수 미리보기(/preview/student, 가상 명단 저장소일 때만)가 **같은 함수**를 부른다 —
// 따로 흉내 내면 검수 뜻이 없다(manager 12:12). 학생 · 쿼터 · 주 · 반 · 시각은 여기서 정하고, 학생이 보낸 상태 · 평가 · 피드백은 버린다.
// 파일 올리기 · 지우기(Storage)는 서버에만 있다.
import type { CareerPlan, CertKind, CertRequest, HubState, InterviewRequest, QuarterKpi, StudyPlan } from './types';
import { kpiWindow, studentKpi, type StudentKpiOp } from './quarterKpi.ts';
import { cleanItems, mondayOf } from './studyPlan.ts';
import { trackOf } from './graduation.ts';
import { checkStudentRequest, kindsFor, studentGradeBlock } from './certificates.ts';
import { upsertRequest } from './interviewRequest.ts';
import { upsertSelfEval, type SelfEvalReq } from './quarterReflection.ts';
import { periodOf } from './reports.ts';
import { gradeLabel, setQuarterStarts } from './rules.ts';

export type StudentWriteBody =
  | { action: 'interviewRequest'; request: Partial<InterviewRequest> }
  | { action: 'study'; plan: StudyPlan }
  | { action: 'career'; plan: CareerPlan }
  | { action: 'certRequest'; kind: CertKind; purpose: string; submitTo?: string; year?: number }
  | { action: 'kpi'; req: StudentKpiOp }
  | { action: 'selfEval'; req: SelfEvalReq };

/** 규칙에 쓰는 저장소 키 (서버가 먼저 읽어 넘긴다) */
export const WRITE_CONTEXT_KEYS = ['calendar', 'students', 'quarterKpis', 'grades'] as const;
/** 요청마다 서버가 읽는 키: 옮기기 전 라우트와 같다 (manager 12:22, 옮기기만). 고치는 키는 mutateKey가 따로 읽는다 */
export const WRITE_CONTEXT_KEYS_FOR: Record<StudentWriteBody['action'], (typeof WRITE_CONTEXT_KEYS)[number][]> = {
  interviewRequest: ['calendar'], selfEval: ['calendar', 'students', 'quarterKpis'], kpi: ['calendar', 'students'], certRequest: ['students', 'grades'], study: [], career: [],
};
export interface StudentWriteCtx {
  sid: string; name: string; now: string; today: string;
  h: Pick<Partial<HubState>, (typeof WRITE_CONTEXT_KEYS)[number]>;
  newId: (prefix: string) => string;
}

/** 저장을 멈추는 거절 (apply 안에서 던진다: 서버는 mutateKey가 멈추고, 미리보기는 저장하지 않는다) */
export class StudentRefuse extends Error { status: number; constructor(msg: string, status = 400) { super(msg); this.status = status; } }

type Plan<K extends keyof HubState> = { key: K; apply: (cur: HubState[K] | undefined) => HubState[K] };
export type StudentWritePlan =
  | Plan<'interviewRequests'> | Plan<'quarterKpis'> | Plan<'certRequests'> | Plan<'studyPlans'> | Plan<'careerPlans'>
  | { error: string; status: number };

/** 요청 하나 → 고칠 키와 고치는 함수 (또는 바로 거절). 저장 자체는 부르는 쪽이 한다 */
export function studentWrite(b: StudentWriteBody, c: StudentWriteCtx): StudentWritePlan {
  const { sid, now, h } = c;
  if (h.calendar) setQuarterStarts(h.calendar); // 쿼터는 학사일정 개학 날짜로 (교사 화면과 같게). 학사일정을 읽는 요청만 (옮기기 전과 같게)
  const s = (h.students || []).find(x => x.id === sid);
  const period = periodOf(c.today);
  const refuse = (out: { error: string } | unknown) => { if (out && typeof out === 'object' && 'error' in out) throw new StudentRefuse((out as { error: string }).error); };

  if (b.action === 'interviewRequest') {
    const id = c.newId('ir');
    return { key: 'interviewRequests', apply: cur => { const out = upsertRequest(cur || [], b.request || {}, sid, period, now, id); refuse(out); return out as InterviewRequest[]; } };
  }
  if (b.action === 'selfEval') {
    // 쿼터 돌아보기 · 정기 면담 전 칸 (오더 Q): 학생 · 쿼터 · 열림 · KPI 항목 · 저학년은 여기서 정한다
    if (!s) return { error: '학생 정보를 찾을 수 없습니다', status: 404 };
    const w = kpiWindow(h.calendar || [], period, c.today);
    const k = (h.quarterKpis || []).find(x => x.studentId === sid && x.period === period);
    const req = (b.req?.part === 'ask' ? { part: 'ask', ask: b.req.ask, wantDiagnosis: b.req.wantDiagnosis } : { part: 'reflection', good: b.req?.good, hard: b.req?.hard, next: b.req?.next, kpiNotes: b.req?.kpiNotes, submit: !!b.req?.submit }) as SelfEvalReq;
    const ctx = { sid, period, now, newId: c.newId('ir'), finalOpen: w.finalOpen && !w.ended, kpiItemIds: (k?.items || []).map(x => x.id), young: ['초1', '초2'].includes(gradeLabel(s.birthYear)) };
    return { key: 'interviewRequests', apply: cur => { const out = upsertSelfEval(cur || [], req, ctx); refuse(out); return out as InterviewRequest[]; } };
  }
  if (b.action === 'kpi') {
    // 학생이 보낸 상태 · 평가 · 이력은 studentKpi가 버린다
    if (!s) return { error: '학생 정보를 찾을 수 없습니다', status: 404 };
    const w = kpiWindow(h.calendar || [], period, c.today);
    const ctx = { sid, period, calling: trackOf(s) === '고등', now, week: mondayOf(c.today), finalOpen: w.finalOpen, range: { start: w.start, end: w.end } };
    return { key: 'quarterKpis', apply: cur => { const out = studentKpi(cur || [], b.req, ctx); refuse(out); return out as QuarterKpi[]; } };
  }
  if (b.action === 'certRequest') {
    // 마구 신청 막기 (오더 C): 용도 · 제출처 필수, 같은 종류 대기 중 재신청 금지, 대기 3건까지 — 저장하는 순간 다시 본다
    const first = checkStudentRequest([], sid, b.kind, b.purpose, b.submitTo);
    if (first) return { error: first, status: 400 };
    const allowed = kindsFor({ students: h.students || [], teachers: [] } as unknown as HubState, { studentId: sid });
    if (!allowed.includes(b.kind)) return { error: '신청할 수 없는 증명서입니다', status: 400 };
    // 성적 0건인 학년도의 성적증명서는 받지 않는다 (학년도 = 신청한 해, 발급 쪽 certBody와 같은 기준)
    const mine = (h.grades || []).filter(g => g.scores?.[sid] && Object.values(g.scores[sid]).some(v => String(v).trim()));
    const noGrade = studentGradeBlock(b.kind, mine, b.year || Number(c.today.slice(0, 4)));
    if (noGrade) return { error: noGrade, status: 400 };
    const r: CertRequest = { id: c.newId('cr'), kind: b.kind, studentId: sid, purpose: b.purpose.trim(), submitTo: b.submitTo?.trim() || undefined, year: b.year, requestedBy: `${c.name} (학생)`, requestedAt: now, status: '신청' };
    return { key: 'certRequests', apply: cur => { const why = checkStudentRequest(cur || [], sid, b.kind, b.purpose, b.submitTo); if (why) throw new StudentRefuse(why); return [...(cur || []), r]; } };
  }
  if (b.action === 'study') {
    const week = String(b.plan?.week || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(week)) return { error: '주를 알 수 없습니다', status: 400 };
    const newId = c.newId('sp');
    return { key: 'studyPlans', apply: cur => {
      const list = cur || [];
      // 학생이 보낸 id는 믿지 않는다: 본인·그 주 계획을 찾아 고치고, 없으면 여기서 id를 만든다 (다른 학생 계획 덮어쓰기 방지)
      const old = list.find(x => x.studentId === sid && x.week === week);
      // 피드백은 교사만 쓴다: 학생이 보낸 값은 버리고 원래 값을 둔다
      const plan: StudyPlan = {
        items: cleanItems(b.plan.items), goals: String(b.plan.goals || '').slice(0, 2000), reading: String(b.plan.reading || ''), reflection: String(b.plan.reflection || ''),
        id: old?.id || newId, studentId: sid, week, feedback: old?.feedback, feedbackBy: old?.feedbackBy, updatedAt: now,
      };
      return old ? list.map(x => (x.id === old.id && x.studentId === sid ? plan : x)) : [...list, plan];
    } };
  }
  if (b.action === 'career') {
    return { key: 'careerPlans', apply: cur => {
      const all = cur || {};
      return { ...all, [sid]: { ...b.plan, studentId: sid, feedback: all[sid]?.feedback || [], updatedAt: now } };
    } };
  }
  return { error: '알 수 없는 요청', status: 400 };
}

/** 저장소 전체에 바로 적용 (미리보기 · 테스트용): 새 값 또는 거절 이유 */
export function applyStudentWrite(h: Partial<HubState>, b: StudentWriteBody, c: Omit<StudentWriteCtx, 'h'>): { key: keyof HubState; value: unknown } | { error: string; status: number } {
  const plan = studentWrite(b, { ...c, h });
  if ('error' in plan) return plan;
  try {
    return { key: plan.key, value: (plan.apply as (cur: unknown) => unknown)(h[plan.key]) };
  } catch (e) {
    if (e instanceof StudentRefuse) return { error: e.message, status: e.status };
    throw e;
  }
}
