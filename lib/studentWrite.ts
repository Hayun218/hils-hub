// 학생이 하는 저장(학생 계정 /api/me POST의 JSON 요청)의 규칙 한 곳.
// 서버(app/api/me: mutateKey로 저장소 한 키를 고침)와 로컬 검수 미리보기(/preview/student, 가상 명단 저장소일 때만)가 **같은 함수**를 부른다 —
// 따로 흉내 내면 검수 뜻이 없다(manager 12:12). 학생 · 쿼터 · 주 · 반 · 시각은 여기서 정하고, 학생이 보낸 상태 · 평가 · 피드백은 버린다.
// 파일 올리기 · 지우기(Storage)는 서버에만 있다.
import type { CareerPlan, CertKind, CertRequest, HubState, InterviewRequest, QuarterKpi, StudyPlan, Submission } from './types';
import { cleanChapters, cleanReadingContent, completionProblem } from './readingLog.ts';
import { kpiWindow, studentKpi, type StudentKpiOp } from './quarterKpi.ts';
import { cleanItems, mergeStudentPlan, mondayOf, planWindow } from './studyPlan.ts';
import { isNoClassDay } from './weeks.ts';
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
  | { action: 'selfEval'; req: SelfEvalReq }
  | { action: 'readingLog'; log: ReadingLogReq };
/** 학생 웹 독서록 저장 (B-61): id가 본인 독서록이면 고치기, 아무 기록에도 없는 새 id(화면이 만든 sub…)면 그 id로 새로 — 자동 임시 저장이 같은 독서록을 이어 고치게.
 *  done: 없으면 완료 표시를 건드리지 않음(자동 임시 저장), true = 읽기 완료(챕터 하나 이상 · 챕터마다 150자 검사), false = 읽는 중으로. 피드백 · 올린 날 · 파일은 학생이 못 바꾼다 */
export interface ReadingLogReq { id?: string; content?: Record<string, string>; chapters?: unknown; totalChapters?: number | null; done?: boolean; lang?: unknown }

/** 규칙에 쓰는 저장소 키 (서버가 먼저 읽어 넘긴다) */
export const WRITE_CONTEXT_KEYS = ['calendar', 'students', 'quarterKpis', 'grades'] as const;
/** 요청마다 서버가 읽는 키: 옮기기 전 라우트와 같다 (manager 12:22, 옮기기만). 고치는 키는 mutateKey가 따로 읽는다 */
export const WRITE_CONTEXT_KEYS_FOR: Record<StudentWriteBody['action'], (typeof WRITE_CONTEXT_KEYS)[number][]> = {
  interviewRequest: ['calendar'], selfEval: ['calendar', 'students', 'quarterKpis'], kpi: ['calendar', 'students'], certRequest: ['students', 'grades'], study: ['calendar'], career: [], readingLog: [],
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
  | Plan<'interviewRequests'> | Plan<'quarterKpis'> | Plan<'certRequests'> | Plan<'studyPlans'> | Plan<'careerPlans'> | Plan<'submissions'>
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
    if (b.req?.op === 'sentence' && typeof b.req.sentence !== 'string') return { error: '나의 목표를 적어 주세요', status: 400 };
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
    if (mondayOf(week) !== week) return { error: '주를 알 수 없습니다', status: 400 };
    const newId = c.newId('sp');
    // 작성 기간 · 잠금(B-61): 오늘은 서버 today()(한국 시간), 수업 없는 날은 학사일정 기준
    const noClass = (d: string) => isNoClassDay(h.calendar || [], d);
    if (c.today < planWindow(week, c.today, noClass).opensAt) return { error: '아직 쓸 수 없는 주입니다', status: 400 };
    return { key: 'studyPlans', apply: cur => {
      const list = cur || [];
      // 학생이 보낸 id는 믿지 않는다: 본인·그 주 계획을 찾아 고치고, 없으면 여기서 id를 만든다 (다른 학생 계획 덮어쓰기 방지)
      const old = list.find(x => x.studentId === sid && x.week === week);
      const sent: StudyPlan = {
        items: cleanItems(b.plan.items), goals: String(b.plan.goals || '').slice(0, 2000), reading: String(b.plan.reading || ''), reflection: String(b.plan.reflection || ''),
        id: old?.id || newId, studentId: sid, week, updatedAt: now,
      };
      // 잠금 규칙은 화면만 막지 않고 여기서 다시 맞춘다. 피드백 · 다시 열기는 교사만: 학생이 보낸 값은 버리고 원래 값을 둔다
      const plan: StudyPlan = { ...mergeStudentPlan(old, sent, c.today, noClass), id: old?.id || newId, studentId: sid, week, feedback: old?.feedback, feedbackBy: old?.feedbackBy, reopenUntil: old?.reopenUntil, updatedAt: now };
      return old ? list.map(x => (x.id === old.id && x.studentId === sid ? plan : x)) : [...list, plan];
    } };
  }
  if (b.action === 'career') {
    return { key: 'careerPlans', apply: cur => {
      const all = cur || {};
      return { ...all, [sid]: { ...b.plan, studentId: sid, feedback: all[sid]?.feedback || [], updatedAt: now } };
    } };
  }
  if (b.action === 'readingLog') {
    const l = b.log || {};
    const content = cleanReadingContent(l.content);
    if (!content.title?.trim()) return { error: '책 제목을 적어 주세요.', status: 400 };
    const total = Number(l.totalChapters);
    const totalChapters = Number.isInteger(total) && total > 0 && total <= 999 ? total : undefined;
    const newId = c.newId('sub');
    let n = 0;
    const rowId = () => `ch${Date.now().toString(36)}${(n++).toString(36)}`;
    return { key: 'submissions', apply: cur => {
      const list = cur || [];
      const old = l.id ? list.find(x => x.id === l.id) : undefined;
      // 본인이 쓴(올린) 독서록만 고친다: 다른 학생 것 · 교사가 올린 것 · 독서록이 아닌 자료는 거절
      if (old && (old.studentId !== sid || old.kind !== '독서록' || old.by !== 'student')) throw new StudentRefuse('본인이 쓴 독서록만 고칠 수 있어요', 403);
      // 새 독서록: 화면이 만든 id(모양이 맞을 때만, 이미 있는 id는 위에서 걸림), 아니면 여기서 만든다
      const freshId = !old && typeof l.id === 'string' && /^sub[\w-]{4,40}$/.test(l.id) ? l.id : newId;
      const chapters = cleanChapters(l.chapters, rowId);
      const doneAt = l.done === undefined ? old?.doneAt : l.done ? old?.doneAt || c.today : undefined;
      // 읽기 완료로 바꿀 때만: 챕터 하나 이상 · 챕터마다 150자 (화면과 같은 completionProblem, 파일로 올린 독서록은 제외)
      if (doneAt && !old?.doneAt) { const why = completionProblem(chapters, { file: !!old?.fileId }); if (why) throw new StudentRefuse(why); }
      const next: Submission = {
        id: old?.id || freshId, studentId: sid, kind: '독서록', by: 'student',
        title: content.title.trim(), author: content.author?.trim() || undefined, date: old?.date || c.today,
        content: cleanReadingContent(l.content, old?.content),
        chapters, totalChapters, doneAt,
        // 언어(B-63 공통 목표 국문 · 영문): '국문' · '영문'만 받고, 그 밖의 값이나 없으면 이전 값(없으면 제목으로 판정)
        lang: l.lang === '국문' || l.lang === '영문' ? l.lang : old?.lang,
        // 파일 · 링크 · 교사 피드백은 이전 값 그대로 (학생이 보낸 값은 버린다: 피드백 위조 차단)
        fileId: old?.fileId, fileName: old?.fileName, url: old?.url, note: old?.note,
        feedback: old?.feedback, feedbackBy: old?.feedbackBy, feedbackAt: old?.feedbackAt,
      };
      return old ? list.map(x => (x.id === old.id ? next : x)) : [...list, next];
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
