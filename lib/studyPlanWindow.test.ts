// 주간 계획 작성 기간 · 잠금 (B-61 범위 추가): 서버 저장 경로(studentWrite)가 잠금 규칙을 거치는지, 줄 id가 유지되는지, 예전 데이터
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyStudentWrite } from './studentWrite.ts';
import { cleanItems, mergeStudentPlan, nextClassDay, planWindow } from './studyPlan.ts';
import type { HubState, StudyPlan } from './types';

const WEEK = '2027-04-19'; // 월요일
const none = () => false;
const ctx = (today: string) => ({ sid: 's1', name: '가상 학생', now: `${today}T09:00:00.000Z`, today, newId: (p: string) => `${p}-new` });
const saved: StudyPlan = { id: 'p1', studentId: 's1', week: WEEK, goals: '메모', reading: '책', reflection: '', feedback: '좋아요', updatedAt: 't',
  items: [{ id: 'a', subject: '수학', book: '개념', amount: '1단원', done: false }] };
const hub = (cal: HubState['calendar'] = []): Partial<HubState> => ({ calendar: cal, studyPlans: [saved] });
const send = (h: Partial<HubState>, plan: Partial<StudyPlan>, today: string) => {
  const r = applyStudentWrite(h, { action: 'study', plan: { ...saved, ...plan } as StudyPlan }, ctx(today));
  if ('error' in r) return r;
  return (r.value as StudyPlan[]).find(p => p.week === WEEK)!;
};

test('cleanItems: 학생이 보낸 줄 id를 유지하고, 겹치거나 모양이 틀리면 새로 붙인다', () => {
  const out = cleanItems([{ id: 'a', subject: '수학' }, { id: 'a', subject: '영어' }, { id: '<x>', subject: '국어' }, { subject: '과학', added: true }]);
  assert.equal(out[0].id, 'a');
  assert.equal(new Set(out.map(i => i.id)).size, 4);
  assert.ok(out.every(i => !('added' in i)), 'added는 서버가 정한다');
});

test('서버 저장: 잠긴 뒤(화) 과목 고치기는 되돌리고 체크 · 추가만 받는다, 피드백 · 메모는 그대로', () => {
  const r = send(hub(), { goals: '바꿈', items: [{ id: 'a', subject: '영어', book: '', amount: '', done: true }, { id: 'b', subject: '국어', book: '', amount: '독서', done: false }] }, '2027-04-20') as StudyPlan;
  assert.equal(r.items![0].subject, '수학');
  assert.equal(r.items![0].done, true);
  assert.equal(r.items![1].added, true);
  assert.equal(r.goals, '메모');
  assert.equal(r.feedback, '좋아요');
});

test('서버 저장: 학사일정 휴일 월요일이면 화요일까지 고친다', () => {
  const cal = [{ id: 'h', title: '가상 휴일', start: WEEK, kind: '휴일' }] as HubState['calendar'];
  const r = send(hub(cal), { items: [{ id: 'a', subject: '영어', book: '', amount: '', done: false }] }, '2027-04-20') as StudyPlan;
  assert.equal(r.items![0].subject, '영어');
});

test('서버 저장: 학생이 reopenUntil을 보내도 버린다, 아직 열리지 않은 주는 거절', () => {
  const r = send(hub(), { reopenUntil: '2027-12-31', items: [{ id: 'a', subject: '영어', book: '', amount: '', done: false }] }, '2027-04-21') as StudyPlan;
  assert.equal(r.reopenUntil, undefined);
  assert.equal(r.items![0].subject, '수학');
  assert.ok('error' in (send(hub(), {}, '2027-04-15') as object), '전 주 목요일에는 아직 못 씀');
});

test('돌아보기는 금요일부터 받고, 잠긴 화요일에 보낸 돌아보기는 버린다', () => {
  assert.equal((send(hub(), { reflection: '화요일 글' }, '2027-04-20') as StudyPlan).reflection, '');
  assert.equal((send(hub(), { reflection: '금요일 글' }, '2027-04-23') as StudyPlan).reflection, '금요일 글');
});

test('예전 계획(items 없음)도 잠금 규칙에서 깨지지 않는다', () => {
  const old = { ...saved, items: undefined } as StudyPlan;
  const out = mergeStudentPlan(old, { ...old, items: [{ id: 'x', subject: '국어', book: '', amount: '', done: false }] }, '2027-04-21', none);
  assert.deepEqual(out.items!.map(i => [i.id, i.added]), [['x', true]]);
});

test('다시 열기 기본 날짜: 다음 수업일 (주말 건너뜀)', () => {
  const weekend = (d: string) => [0, 6].includes(new Date(`${d}T00:00:00`).getDay());
  assert.equal(nextClassDay('2027-04-24', weekend), '2027-04-26');
  assert.equal(planWindow(WEEK, '2027-04-26', weekend, { reopenUntil: '2027-04-26' }).reopened, true);
});

test('예전 계획(줄 id 없음): 잠긴 뒤에도 처음 할 일이 위치로 맞춰져 사라지거나 늘지 않는다', () => {
  const old = { ...saved, items: [{ subject: '수학', book: '', amount: '1단원', done: false } as never] } as StudyPlan;
  const out = mergeStudentPlan(old, { ...old, items: [{ id: 'pi1', subject: '수학', book: '', amount: '1단원', done: true }] }, '2027-04-21', none);
  assert.equal(out.items!.length, 1);
  assert.equal(out.items![0].done, true);
  assert.equal(out.items![0].added, undefined);
});
