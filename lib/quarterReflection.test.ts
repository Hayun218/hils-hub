import { test } from 'node:test';
import assert from 'node:assert/strict';
import { confirmReflection, endedKpiNote, kpiRows, reflectionCloseHint, reflectionOnlyConfirm, metricsFor, withLiveKpi, pastQuarters, quarterMetrics, reflectionSubmitted, saveFeedback, unconfirmReflection, upsertSelfEval, writeFor, type SelfEvalCtx } from './quarterReflection.ts';
import type { InterviewRequest, QuarterKpi } from './types';
import { achievement, currentOf, kpiWindow, studentKpi } from './quarterKpi.ts';

// 손 계산 픽스처 (가상 학생 s1, 쿼터 2027-03-02 ~ 05-31, 오늘 03-19 금 → 지난 수업 주 3: 03-01 · 03-08 · 03-15)
const range = { start: '2027-03-02', end: '2027-05-31' };
const kpi: QuarterKpi = {
  id: 'kpi-s1-2027-Q1', studentId: 's1', period: '2027-Q1', status: '승인', history: [], updatedAt: '',
  items: [
    { id: 'k1', kind: '학업 결과', name: '가상 KPI 1', measure: '', unit: '쪽', start: 0, target: 20, log: { '2027-03-01': 2, '2027-03-15': 9 } },
    { id: 'k2', kind: '학업 과정', name: '가상 KPI 2', measure: '', unit: '회', start: 10, target: 4, log: {} },
  ],
};
const input = {
  studyPlans: [
    { id: 'p1', studentId: 's1', week: '2027-03-01', items: [{ id: 'a', subject: '가상', book: '', amount: '', done: true }, { id: 'b', subject: '가상', book: '', amount: '', done: true }, { id: 'c', subject: '가상', book: '', amount: '', done: false }], goals: '', reading: '', reflection: '가상 돌아보기', updatedAt: '' },
    { id: 'p2', studentId: 's1', week: '2027-03-15', items: [{ id: 'd', subject: '가상', book: '', amount: '', done: true }, { id: 'e', subject: '가상', book: '', amount: '', done: false }], goals: '', reading: '', reflection: '', updatedAt: '' },
    { id: 'p3', studentId: 's2', week: '2027-03-08', items: [{ id: 'f', subject: '가상', book: '', amount: '', done: true }], goals: '', reading: '', reflection: '남의 것', updatedAt: '' },
  ],
  attendance: {
    '2027-02-20': { s1: { status: '결석' as const } },
    '2027-03-03': { s1: { status: '지각' as const } },
    '2027-03-04': { s2: { status: '결석' as const } },
    '2027-03-10': { s1: { status: '출석' as const } },
  },
  records: [
    { id: 'r1', studentId: 's1', type: 'merit' as const, date: '2027-03-05', title: '', author: '', private: false, data: { points: 2 } },
    { id: 'r2', studentId: 's1', type: 'demerit' as const, date: '2027-03-06', title: '', author: '', private: false, data: { points: 1 } },
    { id: 'r3', studentId: 's1', type: 'merit' as const, date: '2027-03-07', title: '', author: '', private: true, data: { points: 5 } }, // 비공개: 세지 않는다
    { id: 'r4', studentId: 's1', type: 'incident' as const, date: '2027-03-08', title: '', author: '', private: true, data: {} },
    { id: 'r5', studentId: 's2', type: 'merit' as const, date: '2027-03-05', title: '', author: '', private: false, data: { points: 3 } },
    { id: 'r6', studentId: 's1', type: 'reading' as const, date: '2027-03-12', title: '', author: '', private: false, data: {} },
  ],
  submissions: [
    { id: 'b1', studentId: 's1', kind: '독서록' as const, title: '가상 책', date: '2027-03-10' },
    { id: 'b2', studentId: 's1', kind: '독서록' as const, title: '가상 책', date: '2027-02-01' },
    { id: 'b3', studentId: 's1', kind: '포트폴리오' as const, title: '가상', date: '2027-03-11' },
  ],
};

test('지표: 손 계산과 같다 (수업 주 3, 계획 2 · 돌아보기 1, 할 일 3 / 5, 지각 1, 상점 2 · 벌점 1, 독서 2)', () => {
  const m = quarterMetrics(input as never, 's1', range, '2027-03-19', [], kpi);
  assert.deepEqual(m.weeks, ['2027-03-01', '2027-03-08', '2027-03-15']);
  assert.equal(m.planWeeks, 2);
  assert.equal(m.reflectWeeks, 1);
  assert.deepEqual(m.tasks, { done: 3, total: 5 });
  assert.deepEqual(m.tasksByWeek, [{ week: '2027-03-01', done: 2, total: 3 }, { week: '2027-03-08', done: 0, total: 0 }, { week: '2027-03-15', done: 1, total: 2 }]);
  assert.deepEqual(m.attendance, { absent: 0, late: 1, early: 0 });
  assert.deepEqual({ merit: m.merit, demerit: m.demerit }, { merit: 2, demerit: 1 });
  assert.equal(m.reading, 2);
  assert.deepEqual(m.kpis.map(k => [k.id, k.now, k.rate, k.byWeek]), [['k1', 9, 0.45, [2, null, 9]], ['k2', null, 0, [null, null, null]]]); // 기록 없는 KPI는 0
});

test('지표: 남의 기록 · 비공개 기록을 빼도(먼저 거른 입력) 값이 같다', () => {
  const mine = {
    studyPlans: input.studyPlans.filter(p => p.studentId === 's1'),
    attendance: Object.fromEntries(Object.entries(input.attendance).map(([d, v]) => [d, Object.fromEntries(Object.entries(v).filter(([k]) => k === 's1'))])),
    records: input.records.filter(r => r.studentId === 's1' && !r.private),
    submissions: input.submissions,
  };
  assert.deepEqual(quarterMetrics(mine as never, 's1', range, '2027-03-19', [], kpi), quarterMetrics(input as never, 's1', range, '2027-03-19', [], kpi));
});

test('지표: 방학 주는 수업 주에서 빠진다', () => {
  const cal = [{ id: 'v', start: '2027-03-08', end: '2027-03-12', title: '가상 방학', kind: '방학' }] as never;
  assert.deepEqual(quarterMetrics(input as never, 's1', range, '2027-03-19', cal, kpi).weeks, ['2027-03-01', '2027-03-15']);
});

test('지표: 출결은 수업 있는 날만 (주말 · 휴일에 찍힌 값은 세지 않는다)', () => {
  const att = { ...input.attendance, '2027-03-06': { s1: { status: '결석' as const } }, '2027-03-17': { s1: { status: '결석' as const } } }; // 03-06 토, 03-17 휴일
  const cal = [{ id: 'h', start: '2027-03-17', end: '2027-03-17', title: '가상 휴일', kind: '휴일' }] as never;
  assert.deepEqual(quarterMetrics({ ...input, attendance: att } as never, 's1', range, '2027-03-19', cal, kpi).attendance, { absent: 0, late: 1, early: 0 });
});

test('지표: KPI는 승인된 장만 (초안 · 돌려받음은 돌아보기에 안 뜬다)', () => {
  const h = (status: string) => ({ ...input, calendar: [], quarterKpis: [{ ...kpi, status }] }) as never;
  assert.equal(metricsFor(h('작성 중'), 's1', '2027-Q1', '2027-03-19').kpis.length, 0);
  assert.equal(metricsFor(h('돌려받음'), 's1', '2027-Q1', '2027-03-19').kpis.length, 0);
  assert.equal(metricsFor(h('승인'), 's1', '2027-Q1', '2027-03-19').kpis.length, 2);
});

// ───────── 쓰기 규칙 ─────────
const ctx = (p: Partial<SelfEvalCtx> = {}): SelfEvalCtx => ({ sid: 's1', period: '2027-Q1', now: 't', newId: 'n1', finalOpen: true, kpiItemIds: ['k1', 'k2'], young: false, ...p });

test('돌아보기: 끝 2주 전부터, 저장 = 쓰는 중, 제출 = submittedAt, 남의 KPI id는 버림', () => {
  assert.ok('error' in (upsertSelfEval([], { part: 'reflection', good: '가상' }, ctx({ finalOpen: false })) as object));
  let l = upsertSelfEval([], { part: 'reflection', good: '가상 잘한 것', kpiNotes: { k1: '가상 까닭', zz: '남의 것' } }, ctx()) as InterviewRequest[];
  assert.equal(l[0].draft, true);
  assert.equal(reflectionSubmitted(l[0]), false);
  assert.deepEqual(l[0].kpiNotes, { k1: '가상 까닭' });
  assert.ok('error' in (upsertSelfEval(l, { part: 'reflection', next: '가상', submit: true }, ctx()) as object)); // 잘한 것 · 어려웠던 것 둘 다 비면 제출 안 됨
  l = upsertSelfEval(l, { part: 'reflection', good: '가상 잘한 것', next: '가상 다음', submit: true }, ctx({ now: 't2' })) as InterviewRequest[];
  assert.equal(l.length, 1);
  assert.equal(l[0].draft, false);
  assert.equal(l[0].submittedAt, 't2');
  assert.ok(reflectionSubmitted(l[0]));
});

test('잠김: 돌아보기는 확정만, 묻고 싶은 것은 면담 완료만', () => {
  let l = upsertSelfEval([], { part: 'ask', ask: '가상 질문', wantDiagnosis: '영어' }, ctx({ finalOpen: false })) as InterviewRequest[]; // 묻고 싶은 것은 쿼터 내내
  assert.equal(l[0].ask, '가상 질문');
  l = l.map(r => ({ ...r, status: '면담 완료' as const }));
  assert.ok('error' in (upsertSelfEval(l, { part: 'ask', ask: '가상 더' }, ctx()) as object));
  l = upsertSelfEval(l, { part: 'reflection', good: '가상', submit: true }, ctx()) as InterviewRequest[]; // 면담 뒤에도 돌아보기는 된다
  assert.equal(l[0].good, '가상');
  assert.equal(l[0].ask, '가상 질문'); // 다른 무리는 그대로
  // 신청 취소(오더 X): 전에 낸 것이 있으면 둘 다 비워 저장할 수 있다, 처음부터 빈 것은 거절
  const fresh = upsertSelfEval([], { part: 'ask', ask: '가상', wantDiagnosis: '수학' }, ctx()) as InterviewRequest[];
  const cleared = upsertSelfEval(fresh, { part: 'ask', ask: '', wantDiagnosis: undefined }, ctx()) as InterviewRequest[];
  assert.ok(Array.isArray(cleared)); assert.equal(cleared[0].ask, ''); assert.equal(cleared[0].wantDiagnosis, undefined);
  assert.ok('error' in (upsertSelfEval([], { part: 'ask', ask: '' }, ctx()) as object));
  l = l.map(r => confirmReflection(r, '가상 교사', 't9'));
  assert.ok('error' in (upsertSelfEval(l, { part: 'reflection', good: '가상 고침' }, ctx()) as object));
  l = l.map(r => unconfirmReflection(r));
  assert.ok(!('error' in (upsertSelfEval(l, { part: 'reflection', good: '가상 고침' }, ctx()) as object)));
});

test('학생이 보낸 피드백 · 확정 · 대신 적기 표시는 버리고, 저학년은 다음 쿼터 · KPI별 칸을 무시', () => {
  const l = upsertSelfEval([], { part: 'reflection', good: '가상', next: '가상 다음', kpiNotes: { k1: '가상' }, feedback: '가짜', confirmedAt: 'x', writtenBy: 'x' } as never, ctx({ young: true })) as InterviewRequest[];
  assert.equal(l[0].feedback, undefined);
  assert.equal(l[0].confirmedAt, undefined);
  assert.equal(l[0].writtenBy, undefined);
  assert.equal(l[0].next, undefined);
  assert.equal(l[0].kpiNotes, undefined);
});

test('옛 자기 평가(draft · submittedAt 없음)는 제출된 돌아보기', () => {
  assert.ok(reflectionSubmitted({ good: '가상' } as InterviewRequest));
  assert.ok(!reflectionSubmitted({ ask: '가상' } as InterviewRequest));
});

test('교사: 피드백 저장 ≠ 확정, 대신 적기는 writtenBy · 제출됨', () => {
  const base = upsertSelfEval([], { part: 'reflection', good: '가상' }, ctx()) as InterviewRequest[];
  const f = saveFeedback(base[0], ' 가상 피드백 ', 't1', 't3');
  assert.equal(f.feedback, '가상 피드백');
  assert.equal(f.confirmedAt, undefined);
  const w = writeFor([], { good: '가상 받아 적음', hard: '' }, { sid: 's1', period: '2027-Q1', by: 't1', now: 't4', newId: 'w1' }) as InterviewRequest[];
  assert.equal(w[0].writtenBy, 't1');
  assert.ok(reflectionSubmitted(w[0]));
});

test('지난 쿼터: 이번 쿼터 전의 KPI 달성 · 발표 평가 · 돌아보기 · 피드백을 최근 것부터, KPI 없는 옛 자기 평가도', () => {
  const kpis = [
    { ...kpi, id: 'a', period: '2026-Q4', status: '확정', presentation: { grade: '충족', by: 't', at: '' }, items: [{ ...kpi.items[0], log: { '2026-12-01': 20 } }] },
    { ...kpi, id: 'b', period: '2027-Q1' },
  ] as QuarterKpi[];
  const reqs = [
    { id: 'q1', studentId: 's1', kind: '자기 평가', period: '2026-Q3', good: '가상 옛', hard: '', ask: '', createdAt: '', status: '면담 완료' },
    { id: 'q2', studentId: 's1', kind: '자기 평가', period: '2026-Q4', good: '가상', hard: '', ask: '', createdAt: '', status: '신청', feedback: '가상 피드백' },
    { id: 'q3', studentId: 's2', kind: '자기 평가', period: '2026-Q2', good: '남의 것', hard: '', ask: '', createdAt: '', status: '신청' },
  ] as InterviewRequest[];
  const p = pastQuarters(kpis, reqs, 's1', '2027-Q1');
  assert.deepEqual(p.map(x => [x.period, x.rate, x.grade, x.reflection?.good, x.reflection?.feedback]), [['2026-Q4', 1, '충족', '가상', '가상 피드백'], ['2026-Q3', null, undefined, '가상 옛', undefined]]);
});

// 오더 Q 5단계: 쿼터 돌아보기(학생 글 · 피드백)는 학부모 월간 일지 · 학습 진도 보고서 · AI로 가지 않는다
test('돌아보기 글은 월간 일지 · 진도 보고서 · AI가 읽지 않는다', async () => {
  const { readFileSync, readdirSync } = await import('node:fs');
  const files = ['lib/monthlyLog.ts', 'lib/ai.ts', 'components/ReportSheet.tsx',
    ...readdirSync('app/api/ai', { recursive: true }).filter(f => String(f).endsWith('.ts')).map(f => `app/api/ai/${f}`)];
  for (const f of files) {
    const src = readFileSync(f, 'utf8');
    for (const word of ['interviewRequests', 'kpiNotes', 'reflectionSubmitted', 'feedbackBy']) assert.ok(!src.includes(word), `${f}에 ${word}`);
  }
});

// manager Q 12:08: 학생 계획 탭 · 학생 돌아보기 · 교사 점검 창의 KPI "지금" 값과 달성은 같은 숫자 (최종 값을 저장한 직후에도)
test('KPI 숫자: 계획 탭 · 돌아보기 · 교사 점검 창이 같다 (최종 값 저장 직후)', () => {
  const today = '2027-03-22'; // 쿼터 끝 2주 안 (일정 없으면 1쿼터 = 1~3월, 월요일)
  const h0 = { ...input, calendar: [], quarterKpis: [kpi] } as never;
  const stale = metricsFor(h0, 's1', '2027-Q1', today); // 학생 화면을 불러올 때 서버가 만든 지표
  const w = kpiWindow([], '2027-Q1', today);
  const saved = studentKpi([kpi], { op: 'log', itemId: 'k2', week: '2027-03-22', value: 6 }, { sid: 's1', period: '2027-Q1', calling: false, now: 't', week: '2027-03-22', finalOpen: true, range: w } as never);
  assert.ok(Array.isArray(saved));
  const live = (saved as QuarterKpi[])[0];
  const plan = live.items.map(x => ({ now: currentOf(x), rate: achievement(x) ?? 0 }));            // 계획 탭 KPI 띠
  const student = withLiveKpi(stale, live, 's1').kpis.map(x => ({ now: x.now, rate: x.rate }));    // 학생 돌아보기
  const teacher = metricsFor({ ...input, calendar: [], quarterKpis: [live] } as never, 's1', '2027-Q1', today).kpis.map(x => ({ now: x.now, rate: x.rate })); // 교사 점검 창
  assert.deepEqual(student, plan);
  assert.deepEqual(teacher, plan);
  assert.equal(plan[1].now, 6); // 방금 저장한 최종 값
  assert.equal(stale.kpis[1].now, null); // 불러올 때 지표에는 없었다 — 그래서 학생 화면은 지금 장으로 다시 얹는다
  assert.deepEqual(kpiRows({ ...live, status: '작성 중' }, 's1', stale.weeks), []);
});

test('교사 창 돌아보기 닫는 길: 끝난 쿼터는 KPI 상태와 무관하게 "돌아보기만 확인", 진행 중이면 안내가 다르다', () => {
  const o = (status: QuarterKpi['status'] | undefined, ended: boolean, extra: Partial<{ sent: boolean; confirmed: boolean }> = {}) => ({ sent: true, confirmed: false, status, ended, ...extra });
  // 이번 쿼터: 진행 중 · 마감 제출 · 확정이면 없음 (확정은 발표 평가 때)
  assert.equal(reflectionOnlyConfirm(o('승인', false)), false);
  assert.equal(reflectionOnlyConfirm(o('마감 제출', false)), false);
  assert.equal(reflectionOnlyConfirm(o(undefined, false)), true);
  assert.equal(reflectionOnlyConfirm(o('검토 대기', false)), true);
  // 끝난 쿼터: 어느 상태든
  for (const st of [undefined, '작성 중', '돌려받음', '검토 대기', '승인', '마감 제출'] as const) assert.equal(reflectionOnlyConfirm(o(st, true)), true, String(st));
  // 안 냈거나 이미 확정이면 없음
  assert.equal(reflectionOnlyConfirm(o('승인', true, { sent: false })), false);
  assert.equal(reflectionOnlyConfirm(o('승인', true, { confirmed: true })), false);
  assert.equal(reflectionCloseHint(o('승인', true)), '쿼터가 끝났습니다. 대신 마감하고 발표 평가와 함께 확정하거나, 돌아보기만 확인할 수 있습니다.');
  assert.equal(reflectionCloseHint(o('승인', false)), '확정은 학생이 마감 제출한 뒤 발표 평가와 함께 합니다.');
  assert.equal(reflectionCloseHint(o(undefined, true)), null);
});

test('endedKpiNote: 끝난 쿼터의 승인 전 상태 넷은 한 묶음(검토 대기 포함), 그 밖 · 이번 쿼터는 없음', () => {
  assert.equal(endedKpiNote('검토 대기', true), '이 쿼터 KPI는 검토를 기다리다 끝났습니다.');
  assert.equal(endedKpiNote(undefined, true), '이 쿼터에는 KPI를 쓰지 않았습니다.');
  assert.equal(endedKpiNote('작성 중', true), '이 쿼터 KPI는 쓰는 중인 채 끝났습니다.');
  assert.equal(endedKpiNote('돌려받음', true), '이 쿼터 KPI는 돌려보낸 채 끝났습니다.');
  for (const st of ['승인', '마감 제출', '확정'] as const) assert.equal(endedKpiNote(st, true), null);
  assert.equal(endedKpiNote('검토 대기', false), null);
});
