// 학생 화면(StudentHome)에 보내는 본인 데이터: 운영 모드는 /api/me가 service role로 읽은 hub_kv에서,
// 로컬 모드 미리보기(/preview/student)는 가상 시연 데이터에서 같은 함수로 만든다.
// 비공개 기록(제38조: 지도 사유 · 지도 면담)과 교사용 기록(생기부 초안 · 면담)은 넣지 않는다.
import type { HubState } from './types';
import { gradStatus, itemsOf, readingCount, trackOf, TRACK_LABEL } from './graduation';
import { kindsFor } from './certificates';
import { addDays, bookOptions, mondayOf } from './studyPlan';
import { isNoClassDay } from './weeks';
import { periodOf } from './reports';
import { gradeLabel, schoolYear, today } from './rules';
import { kpiId, kpiWindow, shownStatus } from './quarterKpi';
import { countRangeOf, goalsForStudent } from './commonGoal';
import { metricsFor, pastQuarters } from './quarterReflection';
import { HOMEROOM_ON } from './homeroomSwitch.ts';
import { upcoming } from './calendar';

export type StudentView = NonNullable<ReturnType<typeof studentView>>;

export function studentView(h: Partial<HubState>, sid: string) {
  const s = (h.students || []).find(x => x.id === sid);
  if (!s) return null;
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
  const att = Object.entries(h.attendance || {}).filter(([d]) => d.startsWith(String(schoolYear()))).map(([, v]) => v[sid]?.status).filter(Boolean) as string[];
  const count = (x: string) => att.filter(v => v === x).length;
  return {
    student: { id: s.id, name: s.name, classGroup: s.classGroup || s.schoolLevel, birthYear: s.birthYear, enLevel: s.enLevel, mathLevel: s.mathLevel },
    // 담임 이름은 담임 스위치가 켜져 있을 때만 보낸다 (오더 Z)
    homeroom: HOMEROOM_ON ? (h.teachers || []).find(x => x.id === s.homeroom)?.name || '' : '',
    track: TRACK_LABEL[t],
    indicators: itemsOf(t).map(i => ({ key: i.key, area: i.area, label: i.label, target: i.target[t], status: st[i.key].status, detail: st[i.key].detail, manual: i.confirm })), // manual: 교사 기입 요건 (학생 화면 「교사 확인」)
    reading: { count: readingCount(mini, sid), target: h.gradSettings?.[t]?.readingCount ?? null },
    // 독서록은 웹 서식(머리 · 챕터 · 마무리)을 학생 상세에서 읽으려고 글까지 보낸다. 피드백한 교사는 id 대신 이름만 (B-61)
    submissions: subs.map(({ content, feedbackBy, ...x }) => ({ ...x, content: x.kind === '독서록' ? content : undefined, hasContent: !!content, feedbackName: x.feedback ? (h.teachers || []).find(t => t.id === feedbackBy)?.name || '교사' : undefined })),
    // 선생님이 적은 독서 기록 (지표 독서 수에 들어가므로 학생 목록에도 보인다)
    readingRecords: recs.filter(r => r.type === 'reading').map(r => ({ id: r.id, date: r.date, title: r.title })),
    merits: recs.filter(r => r.type === 'merit' || r.type === 'demerit').map(r => ({ id: r.id, date: r.date, type: r.type, title: r.title, points: Number(r.data.points || 0) })),
    grades,
    attendance: { 출석: count('출석'), 지각: count('지각'), 결석: count('결석'), 조퇴: count('조퇴'), 외출: count('외출') },
    studyPlans: (h.studyPlans || []).filter(x => x.studentId === sid).sort((a, b) => b.week.localeCompare(a.week)),
    // 주간 계획 작성 기간(planWindow)을 화면에서 같게 보려고: 오늘 앞뒤 3주의 수업 없는 날(주말 · 학사일정 휴일 · 방학). 저장은 서버 쓰기 규칙(lib/studentWrite)이 다시 본다
    noClassDays: Array.from({ length: 43 }, (_, i) => addDays(today(), i - 21)).filter(d => isNoClassDay(h.calendar || [], d)),
    // 주간 계획 주차별 표의 쿼터 고르기: 계획이 있는 주 + 현재 주 → 쿼터(그 주 금요일 기준, 학사일정 개학 날짜). 화면 components/PlanWeeks weekPeriod와 같은 규칙
    weekPeriods: Object.fromEntries([mondayOf(today()), ...(h.studyPlans || []).filter(x => x.studentId === sid).map(x => x.week)].map(w => [w, periodOf(addDays(w, 4))])),
    // 계획 줄을 고를 때 쓰는 교재: 교과 로드맵(현행)의 내 학년 열
    books: bookOptions(h.roadmaps, gradeLabel(s.birthYear)),
    // 내 자기 평가 · 면담 신청 (교사 메모는 없다: 면담 일지는 교사용이라 보내지 않는다)
    // 교사 id(피드백 · 확정 · 대신 적기)는 보내지 않고 "선생님이 받아 적음" 여부만
    interviewRequests: (h.interviewRequests || []).filter(r => r.studentId === sid).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(({ interviewId, feedbackBy, confirmedBy, writtenBy, ...r }) => ({ ...r, writtenByTeacher: !!writtenBy })),
    period: periodOf(today()),
    // 다가오는 학사일정 5개: 학교 공통 일정만, 월간 일지와 같이 상담 · 검정고시는 빼고 메모(note)도 보내지 않는다
    calendar: upcoming(today(), 5, (h.calendar || []).filter(e => e.kind !== '상담' && e.kind !== '검정고시')).map(e => ({ start: e.start, end: e.end, title: e.title, kind: e.kind })),
    careerPlan: (h.careerPlans || {})[sid] || null,
    certKinds: kindsFor({ ...mini, teachers: [] } as unknown as HubState, { studentId: sid }),
    certRequests: (h.certRequests || []).filter(r => r.studentId === sid).sort((a, b) => b.requestedAt.localeCompare(a.requestedAt)),
    kpi: kpiOf(h, sid, t === '고등', ['초1', '초2'].includes(gradeLabel(s.birthYear)), s.classGroup),
    // 쿼터 돌아보기 (오더 Q): 자동 지표(본인 · 공개 기록만) + 지난 쿼터의 달성 · 발표 평가 · 돌아보기 · 피드백
    reflection: (() => {
      const period = periodOf(today());
      const reqs = (h.interviewRequests || []).filter(r => r.studentId === sid).map(({ interviewId, feedbackBy, confirmedBy, writtenBy, ...r }) => ({ ...r, writtenByTeacher: !!writtenBy }));
      return {
        metrics: metricsFor(h, sid, period, today()),
        past: pastQuarters(h.quarterKpis || [], reqs as never, sid, period).map(p => ({ ...p, reflection: p.reflection as (typeof reqs)[number] | undefined })),
      };
    })(),
  };
}

/** 쿼터 KPI: 이번 쿼터 장 + 지난 쿼터(승인 뒤) 장. 상태 문구는 저장하지 않는 계산 값 */
function kpiOf(h: Partial<HubState>, sid: string, calling: boolean, young: boolean, classGroup?: string) {
  const period = periodOf(today());
  const window = kpiWindow(h.calendar || [], period, today());
  const mine = (h.quarterKpis || []).filter(x => x.studentId === sid);
  const current = mine.find(x => x.id === kpiId(sid, period)) || null;
  return {
    period, calling, young, window, current,
    // 쿼터 공통 목표 (B-63): 학교가 정한 필수 지표 중 내 반 것. 실적은 화면이 내 독서록으로 센다(lib/commonGoal commonProgress)
    commonGoals: goalsForStudent(h.commonGoals, period, classGroup),
    countRange: countRangeOf(period, h.calendar || []), // 공통 목표 집계 기간: 개학 전 방학 + 그 쿼터 수업 기간 (개발자 결정 12/10: 방학 중 완료는 다음 쿼터)

    shown: shownStatus(current || undefined, window.ended),
    past: mine.filter(x => x.period < period && ['승인', '마감 제출', '확정'].includes(x.status)).sort((a, b) => b.period.localeCompare(a.period)),
  };
}
