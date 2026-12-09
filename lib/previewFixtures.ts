// 학생 화면 미리보기(/preview/student) 전용 가상 기록. 반마다 가상 학생 한 명에게 "채워진 화면"을 얹는다.
// 교직원 시연 데이터(lib/seed.ts)는 건드리지 않는다. 이름 · 내용은 모두 가상.
import type { AttendanceStatus, CareerPlan, GradeSheet, HubState, InterviewRequest, QuarterKpi, StudentRecord, StudyPlan, Submission } from './types';
import { gradeLabel } from './rules.ts';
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
      // 웹 서식 독서록 (B-61): 챕터 두 덩어리 + 교사 피드백 — 가상 글
      { id: `${p}-r1`, studentId: sid, kind: '독서록', title: '작은 씨앗의 긴 여행', author: '가상 지은이', date: shift(today, -3), by: 'student', totalChapters: 6,
        content: { title: '작은 씨앗의 긴 여행', author: '가상 지은이', publisher: '가상 출판사', period: '4/1–', category: '자유', quote: '멀리 가려면 먼저 땅속으로 내려가야 한다. (12쪽)' },
        chapters: [
          { id: 'ch1', name: '1장. 낯선 들판', date: '4/1', text: '씨앗이 바람에 날려 낯선 들판에 떨어지는 이야기로 시작한다. 씨앗은 처음에 자기가 어디에 왔는지 몰라 무서워했다. 비가 오고 흙이 덮이자 씨앗은 어둠 속에서 기다리는 법을 배운다.\n\n나도 새 학교에 처음 왔을 때 비슷한 마음이었다. 기다리는 시간이 헛된 시간이 아니라는 말이 오래 남았다. 다음 장에서는 씨앗이 싹을 틔울지 궁금하다.' },
          { id: 'ch2', name: '2장. 첫 싹', date: '4/5', text: '싹이 흙을 뚫고 올라온다. 아직 짧다.' },
        ],
        feedback: '1장에서 네 경험과 이어 생각한 점이 좋았어요. 2장도 같은 방식으로 적어 보세요.', feedbackAt: shift(today, -2) },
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
    // 마지막 학생(KPI 승인)은 쿼터 돌아보기를 아직 안 쓴 상태 — 미리보기에서 쓰는 화면이 보이게 (오더 Q)
    const fresh = i === ids.length - 1;
    interviewRequests.push({ id: `${p}-self`, studentId: sid, kind: '자기 평가', period: periodOf(today), good: fresh ? '' : '영어 리딩을 매일 했다.', hard: fresh ? '' : '수학 오답 정리가 밀린다.', ask: '오답 노트 쓰는 방법을 알고 싶어요.', createdAt: `${shift(today, -1)}T15:00:00`, status: '신청' });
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
  // 쿼터 KPI (묶음 K4 미리보기): 반마다 채운 학생 — 첫째 담임 개별 초안(이대로 할게요), 둘째 돌려받음, 셋째(콜링반) 진행 중 + 지난 쿼터 확정.
  // 초1 · 2 학생이 있으면 그 학생에게도 담임 초안(+1 · −1 화면). "발표 준비"는 날짜(쿼터 끝 14일 전)로만 열린다
  const period = periodOf(today), at = `${shift(today, -9)}T09:00:00`;
  const prevPeriod = period.endsWith('Q1') ? `${Number(period.slice(0, 4)) - 1}-Q4` : `${period.slice(0, 6)}${Number(period.slice(-1)) - 1}`;
  const item = (id: string, kind: QuarterKpi['items'][number]['kind'], name: string, measure: string, unit: string, start: number, target: number, log: Record<string, number> = {}) => ({ id, kind, name, measure, unit, start, target, log });
  const sheet = (sid: string, p: string, o: Partial<QuarterKpi>): QuarterKpi => ({ id: `kpi-${sid}-${p}`, studentId: sid, period: p, status: '작성 중', items: [], history: [], updatedAt: at, ...o });
  const hr = (sid: string) => base.students.find(s => s.id === sid)?.homeroom || 'pv-teacher';
  const quarterKpis: QuarterKpi[] = [];
  const draft = (sid: string) => sheet(sid, period, { draftedBy: hr(sid), history: [{ at, by: '교사', text: '교사가 초안을 넣음' }], items: [
    item('k1', '학업 결과', '수학 단원 끝내기', '누적 단원평가를 통과한 단원 수', '단원', 1, 3),
    item('k3', '성장·진로', '독서 권수', '누적 독서록을 쓴 책 수', '권', 0, 5),
  ] });
  if (ids[0]) quarterKpis.push(draft(ids[0]));
  const young = base.students.find(s => s.status === '재학' && ['초1', '초2'].includes(gradeLabel(s.birthYear)) && s.id !== ids[0]);
  if (young) quarterKpis.push(sheet(young.id, period, { status: '승인', approvedBy: hr(young.id), approvedAt: at, items: [item('k1', '학업 과정', '매일 아침 큐티 후 말씀 한 구절 필사하고 가족에게 나누기까지 이어가기', '누적 필사한 날 수', '일', 0, 40, { [lastMon]: 18 })] }));
  if (ids[1]) quarterKpis.push(sheet(ids[1], period, { status: '돌려받음', returnNote: "단원 수를 셀 수 있게 '단원평가 통과'로 바꿔 볼까?", history: [{ at, by: '학생', text: '선생님께 보냄' }, { at, by: '교사', text: "돌려보냄: 단원 수를 셀 수 있게 '단원평가 통과'로 바꿔 볼까?", toStudent: true }],
    items: [item('k1', '학업 결과', '수학 열심히 하기', '수학 공부한 날', '일', 0, 20)] }));
  if (cp) {
    quarterKpis.push(sheet(cp, period, { status: '승인', approvedBy: hr(cp), approvedAt: at,
      history: [{ at, by: '학생', text: '선생님께 보냄' }, { at, by: '교사', text: '교사가 수학 개념서 단원 끝내기 목표 8 → 6 단원으로 고쳐 승인', toStudent: true }],
      items: [
        item('k1', '학업 결과', '수학 개념서 단원 끝내기', '누적 단원평가 80점 이상 통과한 단원 수', '단원', 2, 6, { [lastMon]: 3, [mon]: 4 }),
        item('k2', '학업 과정', '영단어 정답률', '최근 단어 시험 정답률', '%', 80, 95, { [lastMon]: 92 }),
        { ...item('k3', '성장·진로', '진로 독서 · 정리', '누적 읽고 정리한 진로 책 수', '권', 0, 2), fromCareerGoal: `pv-${cp}-cg1` },
      ] }));
    quarterKpis.push(sheet(cp, prevPeriod, { status: '확정', approvedBy: hr(cp), presentation: { grade: '충족', note: '꾸준했어요', by: hr(cp), at },
      history: [{ at, by: '교사', text: '발표 평가 충족 · 확정', toStudent: true }],
      items: [item('k1', '학업 결과', '수학 1단원 끝내기', '통과한 단원 수', '단원', 0, 3, { [shift(lastMon, -70)]: 3 }), item('k3', '성장·진로', '진로 책 읽기', '읽은 책 수', '권', 0, 2, { [shift(lastMon, -70)]: 1 })] }));
  }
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
    quarterKpis: [...(base.quarterKpis || []), ...quarterKpis],
  };
}
