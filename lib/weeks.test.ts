import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isNoClassDay, dayShort } from './weeks.ts';
import { CALENDAR_2027 } from './calendar.ts';

const CAL = CALENDAR_2027.map(e => ({ ...e, id: e.title })) as any;

test('수업 없는 날: 토 · 일 · 학사일정 휴일 · 방학 (토요일 수업 없음, 하윤 2026-12-05)', () => {
  assert.equal(isNoClassDay(CAL, '2027-03-14'), true); // 일
  assert.equal(isNoClassDay(CAL, '2027-03-13'), true); // 토 — SATURDAY_CLASS = false
  assert.equal(isNoClassDay(CAL, '2027-03-13', true), false); // 토요일 수업이 있다고 바꾸면
  assert.equal(isNoClassDay(CAL, '2027-04-15'), true); // 1쿼터 방학 중 평일 (목)
  assert.equal(isNoClassDay(CAL, '2027-02-08'), true); // 설 연휴 (월)
  assert.equal(isNoClassDay(CAL, '2027-03-16'), false); // 평일 (화)
  assert.equal(isNoClassDay([], '2027-03-16'), false);
});

test('dayShort: 같은 해는 3/10, 다른 해는 26.12/20', () => {
  assert.equal(dayShort('2027-03-10', '2027-03-16'), '3/10');
  assert.equal(dayShort('2026-12-20', '2027-03-16'), '26.12/20');
});
