import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canRemoveTeacher, effectiveStatus, isRetired, isLeaving, pickable, optionLabel, statusLabel, remaining, leaveTodos, roleLabel } from './staff.ts';
import type { HubState } from './types';
import type { Teacher } from './types';

const T = (o: Partial<Teacher>): Teacher => ({ id: 't1', name: '가상 교사', subjects: [], areas: [], ...o });

test('effectiveStatus: 예정일 전날 · 당일은 이직 예정, 다음 날부터 퇴직, 날짜 없으면 계속 이직 예정', () => {
  const t = T({ employStatus: '이직 예정', leaveDate: '2026-12-18' });
  assert.equal(effectiveStatus(t, '2026-12-17'), '이직 예정');
  assert.equal(effectiveStatus(t, '2026-12-18'), '이직 예정');
  assert.equal(effectiveStatus(t, '2026-12-19'), '퇴직');
  assert.equal(effectiveStatus(T({ employStatus: '이직 예정' }), '2030-01-01'), '이직 예정');
  assert.equal(effectiveStatus(T({}), '2026-12-19'), '재직');
  assert.equal(effectiveStatus(T({ leaving: true }), '2026-12-19'), '이직 예정'); // 예전 표시(leaving)도 같은 뜻
  assert.equal(effectiveStatus(T({ employStatus: '퇴직', leaveDate: '2026-11-30' }), '2026-12-01'), '퇴직');
  assert.equal(effectiveStatus(T({ employStatus: '휴직' }), '2026-12-01'), '휴직');
});

test('고르는 목록: 퇴직(예정일 지난 이직 예정 포함)은 빠지고, 이미 고른 사람은 남는다', () => {
  const ts = [T({ id: 'a' }), T({ id: 'b', employStatus: '이직 예정' }), T({ id: 'c', employStatus: '퇴직' }), T({ id: 'd', employStatus: '이직 예정', leaveDate: '2026-12-18' }), T({ id: 'e', employStatus: '휴직' })];
  assert.deepEqual(pickable(ts, '2026-12-19').map(t => t.id), ['a', 'b', 'e']);
  assert.deepEqual(pickable(ts, '2026-12-18').map(t => t.id), ['a', 'b', 'd', 'e']);
  assert.deepEqual(pickable(ts, '2026-12-19', 'c').map(t => t.id), ['a', 'b', 'c', 'e']); // 저장된 기록의 사람은 그대로 보임
  assert.deepEqual(pickable(ts, '2026-12-19', ['c', 'd']).map(t => t.id), ['a', 'b', 'c', 'd', 'e']);
  assert.equal(isRetired(ts[3], '2026-12-19'), true);
  assert.equal(isLeaving(ts[1], '2026-12-19'), true);
});

test('이름 표시: 이직 예정은 목록에 표시, 퇴직은 저장된 기록에 이름 그대로', () => {
  assert.equal(optionLabel(T({ employStatus: '이직 예정' }), '2026-12-01'), '가상 교사 (이직 예정)');
  assert.equal(optionLabel(T({ employStatus: '퇴직' }), '2026-12-01'), '가상 교사 (퇴직)');
  assert.equal(optionLabel(T({}), '2026-12-01'), '가상 교사');
  assert.equal(statusLabel(T({ employStatus: '이직 예정', leaveDate: '2026-12-18' }), '2026-12-01'), '이직 예정 · 12/18까지');
  assert.equal(statusLabel(T({ employStatus: '이직 예정', leaveDate: '2026-12-18' }), '2026-12-19'), '퇴직 (12/18)');
  assert.equal(statusLabel(T({ employStatus: '이직 예정' }), '2026-12-19'), '이직 예정');
  assert.equal(statusLabel(T({ employStatus: '퇴직', leaveDate: '2026-11-30' }), '2026-12-19'), '퇴직 (11/30)');
});

test('남은 배정: 재학 담임 학생 · 시간표 블록 · 정기 업무 담당 수, 한 줄 문구', () => {
  const hub = {
    students: [{ id: 's1', homeroom: 't1', status: '재학' }, { id: 's2', homeroom: 't1', status: '졸업' }, { id: 's3', homeroom: 't1', status: '재학' }, { id: 's4', homeroom: 't2', status: '재학' }],
    timetable: [{ id: 'b1', teacher: 't1' }, { id: 'b2', teacher: 't1' }, { id: 'b3' }],
    duties: [{ id: 'r1', owner: 't1' }],
  } as never;
  const r = remaining(T({}), hub, true);
  assert.deepEqual({ homeroom: r.homeroom, blocks: r.blocks, duties: r.duties }, { homeroom: 2, blocks: 2, duties: 1 });
  assert.equal(r.text, '담임 2명 · 시간표 블록 2개 · 정기 업무 1개가 남아 있음');
  assert.equal(remaining(T({ id: 't9' }), hub, true).text, '');
  assert.equal(remaining(T({ id: 't2' }), hub, true).text, '담임 1명이 남아 있음');
  // 담임 스위치를 끄면(오더 Z) 학생에 남은 담임 값은 세지 않는다
  assert.equal(remaining(T({}), hub, false).text, '시간표 블록 2개 · 정기 업무 1개가 남아 있음');
  assert.equal(remaining(T({ id: 't2' }), hub, false).text, '');
});

test('넘기기 할 일: 이직 예정은 예정일 14일 전부터, 퇴직 취급이 되면 계속, 배정이 남아 있을 때만', () => {
  const hub = { students: [{ id: 's1', homeroom: 'a', status: '재학' }, { id: 's2', homeroom: 'c', status: '재학' }], timetable: [{ id: 'b', teacher: 'b' }], duties: [] } as never;
  const ts = [T({ id: 'a', employStatus: '이직 예정', leaveDate: '2026-12-18' }), T({ id: 'b', employStatus: '이직 예정' }), T({ id: 'c', employStatus: '이직 예정', leaveDate: '2026-12-18' }), T({ id: 'd', employStatus: '퇴직' })];
  assert.deepEqual(leaveTodos(ts, hub, '2026-12-03', true).map(t => t.id), []);       // 15일 전
  assert.deepEqual(leaveTodos(ts, hub, '2026-12-04', true).map(t => t.id), ['a', 'c']); // 14일 전
  assert.deepEqual(leaveTodos(ts, hub, '2026-12-20', true).map(t => t.id), ['a', 'c']); // 지나 퇴직 취급, 배정이 남음
  assert.deepEqual(leaveTodos([T({ id: 'z', employStatus: '이직 예정', leaveDate: '2026-12-18' })], hub, '2026-12-10', true), []); // 배정 없음
  assert.deepEqual(leaveTodos(ts, hub, '2026-12-04', false).map(t => t.id), []); // 스위치 끔: 담임 학생만 남은 a · c는 넘길 것 없음
});

test('담임 자동 배정: 이직 예정은 재직처럼 배정되고 퇴직(예정일 지남)은 빠진다', async () => {
  const { assignHomerooms, homeroomCandidates } = await import('./homeroom.ts');
  const st = [{ id: 's1', name: '가', birthYear: 2010, schoolLevel: '중고등', status: '재학' }] as never;
  const ts = [T({ id: 'a', homeroomFor: '중고등', employStatus: '이직 예정' }), T({ id: 'b', homeroomFor: '중고등', employStatus: '이직 예정', leaveDate: '2026-12-18' })];
  assert.equal(assignHomerooms(st, ts, '2026-12-19').map.s1, 'a');
  assert.deepEqual(homeroomCandidates(ts, undefined, '2026-12-19').map(t => t.id), ['a']);
  assert.deepEqual(homeroomCandidates(ts, 'b', '2026-12-19').map(t => t.id), ['a', 'b']);
});

test('새 기록 기본 교사: 퇴직자는 건너뛴다', async () => {
  const { defaultTeacher } = await import('./staff.ts');
  const ts = [T({ id: 'r', employStatus: '퇴직' }), T({ id: 'p', employStatus: '이직 예정', leaveDate: '2026-12-18' }), T({ id: 'a' })];
  assert.equal(defaultTeacher(ts, '2026-12-19', undefined, 'r'), 'a'); // 담임이 퇴직 → 퇴직 아닌 첫 사람
  assert.equal(defaultTeacher(ts, '2026-12-19', 'p', 'r'), 'a'); // 예정일 지난 이직 예정도 퇴직
  assert.equal(defaultTeacher(ts, '2026-12-18', 'p'), 'p'); // 당일은 재직처럼
  assert.equal(defaultTeacher([T({ id: 'r', employStatus: '퇴직' })], '2026-12-19'), '');
});

test('인사 표 경고 · 홈 할 일: 처음부터 퇴직으로 저장한 사람도 남은 배정이 있으면', async () => {
  const { remainingWarning, leaveTodos } = await import('./staff.ts');
  const hub = { students: [{ id: 's', homeroom: 'r', status: '재학' }], timetable: [], duties: [] } as never;
  const r = T({ id: 'r', name: '가상', employStatus: '퇴직' });
  assert.equal(remainingWarning(r, hub, '2026-12-05', true), '가상 선생님은 퇴직했는데 담임 1명이 남아 있습니다');
  assert.deepEqual(leaveTodos([r], hub, '2026-12-05', true).map(t => t.id), ['r']);
  assert.equal(remainingWarning(r, hub, '2026-12-05', false), '');
  assert.equal(remainingWarning(T({ id: 'x' }), hub, '2026-12-05'), '');
});

test('퇴직 담임 학생의 새 기록 기본 교사는 퇴직자가 아니다 (빠른 상점 · 지각 벌점 · 면담 새 장)', async () => {
  const { defaultTeacher } = await import('./staff.ts');
  const ts = [T({ id: 'old', employStatus: '퇴직', homeroomFor: '중고등' }), T({ id: 'hr', homeroomFor: '중고등' })];
  const s = { homeroom: 'old' };
  const homerooms = ts.filter(t => t.homeroomFor).map(t => t.id);
  assert.equal(defaultTeacher(ts, '2026-12-05', undefined, s.homeroom, ...homerooms), 'hr'); // 교사 연결 없는 관리자
  assert.equal(defaultTeacher(ts, '2026-12-05', undefined, s.homeroom), 'hr'); // 지각 벌점(담임만 후보)
});

test('canRemoveTeacher: 어디에도 쓰이지 않은 교직원만 완전 삭제 (그 밖에는 퇴직 처리)', () => {
  const a = T({ id: 't-a', name: '가상 교사' }), n = T({ id: 't-new', name: '' }), m = T({ id: 't-m', name: '새 가상 교사' });
  const hub = (o: Partial<HubState>) => ({ teachers: [a, n, m], ...o }) as unknown as HubState;
  // 막 추가한 줄(아무 데도 없음) → 지울 수 있음
  assert.equal(canRemoveTeacher('t-new', hub({ records: [] })), true);
  // 생활 기록 작성자 · 시간표 담당 · 정기 업무 담당 · 증명서 대상 · 면담 상담자(by) → 지울 수 없음
  assert.equal(canRemoveTeacher('t-a', hub({ records: [{ id: 'r', studentId: 's01', type: 'merit', date: '2027-03-02', title: 'x', author: 't-a', private: false, data: {} }] as never })), false);
  assert.equal(canRemoveTeacher('t-a', hub({ timetable: [{ teacher: 't-a' }] as never })), false);
  assert.equal(canRemoveTeacher('t-a', hub({ duties: [{ id: 'd', title: 'x', cadence: '매주', owner: 't-a' }] as never })), false);
  assert.equal(canRemoveTeacher('t-a', hub({ certificates: [{ id: 'c', no: 'HILS-2027-0001', kind: '재직증명서', teacherId: 't-a', purpose: 'x', issuedAt: '2027-01-02' }] as never })), false);
  assert.equal(canRemoveTeacher('t-a', hub({ students: [{ id: 's01', admission: { consults: [{ by: 't-a' }] } }] as never })), false);
  // 이름으로 적는 칸(발급자 · 작성자 이름)도 쓰임으로 본다 (보수적)
  assert.equal(canRemoveTeacher('t-m', hub({ certificates: [{ id: 'c', issuedBy: '새 가상 교사' }] as never })), false);
  // 학교 데이터 밖(계정의 연결 교사)
  assert.equal(canRemoveTeacher('t-new', hub({}), [{ teacherId: 't-new' }]), false);
  // 다른 교직원 줄 자체는 쓰임이 아니다
  assert.equal(canRemoveTeacher('t-new', hub({})), true);
});

test('roleLabel: 저장 값 목사는 화면에 목사님, 나머지는 그대로, 비면 교사', () => {
  assert.equal(roleLabel('목사'), '목사님');
  assert.equal(roleLabel('학교장'), '학교장');
  assert.equal(roleLabel('교사'), '교사');
  assert.equal(roleLabel('행정'), '행정');
  assert.equal(roleLabel(undefined), '교사');
});
