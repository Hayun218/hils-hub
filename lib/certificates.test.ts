import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STUDENT_KINDS, certBody, defaultExpectedGrad, kindsFor } from './certificates.ts';

// 가상 학생만 (실명 없음)
const stu = (id: string, status: string, extra: object = {}) => ({ id, name: `가상${id}`, birthYear: 2009, classGroup: '콜링반', schoolLevel: '고등', status, admittedAt: '2024-03-04', ...extra });
const hub = (students: object[]) => ({ students, teachers: [], grades: [], schoolInfo: { name: '대안교육기관 HILS', address: '주소', phone: '', principal: '' } }) as any;

test('졸업예정증명서: 학생 종류에 있고 재학생에게만 낼 수 있다', () => {
  assert.ok(STUDENT_KINDS.includes('졸업예정증명서'));
  const h = hub([stu('a', '재학'), stu('b', '졸업', { statusDate: '2026-12-20' }), stu('c', '퇴교'), stu('d', '체험입학')]);
  assert.ok(kindsFor(h, { studentId: 'a' }).includes('졸업예정증명서'));
  for (const id of ['b', 'c', 'd']) assert.ok(!kindsFor(h, { studentId: id }).includes('졸업예정증명서'), id);
});

test('졸업예정증명서 내용: 졸업 예정일 칸 · 증명 문장 · 빈 칸 알림', () => {
  const h = hub([stu('a', '재학')]);
  const b = certBody(h, { kind: '졸업예정증명서', studentId: 'a', purpose: '대학 입학 전형 제출용', expectedGradDate: '2027-12-31' }, '2027-03-16');
  assert.equal(b.title, '졸업예정증명서');
  assert.deepEqual(b.rows.find(r => r[0] === '졸업예정일'), ['졸업예정일', '2027년 12월 31일']);
  assert.ok(b.rows.some(r => r[0] === '재학기간'));
  assert.equal(b.sentence, '위 학생은 본 기관 전 과정의 졸업예정자임을 증명합니다.');
  assert.deepEqual(b.missing, []);
  const noDate = certBody(h, { kind: '졸업예정증명서', studentId: 'a', purpose: 'x' }, '2027-03-16');
  assert.ok(noDate.missing.includes('졸업 예정일'));
});

test('졸업예정증명서: 졸업 · 퇴교한 학생이면 빈 칸 알림으로 막는다', () => {
  const h = hub([stu('b', '졸업', { statusDate: '2026-12-20' })]);
  const b = certBody(h, { kind: '졸업예정증명서', studentId: 'b', purpose: 'x', expectedGradDate: '2027-12-31' }, '2027-03-16');
  assert.ok(b.missing.some(m => m.startsWith('재학생만 발급')));
});

test('졸업 예정일 기본값은 그 학년도(달력 해) 말', () => {
  assert.equal(defaultExpectedGrad('2027-03-16'), '2027-12-31');
});

test('다른 증명서 문장은 그대로', () => {
  const h = hub([stu('a', '재학')]);
  assert.equal(certBody(h, { kind: '재학증명서', studentId: 'a', purpose: 'x' }, '2027-03-16').sentence, '위 학생은 본 기관에 재학하고 있음을 증명합니다.');
});
