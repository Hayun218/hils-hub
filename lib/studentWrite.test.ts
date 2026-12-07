// 학생 쓰기 규칙(app/api/me POST JSON)의 거절 · 허용 — 서버와 로컬 검수 미리보기가 같은 함수(studentWrite)를 쓴다 (manager 12:16: 옮기기만, 테스트 먼저)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyStudentWrite, WRITE_CONTEXT_KEYS_FOR, type StudentWriteBody } from './studentWrite.ts';
import type { HubState, QuarterKpi } from './types';

const st = (id: string, birthYear: number, classGroup: string) => ({ id, name: `가상${id}`, birthYear, classGroup, schoolLevel: classGroup === '콜링반' ? '고등' : '초등', status: '재학' });
const base = (): Partial<HubState> => ({
  calendar: [], grades: [], interviewRequests: [], certRequests: [], studyPlans: [], careerPlans: {}, quarterKpis: [],
  students: [st('s1', 2010, '콜링반'), st('s2', 2010, '콜링반'), st('y1', 2019, '어니스트반')] as never,
});
let n = 0;
const ctx = (sid = 's1', today = '2027-03-22') => ({ sid, name: '가상 학생', now: `${today}T09:00:00.000Z`, today, newId: (p: string) => `${p}-${++n}` });
// 서버처럼 그 요청이 읽는 키(WRITE_CONTEXT_KEYS_FOR)와 고치는 키만 남긴 저장소로 돌린다 → 규칙이 그 키만으로 충분한지도 함께 본다
const TARGET: Record<string, keyof HubState> = { interviewRequest: 'interviewRequests', selfEval: 'interviewRequests', kpi: 'quarterKpis', certRequest: 'certRequests', study: 'studyPlans', career: 'careerPlans' };
const run = (h: Partial<HubState>, b: StudentWriteBody, c = ctx()) => {
  const keys = [...(WRITE_CONTEXT_KEYS_FOR[b.action] || []), TARGET[b.action]].filter(Boolean) as (keyof HubState)[];
  return applyStudentWrite(Object.fromEntries(keys.map(k => [k, h[k]])) as Partial<HubState>, b, c);
};
const ok = (r: ReturnType<typeof run>) => { assert.ok(!('error' in r), 'error' in r ? r.error : ''); return (r as unknown as { value: never }).value; };
const kpi = (sid: string, status: string): QuarterKpi => ({ id: `kpi-${sid}-2027-Q1`, studentId: sid, period: '2027-Q1', status, history: [], updatedAt: 't',
  items: [{ id: 'k1', kind: '학업 결과', name: '가상 KPI', measure: 'm', unit: '쪽', start: 0, target: 10, log: {} }] } as never);

test('KPI: 본인 장만 고친다 (다른 학생 장은 그대로)', () => {
  const h = { ...base(), quarterKpis: [kpi('s1', '승인'), kpi('s2', '승인')] };
  const out = ok(run(h, { action: 'kpi', req: { op: 'log', itemId: 'k1', week: '2027-03-22', value: 3 } })) as QuarterKpi[];
  assert.equal(out.find(k => k.studentId === 's1')!.items[0].log['2027-03-22'], 3);
  assert.deepEqual(out.find(k => k.studentId === 's2'), h.quarterKpis[1]);
});
test('KPI: 마감 제출 뒤에는 값을 못 고친다 · 주는 서버의 오늘 기준(오지 않은 주 · 다른 쿼터 주는 거절, 지난 주는 받음)', () => {
  const log = (week: string, status = '승인') => run({ ...base(), quarterKpis: [kpi('s1', status)] }, { action: 'kpi', req: { op: 'log', itemId: 'k1', week, value: 3 } });
  assert.ok('error' in log('2027-03-22', '마감 제출'));
  assert.ok('error' in log('2027-03-29')); // 오늘(3/22) 뒤
  assert.ok('error' in log('2026-12-14')); // 지난 쿼터 (12/28 주는 1월에 걸쳐 이번 쿼터로 친다)
  ok(log('2027-03-08'));                  // 이번 쿼터 지난 주
});
test('없는 학생 · 알 수 없는 요청은 거절', () => {
  const r = run(base(), { action: 'kpi', req: { op: 'close' } }, ctx('nobody'));
  assert.ok('error' in r && r.status === 404);
  assert.ok('error' in run(base(), { action: 'removeAll' } as never));
});
test('자기 평가: 쿼터는 서버가 정한다 · 돌아보기는 쿼터 끝 2주 전부터 · 정기 면담 전 칸은 언제나', () => {
  const early = run(base(), { action: 'selfEval', req: { part: 'reflection', good: '가상', submit: true } }, ctx('s1', '2027-02-01'));
  assert.ok('error' in early);
  const ask = ok(run(base(), { action: 'selfEval', req: { part: 'ask', ask: '가상 질문', period: '1999-Q9' } as never }, ctx('s1', '2027-02-01'))) as { period: string; studentId: string }[];
  assert.equal(ask[0].period, '2027-Q1');
  assert.equal(ask[0].studentId, 's1');
  const late = ok(run(base(), { action: 'selfEval', req: { part: 'reflection', good: '가상', submit: true } }, ctx('s1', '2027-03-22'))) as { submittedAt?: string }[];
  assert.ok(late[0].submittedAt);
});
test('면담 신청: 기다리는 것 3개까지 · 본인 것만 센다', () => {
  let h = base();
  for (let i = 0; i < 3; i++) h = { ...h, interviewRequests: ok(run(h, { action: 'interviewRequest', request: { kind: '면담 신청', ask: `가상 ${i}` } })) };
  assert.ok('error' in run(h, { action: 'interviewRequest', request: { kind: '면담 신청', ask: '넷째' } }));
  ok(run(h, { action: 'interviewRequest', request: { kind: '면담 신청', ask: '다른 학생' } }, ctx('s2')));
});
test('증명서: 용도 · 제출처 필수, 같은 종류 대기 중이면 다시 못 함', () => {
  assert.ok('error' in run(base(), { action: 'certRequest', kind: '재학증명서', purpose: '', submitTo: '가상' }));
  const h = { ...base(), certRequests: ok(run(base(), { action: 'certRequest', kind: '재학증명서', purpose: '가상 용도', submitTo: '가상 제출처' })) };
  assert.equal((h.certRequests as { requestedBy: string }[])[0].requestedBy, '가상 학생 (학생)');
  assert.ok('error' in run(h, { action: 'certRequest', kind: '재학증명서', purpose: '가상 용도', submitTo: '가상 제출처' }));
});
test('주간 계획: 학생이 보낸 id · 피드백은 버리고 본인 · 그 주 계획을 고친다', () => {
  const h = { ...base(), studyPlans: [{ id: 'p2', studentId: 's2', week: '2027-03-22', items: [], goals: '남의 계획', reading: '', reflection: '', updatedAt: '' }] as never };
  const out = ok(run(h, { action: 'study', plan: { id: 'p2', studentId: 's2', week: '2027-03-22', items: [], goals: '내 계획', reading: '', reflection: '', feedback: '가짜 피드백', updatedAt: '' } as never })) as { id: string; studentId: string; goals: string; feedback?: string }[];
  assert.equal(out.find(p => p.id === 'p2')!.goals, '남의 계획');
  const mine = out.find(p => p.studentId === 's1')!;
  assert.equal(mine.goals, '내 계획');
  assert.equal(mine.feedback, undefined);
  assert.ok('error' in run(h, { action: 'study', plan: { week: 'x' } as never }));
});
test('진로 설계: 교사 피드백은 그대로 둔다', () => {
  const h = { ...base(), careerPlans: { s1: { studentId: 's1', feedback: [{ text: '가상 피드백' }] } } as never };
  const out = ok(run(h, { action: 'career', plan: { studentId: 's2', feedback: [], goals: [] } as never })) as Record<string, { studentId: string; feedback: unknown[] }>;
  assert.equal(out.s1.studentId, 's1');
  assert.equal(out.s1.feedback.length, 1);
  assert.equal(out.s2, undefined);
});
