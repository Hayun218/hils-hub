import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SAME_PASSWORD_MESSAGE, passwordErrorMessage } from './passwordError.ts';

test('same_password 코드면 한국어 문구', () => {
  assert.equal(passwordErrorMessage({ code: 'same_password', message: 'whatever' }), SAME_PASSWORD_MESSAGE);
});

test('코드 없이 영어 문장만 있어도 한국어 문구', () => {
  assert.equal(passwordErrorMessage({ message: 'New password should be different from the old password.' }), SAME_PASSWORD_MESSAGE);
});

test('다른 오류는 원문 그대로', () => {
  assert.equal(passwordErrorMessage({ code: 'weak_password', message: 'Password is too weak' }), 'Password is too weak');
});
