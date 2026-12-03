// 학생 계정 전용: 본인 데이터만 골라 준다 (hub_kv는 교직원만 읽을 수 있어서 서버가 service role로 읽고 거른다).
// 학생이 쓰는 것: 자기주도 학습 주간 계획, 진로 설계(피드백 제외), 본인 자료(독서록·포트폴리오·실적·발표) 올리기·지우기.
// 비공개 기록(제38조: 지도 사유·지도 면담)과 교사용 기록(생기부 초안·면담)은 보내지 않는다.
import { NextResponse } from 'next/server';
import { admin, caller, mutateKey } from '@/lib/supabaseAdmin';
import { FILE_BUCKET } from '@/lib/supabase';
import { gradStatus, itemsOf, readingCount, trackOf, TRACK_LABEL } from '@/lib/graduation';
import type { CareerPlan, CertKind, CertRequest, HubState, InterviewRequest, PresentType, StudyPlan, Submission, SubmissionKind } from '@/lib/types';
import { kindsFor } from '@/lib/certificates';
import { bookOptions, cleanItems } from '@/lib/studyPlan';
import { upsertRequest } from '@/lib/interviewRequest';
import { periodOf } from '@/lib/reports';
import { gradeLabel, setQuarterStarts } from '@/lib/rules';

const STUDENT_KINDS: SubmissionKind[] = ['독서록', '독서 보고서', '포트폴리오', '발표', '실적', '진로 탐색 보고서', '진로 계획서', '말씀·기도 노트', '프로젝트 결과물', '기타'];

async function readKeys(keys: string[]) {
  const { data, error } = await admin!.from('hub_kv').select('key, value').in('key', keys);
  if (error) throw error;
  return Object.fromEntries((data || []).map(r => [r.key, r.value])) as Partial<HubState>;
}
/** 이 요청에서 거절할 때 쓰는 오류 (mutateKey 안에서 던져 저장을 멈춘다) */
/** 한국 날짜 (서버는 UTC로 돈다) */
const kstToday = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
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
  const h = await readKeys(['students', 'teachers', 'grades', 'submissions', 'records', 'attendance', 'studyPlans', 'careerPlans', 'gradSettings', 'gradChecks', 'gedExams', 'schoolRecords', 'forms', 'certRequests', 'roadmaps', 'interviewRequests', 'calendar']);
  setQuarterStarts(h.calendar || []); // 쿼터는 학사일정 개학 날짜로 (교사 화면과 같게)
  const s = (h.students || []).find(x => x.id === sid);
  if (!s) return NextResponse.json({ error: '학생 정보를 찾을 수 없습니다' }, { status: 404 });
  const subs = (h.submissions || []).filter(x => x.studentId === sid);
  const recs = (h.records || []).filter(r => r.studentId === sid && !r.private && (r.type === 'merit' || r.type === 'demerit' || r.type === 'reading' || r.type === 'level'));
  // 지표 계산에 필요한 만큼만 (본인 것)
  const mini = {
    students: [s], submissions: subs, records: recs, gradSettings: h.gradSettings, gradChecks: { [sid]: (h.gradChecks || {})[sid] || {} },
    gedExams: (h.gedExams || []).filter(g => g.studentId === sid), schoolRecords: (h.schoolRecords || []).filter(d => d.studentId === sid), forms: (h.forms || []).filter(f => f.formNo === 5 && f.studentId === sid),
  } as unknown as HubState;
  const t = trackOf(s);
  const st = gradStatus(mini, s);
  const grades = (h.grades || []).filter(g => g.scores?.[sid]).map(g => ({ id: g.id, date: g.date, subject: g.subject, kind: g.kind, title: g.title, columns: g.columns, score: g.scores[sid] }));
  const att = Object.entries(h.attendance || {}).filter(([d]) => d.startsWith(new Date().getFullYear().toString())).map(([, v]) => v[sid]?.status).filter(Boolean) as string[];
  const count = (x: string) => att.filter(v => v === x).length;
  return NextResponse.json({
    student: { id: s.id, name: s.name, classGroup: s.classGroup || s.schoolLevel, birthYear: s.birthYear, enLevel: s.enLevel, mathLevel: s.mathLevel },
    homeroom: (h.teachers || []).find(x => x.id === s.homeroom)?.name || '',
    track: TRACK_LABEL[t],
    indicators: itemsOf(t).map(i => ({ key: i.key, area: i.area, label: i.label, target: i.target[t], status: st[i.key].status, detail: st[i.key].detail })),
    reading: { count: readingCount(mini, sid), target: h.gradSettings?.[t]?.readingCount ?? null },
    submissions: subs.map(({ content, ...x }) => ({ ...x, hasContent: !!content })),
    merits: recs.filter(r => r.type === 'merit' || r.type === 'demerit').map(r => ({ id: r.id, date: r.date, type: r.type, title: r.title, points: Number(r.data.points || 0) })),
    grades,
    attendance: { 출석: count('출석'), 지각: count('지각'), 결석: count('결석'), 조퇴: count('조퇴'), 외출: count('외출') },
    studyPlans: (h.studyPlans || []).filter(x => x.studentId === sid).sort((a, b) => b.week.localeCompare(a.week)),
    // 계획 줄을 고를 때 쓰는 교재: 교과 로드맵(현행)의 내 학년 열
    books: bookOptions(h.roadmaps, gradeLabel(s.birthYear)),
    // 내 자기 평가 · 면담 신청 (교사 메모는 없다: 면담 일지는 교사용이라 보내지 않는다)
    interviewRequests: (h.interviewRequests || []).filter(r => r.studentId === sid).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(({ interviewId, ...r }) => r),
    period: periodOf(kstToday()),
    careerPlan: (h.careerPlans || {})[sid] || null,
    certKinds: kindsFor({ ...mini, teachers: [] } as unknown as HubState, { studentId: sid }),
    certRequests: (h.certRequests || []).filter(r => r.studentId === sid).sort((a, b) => b.requestedAt.localeCompare(a.requestedAt)),
  });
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
    const b = await req.json() as { action: 'interviewRequest'; request: Partial<InterviewRequest> } | { action: 'study'; plan: StudyPlan } | { action: 'career'; plan: CareerPlan } | { action: 'removeSubmission'; id: string } | { action: 'certRequest'; kind: CertKind; purpose: string; submitTo?: string; year?: number };
    if (b.action === 'interviewRequest') {
      setQuarterStarts((await readKeys(['calendar'])).calendar || []);
      const period = periodOf(kstToday());
      const newId = `ir${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
      await mutateKey<InterviewRequest[]>('interviewRequests', cur => {
        const out = upsertRequest(cur || [], b.request || {}, sid, period, now, newId);
        if ('error' in out) throw new Refuse(out.error);
        return out;
      });
      return NextResponse.json({ ok: true });
    }
    if (b.action === 'certRequest') {
      if (!b.purpose?.trim()) return NextResponse.json({ error: '용도를 적어 주세요' }, { status: 400 });
      const h = await readKeys(['students']);
      const allowed = kindsFor({ students: h.students || [], teachers: [] } as unknown as HubState, { studentId: sid });
      if (!allowed.includes(b.kind)) return NextResponse.json({ error: '신청할 수 없는 증명서입니다' }, { status: 400 });
      const r: CertRequest = { id: `cr${Date.now().toString(36)}`, kind: b.kind, studentId: sid, purpose: b.purpose.trim(), submitTo: b.submitTo?.trim() || undefined, year: b.year, requestedBy: `${p.name} (학생)`, requestedAt: now, status: '신청' };
      await mutateKey<CertRequest[]>('certRequests', cur => [...(cur || []), r]);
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
