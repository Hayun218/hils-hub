// 학생 화면 미리보기(/preview/student) 전용 가상 기록. 반마다 가상 학생 한 명에게 "채워진 화면"을 얹는다.
// 교직원 시연 데이터(lib/seed.ts)는 건드리지 않는다. 이름 · 내용은 모두 가상.
import type { AttendanceStatus, CareerPlan, GradeSheet, HubState, InterviewRequest, StudentRecord, StudyPlan, Submission } from './types';
import { mondayOf } from './studyPlan.ts';
import { periodOf } from './reports.ts';

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const shift = (date: string, days: number) => { const d = new Date(`${date}T00:00:00`); d.setDate(d.getDate() + days); return ymd(d); };

/** 반(classGroup)마다 첫 재학생 한 명씩 = 채워진 학생 */
export function filledStudents(h: Pick<HubState, 'students'>): string[] {
  const seen = new Set<string>(); const out: string[] = [];
  for (const s of h.students.filter(x => x.status === '재학')) {
    const g = s.classGroup || s.schoolLevel;
    if (!seen.has(g)) { seen.add(g); out.push(s.id); }
  }
  return out;
}

/** base에 가상 기록을 더한 새 상태 (base는 바꾸지 않는다). today = 'YYYY-MM-DD' */
export function withPreviewRecords<T extends Pick<HubState, 'students'> & Partial<HubState>>(base: T, today: string): T {
  const ids = filledStudents(base);
  const mon = mondayOf(today), lastMon = shift(mon, -7);
  const studyPlans: StudyPlan[] = [], submissions: Submission[] = [], records: StudentRecord[] = [], grades: GradeSheet[] = [], interviewRequests: InterviewRequest[] = [];
  const attendance: Record<string, Record<string, { status: AttendanceStatus }>> = {};
  ids.forEach((sid, i) => {
    const p = `pv-${sid}`;
    studyPlans.push(
      { id: `${p}-plan-now`, studentId: sid, week: mon, goals: '수학 오답은 그날 바로 다시 풀기', reading: '하루 20쪽', reflection: '', updatedAt: `${mon}T08:40:00`,
        items: [
          { id: `${p}-i1`, subject: '영어', book: '단계별 리딩 2', amount: 'Unit 3–4', done: true },
          { id: `${p}-i2`, subject: '수학', book: '개념서 1', amount: '2단원 1–3차시', done: true },
          { id: `${p}-i3`, subject: '국어', book: '문해력 연습', amount: '6–8쪽', done: false },
          { id: `${p}-i4`, subject: '수학', book: '개념서 1', amount: '2단원 단원평가 준비', done: false },
        ] },
      { id: `${p}-plan-last`, studentId: sid, week: lastMon, goals: '영어 단어 매일 20개', reading: '하루 15쪽', updatedAt: `${shift(lastMon, 4)}T16:10:00`,
        reflection: '영어는 다 했고 수학 한 차시가 밀렸다. 다음 주에는 아침에 수학부터 한다.',
        feedback: '밀린 차시를 스스로 알아챈 게 좋아요. 아침 수학 계획대로 해 보고 금요일에 같이 확인해요.', feedbackBy: base.students.find(s => s.id === sid)?.homeroom,
        items: [
          { id: `${p}-l1`, subject: '영어', book: '단계별 리딩 2', amount: 'Unit 1–2', done: true },
          { id: `${p}-l2`, subject: '수학', book: '개념서 1', amount: '1단원 4–6차시', done: false },
        ] },
    );
    submissions.push(
      { id: `${p}-r1`, studentId: sid, kind: '독서록', title: '작은 씨앗의 긴 여행', date: shift(today, -3), by: 'student' },
      { id: `${p}-r2`, studentId: sid, kind: '독서록', title: '바람이 지나간 자리에 남은 것들 — 열두 달의 숲 이야기와 그 숲을 지킨 사람들', date: shift(today, -10), by: 'student' },
      { id: `${p}-r3`, studentId: sid, kind: '독서록', title: '별을 세는 아이', date: shift(today, -17), by: 'teacher' },
    );
    if (i === ids.length - 1) submissions.push({ id: `${p}-pf`, studentId: sid, kind: '포트폴리오', title: '1학기 프로젝트 포트폴리오', date: shift(today, -5), by: 'student' });
    records.push(
      { id: `${p}-read`, studentId: sid, type: 'reading', date: shift(today, -24), title: '함께 읽기: 들판의 노래', author: '', private: false, data: {} },
      { id: `${p}-merit`, studentId: sid, type: 'merit', date: shift(today, -2), title: '당번 일을 끝까지 맡아 함', author: '', private: false, data: { points: 2 } },
    );
    grades.push(
      { id: `${p}-g1`, kind: '단원평가', subject: '수학', title: '1단원 단원평가', date: shift(today, -6), columns: ['점수'], max: 100, students: [sid], scores: { [sid]: { 점수: String(84 + i * 3) } } },
      { id: `${p}-g2`, kind: '영단어', subject: '영어', title: '단어 시험 3회', date: shift(today, -4), columns: ['점수'], max: 50, students: [sid], scores: { [sid]: { 점수: String(44 + i) } } },
    );
    interviewRequests.push({ id: `${p}-self`, studentId: sid, kind: '자기 평가', period: periodOf(today), good: '영어 리딩을 매일 했다.', hard: '수학 오답 정리가 밀린다.', ask: '오답 노트 쓰는 방법을 알고 싶어요.', createdAt: `${shift(today, -1)}T15:00:00`, status: '신청' });
    // 출결: 이번 달 1일부터 어제까지 평일, 지각 하루
    for (let d = `${today.slice(0, 8)}01`, n = 0; d < today; d = shift(d, 1)) {
      const wd = new Date(`${d}T00:00:00`).getDay(); if (wd === 0 || wd === 6) continue;
      (attendance[d] ||= {})[sid] = { status: n++ === 2 ? '지각' : '출석' };
    }
  });
  // 진로 설계(목표 포함): 마지막 반(콜링반)의 채워진 학생 한 명 — K(쿼터 KPI) ③ 성장·진로와 진로 목표의 관계를 볼 때 씀
  const careerPlans: Record<string, CareerPlan> = { ...(base.careerPlans || {}) };
  const cp = ids[ids.length - 1];
  if (cp) careerPlans[cp] = {
    studentId: cp, vision: '사람의 몸과 마음을 함께 돌보는 사람', strengths: '끝까지 듣는 것, 생물 과목을 좋아함', interests: '간호 · 재활 치료',
    goals: [
      { id: `pv-${cp}-cg1`, term: '올해', text: '진로 독서 4권 읽고 정리하기', done: false },
      { id: `pv-${cp}-cg2`, term: '올해', text: '고졸 검정고시 과학 70점 넘기', done: true },
      { id: `pv-${cp}-cg3`, term: '졸업까지', text: '봉사 30시간 (요양 시설)', done: false },
      { id: `pv-${cp}-cg4`, term: '졸업 후', text: '간호학과 진학', done: false },
    ],
    steps: '매달 진로 책 1권 · 2쿼터에 봉사처 정하기', updatedAt: `${shift(today, -6)}T17:00:00`,
    feedback: [{ id: `pv-${cp}-cf1`, by: base.students.find(s => s.id === cp)?.homeroom || '', date: shift(today, -5), text: '올해 목표가 셀 수 있게 적혀 있어 좋아요. 봉사처는 같이 찾아봐요.' }],
  };
  const merged = { ...(base.attendance || {}) } as Record<string, Record<string, { status: AttendanceStatus }>>;
  for (const [d, v] of Object.entries(attendance)) merged[d] = { ...(merged[d] || {}), ...v };
  return {
    ...base,
    studyPlans: [...(base.studyPlans || []), ...studyPlans],
    submissions: [...(base.submissions || []), ...submissions],
    records: [...(base.records || []), ...records],
    grades: [...(base.grades || []), ...grades],
    interviewRequests: [...(base.interviewRequests || []), ...interviewRequests],
    attendance: merged,
    careerPlans,
  };
}
