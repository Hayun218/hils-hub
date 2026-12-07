import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fieldChanged, isCloseButton, isWritingField } from './discard.ts';

test('fieldChanged: 손대지 않은 칸 · 열 때 값 그대로 · 되돌린 칸은 안 묻고, 고친 칸만 묻는다', () => {
  assert.equal(fieldChanged('가상', undefined), false);   // 포커스도 안 간 칸 (React가 넣은 값이어도)
  assert.equal(fieldChanged('', ''), false);              // 빈 칸에 들어갔다 나옴
  assert.equal(fieldChanged('가상 학생', '가상 학생'), false); // 열 때부터 값이 찬 고치기 창을 그냥 닫음
  assert.equal(fieldChanged('가상 학생', '가상'), true);      // 고침
  assert.equal(fieldChanged('글', ''), true);               // 새로 적음
  assert.equal(fieldChanged('', '원래 값'), true);           // 지움도 고친 것
  assert.equal(fieldChanged('  ', ''), false);              // 빈칸만
});

test('isWritingField: 글 칸만 (고르기 · 체크는 묻지 않음)', () => {
  assert.equal(isWritingField('TEXTAREA', null), true);
  assert.equal(isWritingField('INPUT', null), true);
  assert.equal(isWritingField('INPUT', 'date'), true);
  assert.equal(isWritingField('INPUT', 'number'), true);
  assert.equal(isWritingField('INPUT', 'checkbox'), false);
  assert.equal(isWritingField('INPUT', 'file'), false);
  assert.equal(isWritingField('SELECT', null), false);
});

test('isCloseButton: 닫기 · 취소 · ×만', () => {
  assert.equal(isCloseButton(' 닫기 '), true);
  assert.equal(isCloseButton('취소'), true);
  assert.equal(isCloseButton('×'), true);
  assert.equal(isCloseButton('', '닫기'), true);
  assert.equal(isCloseButton('저장하고 닫기'), false);
  assert.equal(isCloseButton('돌려보내기'), false);
});
