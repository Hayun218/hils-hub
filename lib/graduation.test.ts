import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkChanges, gradStatus } from './graduation.ts';

// 가상 학생만 (실명 없음)
const stu = { id: 'g1', name: '가상학생', birthYear: 2009, classGroup: '콜링반', schoolLevel: '고등', status: '재학' } as any;
const set = { readingCount: 50, enMin: 'EN-B', mathMin: 'M-B', volunteerHours: 30 };
const hub = (subs: object[] = [], checks: object = {}) => ({
  students: [stu], submissions: subs, records: [], forms: [], gedExams: [], schoolRecords: [],
  gradChecks: { g1: checks }, gradSettings: { 초등: set, 중등: set, 고등: set },
}) as any;
const sub = (kind: string) => ({ id: kind, studentId: 'g1', kind, date: '2027-04-01', title: kind });

test('담임 확인 칸: 누르면 바뀔 때만 누를 수 있다 (고등 진로에 계획서만 있으면 자동 진행이라 못 누름)', () => {
  // 기록이 없으면 확인으로 미충족 → 충족
  assert.equal(checkChanges(hub(), stu, 'career'), true);
  // 진로 계획서만 있으면 자동 "진행", 확인해도 그대로
  const h = hub([sub('진로 계획서')]);
  assert.equal(gradStatus(h, stu).career.status, '진행');
  assert.equal(checkChanges(h, stu, 'career'), false);
  // 이미 확인해 둔 칸은 풀 수 있게
  assert.equal(checkChanges(hub([sub('진로 계획서')], { career: { done: true, date: '2027-04-21' } }), stu, 'career'), true);
  // 고등 발표: 포트폴리오만 있으면 자동 진행 → 확인이 충족으로 바꾸므로 누를 수 있다
  assert.equal(checkChanges(hub([sub('포트폴리오')]), stu, 'speech'), true);
  // 검정고시 이전 학력: 미충족 → 해당 없음
  assert.equal(checkChanges(hub(), stu, 'ged_exempt', 'ged'), true);
});
