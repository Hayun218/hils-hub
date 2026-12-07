// 학생 계정 전용: 본인 데이터만 골라 준다 (hub_kv는 교직원만 읽을 수 있어서 서버가 service role로 읽고 거른다).
// 학생이 쓰는 것: 자기주도 학습 주간 계획, 진로 설계(피드백 제외), 본인 자료(독서록·포트폴리오·실적·발표) 올리기·지우기.
// 비공개 기록(제38조: 지도 사유·지도 면담)과 교사용 기록(생기부 초안·면담)은 보내지 않는다.
import { NextResponse } from 'next/server';
import { admin, caller, mutateKey } from '@/lib/supabaseAdmin';
import { FILE_BUCKET } from '@/lib/supabase';
import type { CareerPlan, CertKind, CertRequest, HubState, InterviewRequest, PresentType, QuarterKpi, StudyPlan, Submission, SubmissionKind } from '@/lib/types';
import { kpiWindow, studentKpi, type StudentKpiOp } from '@/lib/quarterKpi';
import { mondayOf } from '@/lib/studyPlan';
import { trackOf } from '@/lib/graduation';
import { checkStudentRequest, kindsFor, studentGradeBlock } from '@/lib/certificates';
import { cleanItems } from '@/lib/studyPlan';
import { upsertRequest } from '@/lib/interviewRequest';
import { upsertSelfEval, type SelfEvalReq } from '@/lib/quarterReflection';
import { periodOf } from '@/lib/reports';
import { studentView } from '@/lib/studentView';
import { gradeLabel, setQuarterStarts, today } from '@/lib/rules';

const STUDENT_KINDS: SubmissionKind[] = ['독서록', '독서 보고서', '포트폴리오', '발표', '실적', '진로 탐색 보고서', '진로 계획서', '말씀·기도 노트', '프로젝트 결과물', '기타'];

async function readKeys(keys: string[]) {
  const { data, error } = await admin!.from('hub_kv').select('key, value').in('key', keys);
  if (error) throw error;
  return Object.fromEntries((data || []).map(r => [r.key, r.value])) as Partial<HubState>;
}
/** 이 요청에서 거절할 때 쓰는 오류 (mutateKey 안에서 던져 저장을 멈춘다) */
class Refuse extends Error { constructor(msg: string, public status = 400) { super(msg); } }
async function student(req: Request) {
  const p = await caller(req);
  if (!p || p.role !== 'student' || p.status !== '승인' || !p.student_id) return null;
  return p;
}

export async function GET(req: Request) {
  if (!admin) return NextResponse.json({ error: 'Supabase 서버 키가 없습니다' }, { status: 500 });
  const p = await student(req);
  if (!p) return NextResponse.json({ error: '학생 계정만 볼 수 있습니다' }, { status: 403 });
  const sid = p.student_id!;
  const h = await readKeys(['students', 'teachers', 'grades', 'submissions', 'records', 'attendance', 'studyPlans', 'careerPlans', 'gradSettings', 'gradChecks', 'gedExams', 'schoolRecords', 'forms', 'certRequests', 'roadmaps', 'interviewRequests', 'calendar', 'quarterKpis']);
  setQuarterStarts(h.calendar || []); // 쿼터는 학사일정 개학 날짜로 (교사 화면과 같게)
  const v = studentView(h, sid);
  if (!v) return NextResponse.json({ error: '학생 정보를 찾을 수 없습니다' }, { status: 404 });
  return NextResponse.json(v);
}

export async function POST(req: Request) {
  if (!admin) return NextResponse.json({ error: 'Supabase 서버 키가 없습니다' }, { status: 500 });
  const p = await student(req);
  if (!p) return NextResponse.json({ error: '학생 계정만 쓸 수 있습니다' }, { status: 403 });
  const sid = p.student_id!;
  const now = new Date().toISOString();
  try {
    if ((req.headers.get('content-type') || '').includes('multipart/form-data')) {
      // 자료 올리기: 파일(선택) + 종류·제목·날짜·링크
      const fd = await req.formData();
      const kind = String(fd.get('kind')) as SubmissionKind;
      if (!STUDENT_KINDS.includes(kind)) return NextResponse.json({ error: '올릴 수 없는 종류입니다' }, { status: 400 });
      const file = fd.get('file') as File | null;
      if (kind === '포트폴리오' && file && !/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') return NextResponse.json({ error: '포트폴리오는 PDF로 올립니다' }, { status: 400 });
      if (file && file.size > 30 * 1024 * 1024) return NextResponse.json({ error: '30MB보다 큰 파일은 링크로 남겨 주세요' }, { status: 400 });
      let fileId: string | undefined;
      if (file && file.size) {
        fileId = `student-${sid}-${Date.now().toString(36)}`;
        const { error } = await admin.storage.from(FILE_BUCKET).upload(fileId, file, { contentType: file.type || 'application/octet-stream' });
        if (error) throw error;
      }
      const title = String(fd.get('title') || '').trim() || file?.name.replace(/\.[^.]+$/, '') || '';
      if (!title) return NextResponse.json({ error: '제목을 적어 주세요' }, { status: 400 });
      const sub: Submission = {
        id: `sub${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, studentId: sid, kind, title,
        date: String(fd.get('date') || now.slice(0, 10)), fileId, fileName: file?.name, url: String(fd.get('url') || '').trim() || undefined,
        presentType: kind === '발표' ? (String(fd.get('presentType') || '기타 발표') as PresentType) : undefined, by: 'student',
      };
      await mutateKey<Submission[]>('submissions', cur => [...(cur || []), sub]);
      return NextResponse.json({ ok: true });
    }
    const b = await req.json() as { action: 'interviewRequest'; request: Partial<InterviewRequest> } | { action: 'study'; plan: StudyPlan } | { action: 'career'; plan: CareerPlan } | { action: 'removeSubmission'; id: string } | { action: 'certRequest'; kind: CertKind; purpose: string; submitTo?: string; year?: number } | { action: 'kpi'; req: StudentKpiOp } | { action: 'selfEval'; req: SelfEvalReq };
    if (b.action === 'interviewRequest') {
      setQuarterStarts((await readKeys(['calendar'])).calendar || []);
      const period = periodOf(today());
      const newId = `ir${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
      await mutateKey<InterviewRequest[]>('interviewRequests', cur => {
        const out = upsertRequest(cur || [], b.request || {}, sid, period, now, newId);
        if ('error' in out) throw new Refuse(out.error);
        return out;
      });
      return NextResponse.json({ ok: true });
    }
    if (b.action === 'selfEval') {
      // 쿼터 돌아보기 · 정기 면담 전 칸 (오더 Q): 학생 · 쿼터 · 열림 · KPI 항목 · 저학년은 서버가 정한다
      const h = await readKeys(['calendar', 'students', 'quarterKpis']);
      setQuarterStarts(h.calendar || []);
      const s = (h.students || []).find(x => x.id === sid);
      if (!s) return NextResponse.json({ error: '학생 정보를 찾을 수 없습니다' }, { status: 404 });
      const t = today();
      const period = periodOf(t);
      const w = kpiWindow(h.calendar || [], period, t);
      const k = (h.quarterKpis || []).find(x => x.studentId === sid && x.period === period);
      const req = (b.req?.part === 'ask' ? { part: 'ask', ask: b.req.ask, wantDiagnosis: b.req.wantDiagnosis } : { part: 'reflection', good: b.req?.good, hard: b.req?.hard, next: b.req?.next, kpiNotes: b.req?.kpiNotes, submit: !!b.req?.submit }) as SelfEvalReq;
      const ctx = { sid, period, now, newId: `ir${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, finalOpen: w.finalOpen && !w.ended, kpiItemIds: (k?.items || []).map(x => x.id), young: ['초1', '초2'].includes(gradeLabel(s.birthYear)) };
      await mutateKey<InterviewRequest[]>('interviewRequests', cur => {
        const out = upsertSelfEval(cur || [], req, ctx);
        if ('error' in out) throw new Refuse(out.error);
        return out;
      });
      return NextResponse.json({ ok: true });
    }
    if (b.action === 'kpi') {
      // 학생 · 쿼터 · 주 · 반은 서버가 정한다. 학생이 보낸 상태 · 평가 · 이력은 studentKpi가 버린다
      const h = await readKeys(['calendar', 'students']);
      setQuarterStarts(h.calendar || []);
      const s = (h.students || []).find(x => x.id === sid);
      if (!s) return NextResponse.json({ error: '학생 정보를 찾을 수 없습니다' }, { status: 404 });
      const t = today();
      const period = periodOf(t);
      const w = kpiWindow(h.calendar || [], period, t);
      const ctx = { sid, period, calling: trackOf(s) === '고등', now, week: mondayOf(t), finalOpen: w.finalOpen, range: { start: w.start, end: w.end } };
      await mutateKey<QuarterKpi[]>('quarterKpis', cur => {
        const out = studentKpi(cur || [], b.req, ctx);
        if ('error' in out) throw new Refuse(out.error);
        return out;
      });
      return NextResponse.json({ ok: true });
    }
    if (b.action === 'certRequest') {
      // 마구 신청 막기 (오더 C): 용도 · 제출처 필수, 같은 종류 대기 중 재신청 금지, 대기 3건까지 — 저장하는 순간 다시 본다
      const first = checkStudentRequest([], sid, b.kind, b.purpose, b.submitTo);
      if (first) return NextResponse.json({ error: first }, { status: 400 });
      const h = await readKeys(['students', 'grades']);
      const allowed = kindsFor({ students: h.students || [], teachers: [] } as unknown as HubState, { studentId: sid });
      if (!allowed.includes(b.kind)) return NextResponse.json({ error: '신청할 수 없는 증명서입니다' }, { status: 400 });
      // 성적 0건인 학년도의 성적증명서는 받지 않는다 (학년도 = 신청한 해, 발급 쪽 certBody와 같은 기준)
      const mine = (h.grades || []).filter(g => g.scores?.[sid] && Object.values(g.scores[sid]).some(v => String(v).trim()));
      const noGrade = studentGradeBlock(b.kind, mine, b.year || Number(today().slice(0, 4)));
      if (noGrade) return NextResponse.json({ error: noGrade }, { status: 400 });
      const r: CertRequest = { id: `cr${Date.now().toString(36)}`, kind: b.kind, studentId: sid, purpose: b.purpose.trim(), submitTo: b.submitTo?.trim() || undefined, year: b.year, requestedBy: `${p.name} (학생)`, requestedAt: now, status: '신청' };
      await mutateKey<CertRequest[]>('certRequests', cur => {
        const why = checkStudentRequest(cur || [], sid, b.kind, b.purpose, b.submitTo);
        if (why) throw new Refuse(why);
        return [...(cur || []), r];
      });
      return NextResponse.json({ ok: true });
    }
    if (b.action === 'study') {
      const week = String(b.plan?.week || '');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(week)) return NextResponse.json({ error: '주를 알 수 없습니다' }, { status: 400 });
      const newId = `sp${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
      await mutateKey<StudyPlan[]>('studyPlans', cur => {
        const list = cur || [];
        // 학생이 보낸 id는 믿지 않는다: 본인·그 주 계획을 찾아 고치고, 없으면 서버가 id를 만든다 (다른 학생 계획 덮어쓰기 방지)
        const old = list.find(x => x.studentId === sid && x.week === week);
        // 피드백은 교사만 쓴다: 학생이 보낸 값은 버리고 원래 값을 둔다
        const plan: StudyPlan = {
          items: cleanItems(b.plan.items), goals: String(b.plan.goals || '').slice(0, 2000), reading: String(b.plan.reading || ''), reflection: String(b.plan.reflection || ''),
          id: old?.id || newId, studentId: sid, week, feedback: old?.feedback, feedbackBy: old?.feedbackBy, updatedAt: now,
        };
        return old ? list.map(x => (x.id === old.id && x.studentId === sid ? plan : x)) : [...list, plan];
      });
      return NextResponse.json({ ok: true });
    }
    if (b.action === 'career') {
      await mutateKey<Record<string, CareerPlan>>('careerPlans', cur => {
        const all = cur || {};
        const plan: CareerPlan = { ...b.plan, studentId: sid, feedback: all[sid]?.feedback || [], updatedAt: now };
        return { ...all, [sid]: plan };
      });
      return NextResponse.json({ ok: true });
    }
    if (b.action === 'removeSubmission') {
      let fileId: string | undefined;
      await mutateKey<Submission[]>('submissions', cur => {
        const x = (cur || []).find(v => v.id === b.id);
        if (!x || x.studentId !== sid || x.by !== 'student') throw new Refuse('본인이 올린 자료만 지울 수 있습니다', 403);
        fileId = x.fileId;
        return (cur || []).filter(v => v.id !== b.id);
      });
      if (fileId) await admin.storage.from(FILE_BUCKET).remove([fileId]);
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: '알 수 없는 요청' }, { status: 400 });
  } catch (e) {
    if (e instanceof Refuse) return NextResponse.json({ error: e.message }, { status: e.status });
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
