import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dueSoon, expiring, nextDue } from './recurring.ts';
import { quarterDeadline } from './rules.ts';
import { weeksOf } from './weeks.ts';
import { CALENDAR_2027 } from './calendar.ts';

const CAL = CALENDAR_2027.map(e => ({ ...e, id: e.title })) as any;

const t = (x: object) => ({ id: 'x', title: 't', ...x }) as any;

test('매주: 요일 기준, 했으면 다음 주', () => {
  // 2027-03-16은 화요일
  assert.equal(nextDue(t({ cadence: '매주', dueDay: 5 }), '2027-03-16'), '2027-03-19'); // 금
  assert.equal(nextDue(t({ cadence: '매주', dueDay: 2 }), '2027-03-16'), '2027-03-16'); // 오늘 화
  assert.equal(nextDue(t({ cadence: '매주', dueDay: 2, lastDone: '2027-03-16' }), '2027-03-16'), '2027-03-23');
  assert.equal(nextDue(t({ cadence: '매주', dueDay: 7 }), '2027-03-16'), '2027-03-21'); // 일
});

test('매월: 31일은 짧은 달 마지막 날, 연말 넘어가기', () => {
  assert.equal(nextDue(t({ cadence: '매월', dueDay: 31 }), '2027-02-10'), '2027-02-28');
  assert.equal(nextDue(t({ cadence: '매월', dueDay: 31, lastDone: '2027-02-28' }), '2027-03-01'), '2027-03-31');
  assert.equal(nextDue(t({ cadence: '매월', dueDay: 10, lastDone: '2027-12-10' }), '2027-12-20'), '2028-01-10');
  assert.equal(nextDue(t({ cadence: '매월', dueDay: 10 }), '2028-02-11'), '2028-03-10');
});

test('quarterDeadline: 학사일정 쿼터 기간 (개학 ~ 방학 시작 전날)', () => {
  assert.deepEqual([1, 2, 3, 4].map(q => quarterDeadline(2027, q, CAL)), ['2027-04-13', '2027-08-10', '2027-09-12', '2027-12-16']);
  const noBreak = CAL.filter((e: any) => !/1쿼터 방학/.test(e.title));
  assert.equal(quarterDeadline(2027, 1, noBreak), '2027-04-18'); // 방학이 없는 쿼터는 다음 개학 전날
  assert.equal(quarterDeadline(2028, 1, CAL), '2028-03-31'); // 그해 일정이 없으면 월 기준
  assert.equal(quarterDeadline(2027, 4, []), '2027-12-31');
});

test('weeksOf: 운영안 학년도의 주차 (다른 해 일정은 쓰지 않는다)', () => {
  assert.ok(weeksOf(CAL, 1, 2027)[0].mon.startsWith('2027-01'));
  assert.equal(weeksOf(CAL, 1, 2026).length, 0);
});

test('정기 업무 쿼터: 기한 = 학사일정 쿼터 기한 (정기 업무와 홈이 같은 함수)', () => {
  assert.equal(nextDue(t({ cadence: '쿼터' }), '2027-01-10', CAL), '2027-04-13');
  assert.equal(nextDue(t({ cadence: '쿼터', dueDay: 25 }), '2027-01-10', CAL), '2027-04-13'); // 쿼터에는 날짜(dueDay)를 쓰지 않는다
  assert.equal(nextDue(t({ cadence: '쿼터' }), '2027-10-01', CAL), '2027-12-16');
  assert.equal(nextDue(t({ cadence: '쿼터' }), '2027-01-10'), '2027-03-31'); // 학사일정이 없으면 월 기준
  assert.equal(nextDue(t({ cadence: '쿼터' }), '2027-12-20', CAL), '2028-03-31'); // 다음 해 일정이 아직 없으면 월 기준
});

test('정기 업무 쿼터: 기한 전에 끝내면 다음 쿼터 기한', () => {
  assert.equal(nextDue(t({ cadence: '쿼터', lastDone: '2027-04-10' }), '2027-04-11', CAL), '2027-08-10');
  assert.equal(nextDue(t({ cadence: '쿼터', lastDone: '2027-04-13' }), '2027-04-14', CAL), '2027-08-10');
  // 개학 전(1/3)에 했음: 1/1–1/6은 월 기준으로 1쿼터라 다음 기한은 2쿼터 (지금 동작, 결정 대기 — docs/decisions)
  assert.equal(nextDue(t({ cadence: '쿼터', lastDone: '2027-01-03' }), '2027-01-04', CAL), '2027-08-10');
});

test('정기 업무 학기: 기한 전에 끝내면 다음 학기', () => {
  assert.equal(nextDue(t({ cadence: '학기', dueDay: 20, lastDone: '2027-06-05' }), '2027-06-06'), '2027-12-20');
  assert.equal(nextDue(t({ cadence: '학기', dueDay: 20, lastDone: '2027-11-30' }), '2027-12-01'), '2028-06-20');
});

test('학기 · 매년', () => {
  assert.equal(nextDue(t({ cadence: '학기', dueDay: 30, lastDone: '2027-06-30' }), '2027-07-01'), '2027-12-30');
  assert.equal(nextDue(t({ cadence: '학기', dueDay: 30 }), '2027-12-31'), '2028-06-30');
  assert.equal(nextDue(t({ cadence: '매년', dueMonthDay: '03-02' }), '2027-03-16'), '2028-03-02');
  assert.equal(nextDue(t({ cadence: '매년', dueMonthDay: '02-29' }), '2027-01-01'), '2027-02-28');
});

test('홈: 지난 것 · 곧 다가오는 것만', () => {
  const list = dueSoon([
    t({ id: 'a', cadence: '매월', dueDay: 10, lastDone: '2027-01-10' }), // 2월 10일 지남
    t({ id: 'b', cadence: '매월', dueDay: 18 }), // 이틀 뒤 → 곧
    t({ id: 'c', cadence: '매년', dueMonthDay: '12-01' }), // 여유
  ], '2027-03-16');
  assert.deepEqual(list.map(x => [x.t.id, x.state]), [['a', '지남'], ['b', '곧']]);
});

test('문서 만료: 알림 날 수 안 · 지난 것, 만료일 순', () => {
  const docs = [
    { id: '1', title: '화재보험', kind: '보험', expiresAt: '2027-04-10' }, // 25일 → 곧 만료 (기본 30)
    { id: '2', title: '임대차', kind: '계약', expiresAt: '2027-03-01' }, // 만료
    { id: '3', title: '차량 보험', kind: '보험', expiresAt: '2027-04-10', remindDays: 14 }, // 유효
  ] as any;
  assert.deepEqual(expiring(docs, '2027-03-16').map(x => [x.d.id, x.state, x.left]), [['2', '만료', -15], ['1', '곧 만료', 25]]);
});
