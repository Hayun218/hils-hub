import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { RoadmapDef } from './types';
import { addRow, fillDown, isBlank, materialize, memoOf, removeRow, renameRow, resetRows, setCell, sheetRows, stageInfoFor } from './roadmapSheet.ts';

const base = (): RoadmapDef => ({
  id: 'rm-eng', subject: '영어', title: 'ENGLISH', level: '전체',
  cols: ['초5', '초6', '중1', '중2', '중3'], rowLabels: [{ label: '영역', r: [0, 0] }], rows: 1,
  items: [{ id: 'i1', label: '가상 단원', r: [0, 0], c: [2, 3] }] as RoadmapDef['items'],
  stages: { 중1: { books: '가상 교재 A', method: '함께 읽기', evaluation: '' }, 중2: { books: '', method: '', evaluation: '단어 시험' } },
});

test('기본 단계 줄 = 그 학교급 열 + stages (통과 기준은 빈 값)', () => {
  const rows = sheetRows(base(), '중등');
  assert.deepEqual(rows.map(r => r.name), ['중1', '중2', '중3']);
  assert.equal(rows[0].books, '가상 교재 A');
  assert.equal(rows[1].evaluation, '단어 시험');
  assert.equal(rows[2].pass, '');
});

test('따로 가진 줄이 없으면 칸은 stages[열]에 쓰고 cols · items · stageRows는 그대로', () => {
  const rm = setCell(base(), '중등', 2, 'pass', '단원평가 80점');
  assert.equal(rm.stages!.중3.pass, '단원평가 80점');
  assert.equal(rm.stages!.중1.books, '가상 교재 A'); // 다른 칸 그대로
  assert.equal(rm.stageRows, undefined);
  assert.deepEqual(rm.cols, base().cols);
  assert.deepEqual(rm.items, base().items);
});

test('옮기기(materialize): 단계 이름을 바꾸면 그 학교급 줄만 따로, stages · cols · items · 다른 학교급은 그대로', () => {
  const before = base();
  const rm = renameRow(before, '중등', 0, '레벨 1');
  assert.deepEqual(rm.stageRows!.중등!.map(r => r.name), ['레벨 1', '중2', '중3']);
  assert.equal(rm.stageRows!.중등![0].books, '가상 교재 A'); // 값을 잃지 않는다
  assert.deepEqual(rm.stages, before.stages);
  assert.deepEqual(rm.cols, before.cols);
  assert.deepEqual(rm.items, before.items);
  assert.equal(rm.stageRows!.초등, undefined);
  assert.deepEqual(sheetRows(rm, '초등').map(r => r.name), ['초5', '초6']);
  // 옮긴 뒤 칸은 stageRows에 쓰고 stages는 그대로
  const r2 = setCell(rm, '중등', 0, 'method', '레벨별 읽기');
  assert.equal(r2.stageRows!.중등![0].method, '레벨별 읽기');
  assert.equal(r2.stages!.중1.method, '함께 읽기');
  assert.equal(materialize(r2, '중등'), r2); // 두 번 옮기지 않는다
});

test('레벨 줄 3개로: 줄 빼기 · 더하기, 되돌리면 학년 값이 다시 보인다', () => {
  let rm = removeRow(base(), '중등', 2);
  rm = renameRow(rm, '중등', 0, 'A');
  rm = renameRow(rm, '중등', 1, 'B');
  rm = addRow(rm, '중등', 2, 'C');
  assert.deepEqual(sheetRows(rm, '중등').map(r => [r.name, r.books]), [['A', '가상 교재 A'], ['B', ''], ['C', '']]);
  const back = resetRows(rm, '중등');
  assert.equal(back.stageRows, undefined);
  assert.deepEqual(sheetRows(back, '중등').map(r => r.name), ['중1', '중2', '중3']);
});

test('아래 빈 칸 채우기: 적어 둔 칸은 그대로', () => {
  const rm = fillDown(setCell(base(), '중등', 2, 'method', '직접 적음'), '중등', 0, 'method');
  assert.deepEqual(sheetRows(rm, '중등').map(r => r.method), ['함께 읽기', '함께 읽기', '직접 적음']);
  const b = base();
  assert.equal(fillDown(b, '중등', 1, 'books'), b); // 빈 값에서 채우기는 아무것도 안 함
  assert.deepEqual(sheetRows(fillDown(base(), '중등', 1, 'books'), '중등').map(r => r.books), ['가상 교재 A', '', '']);
});

test('stageInfoFor: 학생 학년 열은 같은 이름 줄이 있으면 그 줄, 없으면 stages (주간 계획 교재 목록)', () => {
  assert.equal(stageInfoFor(base(), '중1').books, '가상 교재 A');
  const rm = setCell(renameRow(base(), '중등', 1, '중2'), '중등', 0, 'books', '바뀐 교재');
  assert.equal(stageInfoFor(rm, '중1').books, '바뀐 교재');
  const lv = renameRow(base(), '중등', 0, '레벨 1');
  assert.equal(stageInfoFor(lv, '중1').books, '가상 교재 A'); // 레벨로 바꿔도 학년 값은 stages에 남아 있다
});

test('isBlank · memoOf', () => {
  assert.equal(isBlank(base(), '초등'), true);
  assert.equal(isBlank(base(), '중등'), false);
  const g = { ...base(), guides: { 초등: { goal: '', method: '가상 방법', operation: '', evaluation: '' } } };
  assert.equal(isBlank(g, '초등'), false);
  assert.deepEqual(memoOf(g, '초등'), [{ k: 'method', label: '학습 방법', v: '가상 방법' }]);
  assert.deepEqual(memoOf(base(), '중등'), []);
});
