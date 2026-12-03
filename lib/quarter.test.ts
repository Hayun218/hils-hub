import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quarterOf, quarterEnd, setQuarterStarts } from './rules.ts';

test('학사일정이 없으면 월 기준 쿼터', () => {
  setQuarterStarts([]);
  assert.equal(quarterOf('2027-03-31'), 1);
  assert.equal(quarterOf('2027-04-01'), 2);
  assert.equal(quarterEnd(2027, 1), '2027-03-31');
});

test('학사일정의 쿼터 개학으로 경계를 나눈다 (방학까지 그 쿼터)', () => {
  setQuarterStarts([
    { start: '2027-01-04', title: '1쿼터 개학' },
    { start: '2027-04-19', title: '2쿼터 개학' },
    { start: '2027-07-12', title: '3쿼터 개학' },
    { start: '2027-10-04', title: '4쿼터 개학' },
  ]);
  assert.equal(quarterOf('2027-04-05'), 1);
  assert.equal(quarterOf('2027-04-19'), 2);
  assert.equal(quarterOf('2027-12-20'), 4);
  assert.equal(quarterEnd(2027, 1), '2027-04-18');
  assert.equal(quarterOf('2026-05-01'), 2); // 일정이 없는 해는 월 기준
  setQuarterStarts([]);
});
