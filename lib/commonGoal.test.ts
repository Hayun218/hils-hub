// 쿼터 공통 목표 (B-63) 완료 기준 보강: 요약 글자 · 목록 칸 · 한 벌 저장 · 교사 등록 판정 · 학생 언어 저장 · 미작성 경계.
// 이름은 가상.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allMet, commonGoalsFor, countRangeOf, commonProgress, goalProblem, goalSummary, goalsForStudent, progressShort, readDoneDate, upsertGoalSet, DEFAULT_COMMON_GOALS } from './commonGoal.ts';
import { applyStudentWrite } from './studentWrite.ts';
import { planMissing } from './studyPlan.ts';
import type { CalendarEvent, CommonGoalSet, Submission } from './types';
import { setQuarterStarts } from './rules.ts';

const Q2 = { start: '2027-04-01', end: '2027-06-30' };
const log = (id: string, title: string, extra: Partial<Submission> = {}): Submission => ({ id, studentId: 's1', kind: '독서록', title, date: '2027-04-01', ...extra });

test('요약 한 줄: 「독서 국문 3 · 영문 2」, 목록 칸: 「국 2/3 · 영 1/2」', () => {
  assert.equal(goalSummary(DEFAULT_COMMON_GOALS), '독서 국문 3 · 영문 2');
  const p = commonProgress([log('a', '어린 왕자', { doneAt: '2027-04-02' }), log('b', '모모', { doneAt: '2027-04-03' }), log('c', 'Wonder', { doneAt: '2027-04-04' })], 's1', Q2, DEFAULT_COMMON_GOALS);
  assert.equal(progressShort(p), '국 2/3 · 영 1/2');
  assert.equal(allMet(p), false);
});

test('다 채우면 allMet, 목표가 없으면 아님', () => {
  const subs = ['가', '나', '다'].map((t, i) => log(`k${i}`, `가상 책 ${t}`, { doneAt: '2027-04-05' }))
    .concat(['Alpha', 'Beta'].map((t, i) => log(`e${i}`, t, { doneAt: '2027-05-05' })));
  assert.equal(allMet(commonProgress(subs, 's1', Q2, DEFAULT_COMMON_GOALS)), true);
  assert.equal(allMet([]), false);
});

test('교사 등록 판정: by가 비어 있는 예전 자료는 완료 표시가 있어야 센다', () => {
  assert.equal(readDoneDate({ by: 'teacher', date: '2027-04-15', fileId: 'f1' }), '2027-04-15', '교사가 올린 종이 독서록(파일)');
  assert.equal(readDoneDate({ by: 'teacher', date: '2027-04-15', url: 'https://example.com/x' }), '2027-04-15', '교사가 올린 링크');
  assert.equal(readDoneDate({ by: 'teacher', date: '2027-04-15' }), undefined, '파일 · 링크 없으면 아님');
  assert.equal(readDoneDate({ by: 'teacher', date: '2027-04-15', fileId: 'f1', content: { title: '가상 책' } }), undefined, '웹 서식 독서록은 읽기 완료 표시만');
  assert.equal(readDoneDate({ by: 'teacher', date: '2027-04-15', chapters: [{ id: 'c', name: '1장', date: '', text: '가' }] }), undefined);
  assert.equal(readDoneDate({ by: 'teacher', date: '2027-04-15', content: { title: '가상 책' }, doneAt: '2027-04-20' }), '2027-04-20');
  assert.equal(readDoneDate({ date: '2027-04-15', fileId: 'f1' }), undefined, 'by 없는 예전 자료');
  assert.equal(readDoneDate({ by: 'student', date: '2027-04-15', doneAt: '2027-04-20' }), '2027-04-20');
});

test('그 쿼터 한 벌만 바꾼다 · 다른 쿼터 벌은 그대로', () => {
  const sets: CommonGoalSet[] = [{ period: '2027-Q1', items: [{ id: 'g1', name: '독서 국문', lang: '국문', target: 4 }] }];
  const next = upsertGoalSet(sets, { period: '2027-Q2', items: [{ id: 'g2', name: '독서 국문', lang: '국문', target: 5 }] });
  assert.equal(next.length, 2);
  assert.equal(commonGoalsFor(next, '2027-Q1')[0].target, 4);
  assert.equal(commonGoalsFor(next, '2027-Q4')[0].target, 5, '새로 정하기 전까지 이어진다');
  const again = upsertGoalSet(next, { period: '2027-Q2', items: [] });
  assert.equal(again.length, 2);
  assert.deepEqual(commonGoalsFor(again, '2027-Q3'), [], '모두 지우면 공통 목표 없음');
});

test('대상 반이 비면 전체, 반이 없는 학생은 반 지정 목표를 받지 않는다', () => {
  const sets: CommonGoalSet[] = [{ period: '2027-Q2', items: [{ id: 'g', name: '발표', target: 1, classes: ['드림반'] }] }];
  assert.equal(goalsForStudent(sets, '2027-Q2', undefined).length, 0);
  assert.equal(goalsForStudent(undefined, '2027-Q2', '어니스트반').length, 2, '기본값은 모든 반');
});

test('교사 저장 검사: 이름 · 1 이상 정수', () => {
  assert.equal(goalProblem([{ id: 'a', name: ' ', target: 3 }]), '항목 이름을 적어 주세요.');
  assert.equal(goalProblem([{ id: 'a', name: '독서', target: 0 }]), '목표 수는 1 이상의 숫자로 적어 주세요.');
  assert.equal(goalProblem([{ id: 'a', name: '독서', target: NaN }]), '목표 수는 1 이상의 숫자로 적어 주세요.');
  assert.equal(goalProblem([{ id: 'a', name: '독서', target: 2 }]), null);
});

test('학생 독서록 언어: 국문 · 영문만 저장, 다른 값 · 없음은 이전 값 그대로', () => {
  const c = { sid: 's1', name: '가상 학생', now: '2027-04-05T09:00:00.000Z', today: '2027-04-05', newId: (p: string) => `${p}-1` };
  const mine = log('sub-abcd1', 'Wonder', { by: 'student' });
  const save = (lang: unknown, cur: Submission[]) => {
    const r = applyStudentWrite({ submissions: cur }, { action: 'readingLog', log: { id: 'sub-abcd1', content: { title: 'Wonder' }, lang } }, c);
    assert.ok(!('error' in r));
    return (r as { value: Submission[] }).value;
  };
  const a = save('국문', [mine]);
  assert.equal(a[0].lang, '국문');
  assert.equal(save('일본어', a)[0].lang, '국문');
  assert.equal(save(undefined, a)[0].lang, '국문');
  assert.equal(save(undefined, [mine])[0].lang, undefined, '고르지 않으면 저장하지 않고 제목으로 판정');
});

test('주간 계획 미작성: 월요일이 수업 없는 날이면 다음 수업일(화)부터, 금요일부터는 다음 주를 기다린다', () => {
  const students = [{ id: 's1', status: '재학' }];
  const holidayMon = (d: string) => d === '2027-04-05' || [0, 6].includes(new Date(`${d}T00:00:00`).getDay());
  assert.deepEqual(planMissing([], students, '2027-04-05', holidayMon), [], '잠금 날 전');
  assert.deepEqual(planMissing([], students, '2027-04-06', holidayMon), ['s1']);
  assert.deepEqual(planMissing([], students, '2027-04-08', () => false), ['s1'], '목요일까지');
  assert.deepEqual(planMissing([], students, '2027-04-09', () => false), [], '금요일은 다음 주 작성 기간');
});

test('집계 기간: 방학 중 완료는 다음 쿼터 (개발자 결정 12/10)', () => {
  const ev = (start: string, title: string) => ({ id: title, start, title, kind: '학사' }) as unknown as CalendarEvent;
  const cal = [
    ev('2026-10-12', '4쿼터 개학'), ev('2026-12-18', '4쿼터 방학'),
    ev('2027-01-04', '1쿼터 개학'), ev('2027-03-26', '1쿼터 방학'),
    ev('2027-04-19', '2쿼터 개학'), ev('2027-06-25', '2쿼터 방학'),
    ev('2027-08-30', '3쿼터 개학'), ev('2027-11-12', '3쿼터 방학'),
  ];
  setQuarterStarts(cal);
  const q2 = countRangeOf('2027-Q2', cal);
  assert.deepEqual(q2, { start: '2027-03-26', end: '2027-06-24' });
  const q3 = countRangeOf('2027-Q3', cal);
  assert.equal(q3.start, '2027-06-25', '2쿼터 방학 첫날부터 3쿼터');
  assert.equal(countRangeOf('2027-Q1', cal).start, '2026-12-18', '1쿼터는 지난해 4쿼터 수업 끝 다음 날부터');
  const p = (d: string, range: { start: string; end: string }) => commonProgress([log('x', '가상 책', { doneAt: d })], 's1', range, DEFAULT_COMMON_GOALS)[0].done;
  assert.equal(p('2027-04-10', q2), 1, '2쿼터 개학 전 방학');
  assert.equal(p('2027-06-24', q2), 1, '2쿼터 수업 마지막 날');
  assert.equal(p('2027-06-25', q2), 0, '그 다음 방학 첫날은 2쿼터 아님');
  assert.equal(p('2027-06-25', q3), 1, '→ 3쿼터');
  setQuarterStarts([]);
  assert.deepEqual(countRangeOf('2027-Q2', []), { start: '2027-04-01', end: '2027-06-30' }, '학사일정이 없으면 월 기준');
});

test('공통 목표 수정: 관리자 · 학교장 · 교사만 (개발자 결정 12/10)', async () => {
  const { canEditCommonGoals } = await import('./permissions.ts');
  const acc = (staffRole: string | undefined, permissions: string[] = [], status = '승인', role?: string) => ({ status, permissions, staffRole, role }) as never;
  assert.equal(canEditCommonGoals(acc('관리자')), true);
  assert.equal(canEditCommonGoals(acc('학교장')), true);
  assert.equal(canEditCommonGoals(acc('교사')), true);
  assert.equal(canEditCommonGoals(acc('파트 교사', ['students'])), false);
  assert.equal(canEditCommonGoals(acc('보조 직원', ['students'])), false);
  assert.equal(canEditCommonGoals(acc(undefined, ['students'])), false, '역할 미정');
  assert.equal(canEditCommonGoals(acc(undefined, ['admin'])), true, '로컬 목업 관리자(관리자 표시)');
  assert.equal(canEditCommonGoals(acc('교사', [], '대기')), false, '승인 전');
  assert.equal(canEditCommonGoals(acc(undefined, [], '승인', 'student')), false, '학생 계정');
  assert.equal(canEditCommonGoals(null), false);
});
