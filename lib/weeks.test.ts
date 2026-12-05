import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isNoClassDay } from './weeks.ts';
import { CALENDAR_2027 } from './calendar.ts';

const CAL = CALENDAR_2027.map(e => ({ ...e, id: e.title })) as any;

test('수업 없는 날: 일요일 · 학사일정 휴일 · 방학 (토요일은 결정 대기, 지금은 수업일)', () => {
  assert.equal(isNoClassDay(CAL, '2027-03-14'), true); // 일
  assert.equal(isNoClassDay(CAL, '2027-03-13'), false); // 토 — SATURDAY_CLASS = true
  assert.equal(isNoClassDay(CAL, '2027-03-13', false), true); // 토요일 수업이 없다고 정하면
  assert.equal(isNoClassDay(CAL, '2027-04-15'), true); // 1쿼터 방학 중 평일 (목)
  assert.equal(isNoClassDay(CAL, '2027-02-08'), true); // 설 연휴 (월)
  assert.equal(isNoClassDay(CAL, '2027-03-16'), false); // 평일 (화)
  assert.equal(isNoClassDay([], '2027-03-16'), false);
});
