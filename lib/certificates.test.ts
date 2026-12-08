import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STUDENT_KINDS, certBody, defaultExpectedGrad, issueDateOf, kindsFor } from './certificates.ts';

// 가상 학생만 (실명 없음)
const stu = (id: string, status: string, extra: object = {}) => ({ id, name: `가상${id}`, birthYear: 2009, classGroup: '콜링반', schoolLevel: '고등', status, admittedAt: '2024-03-04', ...extra });
const hub = (students: object[]) => ({ students, teachers: [], grades: [], schoolInfo: { name: '대안교육기관 HILS', address: '주소', phone: '', principal: '' } }) as any;

test('졸업예정증명서: 학생 종류에 있고 재학 중인 콜링반(고등)에게만 낼 수 있다', () => {
  assert.ok(STUDENT_KINDS.includes('졸업예정증명서'));
  const h = hub([stu('a', '재학'), stu('b', '졸업', { statusDate: '2026-12-20' }), stu('c', '퇴교'), stu('d', '체험입학'),
    stu('e', '재학', { classGroup: '어니스트반', schoolLevel: '초등', birthYear: 2019 }), stu('f', '재학', { classGroup: '드림반', schoolLevel: '중등', birthYear: 2013 })]);
  assert.ok(kindsFor(h, { studentId: 'a' }).includes('졸업예정증명서'));
  for (const id of ['b', 'c', 'd', 'e', 'f']) assert.ok(!kindsFor(h, { studentId: id }).includes('졸업예정증명서'), id);
  // 신청 · 발급 화면이 다른 반 학생에게 억지로 만들어도 막힘 알림
  const b = certBody(h, { kind: '졸업예정증명서', studentId: 'e', purpose: 'x', expectedGradDate: '2027-12-31' }, '2027-03-16');
  assert.ok(b.blocked?.some(m => m.startsWith('고등 과정(콜링반)만')));
});

test('졸업예정증명서 내용: 졸업 예정일 칸 · 증명 문장 · 빈 칸 알림', () => {
  const h = hub([stu('a', '재학')]);
  const b = certBody(h, { kind: '졸업예정증명서', studentId: 'a', purpose: '대학 입학 전형 제출용', expectedGradDate: '2027-12-31' }, '2027-03-16');
  assert.equal(b.title, '졸업예정증명서');
  assert.deepEqual(b.rows.find(r => r[0] === '졸업예정일'), ['졸업예정일', '2027년 12월 31일']);
  assert.ok(b.rows.some(r => r[0] === '재학기간'));
  assert.equal(b.sentence, '위 사람은 2027년 12월 31일 본 기관 전 과정 졸업예정자임을 증명합니다.');
  assert.deepEqual(b.missing, []);
  const noDate = certBody(h, { kind: '졸업예정증명서', studentId: 'a', purpose: 'x' }, '2027-03-16');
  assert.ok(noDate.missing.includes('졸업 예정일'));
});

test('졸업예정증명서: 졸업 · 퇴교한 학생이면 빈 칸 알림으로 막는다', () => {
  const h = hub([stu('b', '졸업', { statusDate: '2026-12-20' })]);
  const b = certBody(h, { kind: '졸업예정증명서', studentId: 'b', purpose: 'x', expectedGradDate: '2027-12-31' }, '2027-03-16');
  assert.ok(b.blocked?.some(m => m.startsWith('재학생만 발급')));
  assert.ok(!b.missing.some(m => m.startsWith('재학생만')), '막힌 이유는 빈 칸 목록에 섞지 않는다');
});

test('졸업 예정일: 지난 날짜면 막힘 알림', () => {
  const h = hub([stu('a', '재학')]);
  const b = certBody(h, { kind: '졸업예정증명서', studentId: 'a', purpose: 'x', expectedGradDate: '2020-01-01' }, '2027-03-16');
  assert.ok(b.blocked?.includes('졸업 예정일이 지난 날짜'));
  assert.ok(!b.missing.includes('졸업 예정일이 지난 날짜'));
});

test('졸업 예정일 기본값: 학사일정 4쿼터 끝, 일정이 없으면 12월 말, 이미 지났으면 다음 해', () => {
  assert.equal(defaultExpectedGrad('2027-03-16'), '2027-12-31');
  const cal = [{ id: '1', start: '2027-09-13', title: '4쿼터 개학', kind: '학사' }, { id: '2', start: '2027-12-17', end: '2028-01-05', title: '4쿼터 방학', kind: '방학' }] as any;
  assert.equal(defaultExpectedGrad('2027-03-16', cal), '2027-12-16');
  assert.equal(defaultExpectedGrad('2027-12-20', cal), '2028-12-31');
});

test('다른 증명서 문장은 그대로', () => {
  const h = hub([stu('a', '재학')]);
  assert.equal(certBody(h, { kind: '재학증명서', studentId: 'a', purpose: 'x' }, '2027-03-16').sentence, '위 학생은 본 기관에 재학하고 있음을 증명합니다.');
});

test('이직 예정: 예정일까지는 재직증명서 · 재직 문장, 지나면 퇴직처럼 경력증명서 · 근무하였음 · 근무기간 끝 = 예정일', () => {
  const t = { id: 'tx', name: '가상 교사', subjects: [], areas: [], employStatus: '이직 예정', hireDate: '2024-03-01', leaveDate: '2026-12-18' };
  const hub = { teachers: [t], students: [], schoolInfo: { name: '가상 학교', address: '가상 주소', phone: '', principal: '' } } as never;
  const before = certBody(hub, { kind: '재직증명서', teacherId: 'tx', purpose: '제출용' }, '2026-12-18');
  assert.match(before.sentence, /재직하고 있음을/);
  assert.match(String(before.rows[2][1]), /현재/);
  const after = certBody(hub, { kind: '경력증명서', teacherId: 'tx', purpose: '제출용' }, '2026-12-19');
  assert.match(after.sentence, /근무하였음을/);
  assert.match(String(after.rows[2][1]), /2026년 12월 18일/);
  const past = { teachers: [{ ...t, leaveDate: '2026-01-01' }], students: [] } as never;
  assert.deepEqual(kindsFor(past, { teacherId: 'tx' }), ['경력증명서']);
  assert.deepEqual(kindsFor({ teachers: [{ ...t, leaveDate: undefined }], students: [] } as never, { teacherId: 'tx' }), ['재직증명서', '경력증명서']);
});

// ───────── 오더 C: 학생 신청 제한 · 반려 사유 · 승인 권한 ─────────
import { PENDING_MAX, canDecide, checkStudentRequest, rejectRequest, studentRequestBlock } from './certificates.ts';
import type { CertRequest } from './types';

const req = (p: Partial<CertRequest>): CertRequest => ({ id: 'r' + Math.random(), kind: '재학증명서', studentId: 's1', purpose: '가상 용도', submitTo: '가상 기관', requestedBy: '가상 학생', requestedAt: '2027-03-16T00:00:00Z', status: '신청', ...p });

test('신청 제한: 같은 종류 대기 중이면 막고, 대기 3건이면 막고, 반려 · 발급 뒤에는 다시 된다', () => {
  assert.equal(studentRequestBlock([], 's1', '재학증명서'), null);
  assert.match(studentRequestBlock([req({})], 's1', '재학증명서')!, /이미 신청한 재학증명서가 승인을 기다리고/);
  assert.equal(studentRequestBlock([req({})], 's2', '재학증명서'), null); // 다른 학생은 따로
  assert.equal(studentRequestBlock([req({ status: '반려', note: '가상 사유' })], 's1', '재학증명서'), null);
  assert.equal(studentRequestBlock([req({ status: '발급' })], 's1', '재학증명서'), null);
  const three = [req({ kind: '재학증명서' }), req({ kind: '성적증명서' }), req({ kind: '수료증명서' })];
  assert.equal(PENDING_MAX, 3);
  assert.match(studentRequestBlock(three, 's1', '졸업증명서')!, /3건/);
  assert.equal(studentRequestBlock(three.slice(0, 2), 's1', '졸업증명서'), null);
});

test('학생 신청 확인: 용도 · 제출처 필수', () => {
  assert.equal(checkStudentRequest([], 's1', '재학증명서', ' ', '가상 기관'), '용도를 적어 주세요');
  assert.equal(checkStudentRequest([], 's1', '재학증명서', '가상 용도', '  '), '제출처를 적어 주세요');
  assert.equal(checkStudentRequest([], 's1', '재학증명서', '가상 용도', '가상 기관'), null);
});

test('반려는 사유 필수, 누가 언제 남김, 처리된 신청은 다시 못 바꿈', () => {
  assert.deepEqual(rejectRequest(req({}), '   ', '가상 교사', 't'), { error: '반려 사유를 적어 주세요' });
  const r = rejectRequest(req({}), ' 가상 사유 ', '가상 교사', '2027-03-16T01:00:00Z');
  assert.ok(!('error' in r));
  assert.equal((r as CertRequest).status, '반려');
  assert.equal((r as CertRequest).note, '가상 사유');
  assert.equal((r as CertRequest).decidedBy, '가상 교사');
  assert.deepEqual(rejectRequest(req({ status: '발급' }), '가상 사유', 'x', 't'), { error: '이미 처리된 신청입니다' });
});

test('승인 · 반려 권한: 학생 신청은 교직원 누구나, 교직원 증명서 신청은 관리자만', () => {
  assert.equal(canDecide({ studentId: 's1' }, { role: 'staff', admin: false }), true);
  assert.equal(canDecide({ studentId: 's1' }, { role: 'student', admin: false }), false);
  assert.equal(canDecide({ teacherId: 't1' }, { role: 'staff', admin: false }), false);
  assert.equal(canDecide({ teacherId: 't1' }, { role: 'staff', admin: true }), true);
});

test('성적증명서: 그 학년도 성적이 0건이면 발급을 막고, 있으면 막지 않는다', () => {
  const h = hub([stu('a', '재학')]);
  const empty = certBody(h, { kind: '성적증명서', studentId: 'a', purpose: 'x', year: 2027 }, '2027-03-16');
  assert.equal(empty.blocked?.length, 1);
  assert.match(empty.blocked![0], /2027학년도 성적이 없습니다/);
  h.grades = [{ id: 'g1', subject: '가상 과목', kind: '단원평가', title: '가상 1단원', date: '2027-03-10', columns: ['점수'], scores: { a: { 점수: '90' } } }];
  const ok = certBody(h, { kind: '성적증명서', studentId: 'a', purpose: 'x', year: 2027 }, '2027-03-16');
  assert.deepEqual(ok.blocked, []);
  assert.equal(ok.table?.body.length, 1);
});

test('학생 신청: 빠진 칸은 한 번에 전부, 성적 0건 학년도의 성적증명서는 신청 단계에서 막는다', async () => {
  const { missingFields, studentGradeBlock } = await import('./certificates.ts');
  assert.deepEqual(missingFields({ kind: '재학증명서' }).map(x => x.field), ['purpose', 'submitTo']);
  assert.deepEqual(missingFields({ kind: '재학증명서', purpose: 'x', submitTo: 'y' }), []);
  assert.match(studentGradeBlock('성적증명서', [], 2027)!, /2027학년도 성적이 없어/);
  assert.equal(studentGradeBlock('성적증명서', [{ date: '2027-03-10' }], 2027), null);
  assert.equal(studentGradeBlock('재학증명서', [], 2027), null);
});

test('증명서 대상 표: 체험입학 · 문의는 어느 학생 증명서도 아님, 재학증명서는 재학만', () => {
  const h = hub([stu('a', '재학'), stu('b', '졸업', { statusDate: '2026-12-20' }), stu('c', '퇴교'), stu('d', '체험입학'), stu('g', '문의')]);
  assert.deepEqual(kindsFor(h, { studentId: 'd' }), []);
  assert.deepEqual(kindsFor(h, { studentId: 'g' }), []);
  assert.deepEqual(kindsFor(h, { studentId: 'b' }), ['졸업증명서', '성적증명서']);
  assert.deepEqual(kindsFor(h, { studentId: 'c' }), ['성적증명서']);
  assert.ok(kindsFor(h, { studentId: 'a' }).includes('재학증명서'));
  // 신청 경로로 억지로 만들어도 막힘
  const b = certBody(h, { kind: '재학증명서', studentId: 'd', purpose: 'x' }, '2027-04-21');
  assert.ok(b.blocked?.some(m => m.startsWith('재학증명서는 재학 학생만')));
});

test('증명서 발급일: 올해 1월 1일 ~ 오늘만, 앞날 · 다른 해 · 빈 값은 오늘 (번호의 해는 오늘의 해)', () => {
  const today = '2027-04-21';
  assert.equal(issueDateOf(undefined, today), today);
  assert.equal(issueDateOf('', today), today);
  assert.equal(issueDateOf('2027-04-20', today), '2027-04-20');
  assert.equal(issueDateOf('2027-01-01', today), '2027-01-01');
  assert.equal(issueDateOf('2027-04-22', today), today); // 앞날
  assert.equal(issueDateOf('2026-12-31', today), today); // 다른 해
  assert.equal(issueDateOf('2027-4-1', today), today);   // 꼴이 다름
});

test('certBody: 직위가 비고 역할이 목사면 직위 칸에 "목사님", 손으로 적은 직위는 그대로', () => {
  const t = { id: 'tp', name: '가상 교직원', subjects: [], areas: [], role: '목사', hireDate: '2020-03-01', birthDate: '1970-01-01', duties: '신앙교육' };
  const pos = (teacher: object) => certBody({ teachers: [teacher], students: [], schoolInfo: { name: '가상 학교', address: '가상 주소', phone: '', principal: '' } } as never, { kind: '재직증명서', teacherId: 'tp', purpose: '제출용' }, '2026-12-08').rows[1][3];
  assert.equal(pos(t), '목사님');
  assert.equal(pos({ ...t, position: '담임목사' }), '담임목사');
});
