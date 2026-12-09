// B-61 범위 추가: 주간 계획 작성 기간 · 잠금 · 주차별 보기 (개발자 12/9 "주간 계획 한번 적고 계속 바꿀 수 있는데..?
// 월요일까지만 수정 되거나 전 주 금요일까지…" → 매니저 제안 승인 "여기 카드에서 바로 이어서 작업하자"). 매니저만 고친다.
// 규칙: 그 주 계획은 전 주 금요일부터 쓸 수 있고 그 주 월요일 끝(월요일이 수업 없는 날이면 다음 수업일 끝)에 잠긴다.
// 잠긴 뒤: 할 일 체크 · 할 일 추가(added 표시)만, 처음 할 일 고치기 · 지우기는 안 됨. 돌아보기는 그 주 금요일 ~ 다음 주 월요일.
// 교사 「다시 열기」: reopenUntil 날짜 끝까지 다시 고칠 수 있다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { planWindow, mergeStudentPlan } from '../../../lib/studyPlan.ts';
import type { StudyPlan } from '../../../lib/types.ts';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const WEEK = '2027-04-19'; // 월요일
const none = () => false;

test('작성은 전 주 금요일부터, 그 주 월요일 끝에 잠긴다', () => {
  assert.equal(planWindow(WEEK, '2027-04-15', none).editable, false, '목요일에는 아직 못 씀');
  assert.equal(planWindow(WEEK, '2027-04-16', none).editable, true, '전 주 금요일부터 씀');
  assert.equal(planWindow(WEEK, '2027-04-19', none).editable, true, '월요일까지 씀');
  assert.equal(planWindow(WEEK, '2027-04-20', none).editable, false, '화요일부터 잠김');
});

test('월요일이 수업 없는 날이면 다음 수업일 끝까지 쓴다', () => {
  const holiday = (d: string) => d === '2027-04-19';
  assert.equal(planWindow(WEEK, '2027-04-20', holiday).editable, true);
  assert.equal(planWindow(WEEK, '2027-04-21', holiday).editable, false);
});

test('돌아보기는 그 주 금요일부터 다음 주 월요일까지', () => {
  assert.equal(planWindow(WEEK, '2027-04-22', none).reflect, false);
  assert.equal(planWindow(WEEK, '2027-04-23', none).reflect, true);
  assert.equal(planWindow(WEEK, '2027-04-26', none).reflect, true);
  assert.equal(planWindow(WEEK, '2027-04-27', none).reflect, false);
});

const base: StudyPlan = {
  id: 'p1', studentId: 's1', week: WEEK, goals: '', reading: '', reflection: '', updatedAt: '2027-04-19',
  items: [{ id: 'a', subject: '수학', book: '개념', amount: '1단원', done: false }],
} as StudyPlan;

test('잠긴 뒤: 체크는 되고, 처음 할 일 고치기 · 지우기는 되돌린다', () => {
  const next = { ...base, items: [{ id: 'a', subject: '영어', book: 'x', amount: '바꿈', done: true }] } as StudyPlan;
  const out = mergeStudentPlan(base, next, '2027-04-21', none);
  const a = out.items!.find(i => i.id === 'a')!;
  assert.equal(a.done, true, '체크는 반영');
  assert.equal(a.subject, '수학', '과목은 그대로');
  assert.equal(a.amount, '1단원', '분량은 그대로');
  const del = mergeStudentPlan(base, { ...base, items: [] } as StudyPlan, '2027-04-21', none);
  assert.ok(del.items!.some(i => i.id === 'a'), '지운 처음 할 일이 되살아남');
});

test('잠긴 뒤 새로 넣은 할 일은 added 표시로 남는다', () => {
  const next = { ...base, items: [...base.items!, { id: 'b', subject: '국어', book: '', amount: '독서', done: false }] } as StudyPlan;
  const out = mergeStudentPlan(base, next, '2027-04-21', none);
  const b = out.items!.find(i => i.id === 'b');
  assert.ok(b, '추가가 남음');
  assert.equal((b as { added?: boolean }).added, true);
});

test('작성 기간 안에서는 자유롭게 고치고 added 표시가 붙지 않는다', () => {
  const next = { ...base, items: [{ id: 'a', subject: '영어', book: 'x', amount: '바꿈', done: false }, { id: 'b', subject: '국어', book: '', amount: '', done: false }] } as StudyPlan;
  const out = mergeStudentPlan(base, next, '2027-04-19', none);
  assert.equal(out.items!.find(i => i.id === 'a')!.subject, '영어');
  assert.notEqual((out.items!.find(i => i.id === 'b') as { added?: boolean }).added, true);
});

test('교사 다시 열기(reopenUntil) 동안은 다시 고칠 수 있다', () => {
  const opened = { ...base, reopenUntil: '2027-04-22' } as StudyPlan;
  assert.equal(planWindow(WEEK, '2027-04-22', none, opened).editable, true);
  assert.equal(planWindow(WEEK, '2027-04-23', none, opened).editable, false);
});

// 서버 쓰기 규칙은 lib/studentWrite.ts 한 곳(route · 미리보기 공통, dev 12/9 보고로 매니저 고침)
test('저장 경로(학생 /api/me)가 서버에서 mergeStudentPlan을 거친다', () => {
  const files = ['app/api/me/route.ts', 'lib/studentView.ts', 'lib/studentWrite.ts'].filter(f => fs.existsSync(path.join(ROOT, f))).map(f => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
  assert.match(files.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, ''), /mergeStudentPlan\(/, '서버 저장에서 잠금 규칙을 거치지 않음');
});

test('타입과 스키마가 같이 바뀐다 (PlanItem.added · StudyPlan.reopenUntil ↔ supabase/schema.sql)', () => {
  const t = fs.readFileSync(path.join(ROOT, 'lib/types.ts'), 'utf8');
  assert.match(t, /added\?\s*:\s*boolean/);
  assert.match(t, /reopenUntil\?\s*:\s*string/);
  const sql = fs.readFileSync(path.join(ROOT, 'supabase/schema.sql'), 'utf8');
  assert.match(sql, /reopen_until/);
});
