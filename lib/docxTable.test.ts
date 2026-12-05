import { test } from 'node:test';
import assert from 'node:assert/strict';
import { colWidths, spans } from './docxTable.ts';

test('열 너비: 합은 본문 폭, 짧은 열은 글 폭만큼, 긴 열이 나머지 (오더 Z)', () => {
  const w = colWidths(spans([['날짜', '종류', '내용', '교사'], ['2027-03-12', '상점', '점심 뒤 식당 정리를 자원해서 맡았다. 다음 주에도 맡기로 했다', '가상교사']]), 10106);
  assert.equal(w.reduce((a, b) => a + b, 0), 10106);
  assert.ok(w[0] >= 10 * 100 + 240, '날짜 10자는 한 줄'); // 2027-03-12
  assert.ok(w[2] > w[0] && w[2] > w[1] && w[2] > w[3], '긴 내용 칸이 가장 넓다');
});

test('열 너비: 다 짧으면(빈 양식) 남는 폭을 똑같이 더해 쓸 칸도 넓어진다', () => {
  const w = colWidths(spans([['항목', '내용'], ['이전 학교·교육 경험', '']]), 9906);
  assert.equal(w[0] + w[1], 9906);
  assert.ok(w[1] > 3000, `내용 칸 ${w[1]}`);
});

test('열 너비: 합친 칸은 열 수를 정하지만 글 폭 계산에서는 뺀다', () => {
  const w = colWidths([[{ text: '해당 사항 없음', span: 3 }], [{ text: '1', span: 1 }, { text: '2', span: 1 }, { text: '3', span: 1 }]], 9000);
  assert.equal(w.length, 3);
  assert.equal(w.reduce((a, b) => a + b, 0), 9000);
});
