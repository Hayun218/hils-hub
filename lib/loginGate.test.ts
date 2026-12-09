// B-48 로그인 확인: 역할 · 상태 판단과 게이트 동작
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loginRefusal, createLoginGate } from './loginGate.ts';

test('역할이 다르면 맞는 쪽을 알려 주고, 역할 판단이 상태보다 먼저', () => {
  // 대기 중인 학생 계정으로 교직원을 고르면 먼저 역할 안내
  assert.equal(loginRefusal({ role: 'student', status: '대기' }, 'staff')!.switchTo, 'student');
  // role이 비어 있는 예전 계정 + 학생 고름 → 교직원 안내
  assert.equal(loginRefusal({ status: '승인' }, 'student')!.switchTo, 'staff');
});

test('역할을 고르지 않으면(로컬 모드) 상태만 본다', () => {
  assert.equal(loginRefusal({ role: 'student', status: '승인' }), null);
  assert.match(loginRefusal({ status: '거절' })!.message, /해 주세요$/);
  assert.equal(loginRefusal({ status: '대기' })!.switchTo, undefined);
});

test('안내 문장에 "정말 · 이번 · 지금"이 없다', () => {
  const all = [
    loginRefusal(null), loginRefusal({ role: 'staff', status: '승인' }, 'student'), loginRefusal({ role: 'student', status: '승인' }, 'staff'),
    loginRefusal({ status: '대기' }), loginRefusal({ status: '거절' }),
  ];
  for (const r of all) assert.doesNotMatch(r!.message, /정말|이번|지금/);
});

test('게이트: 중첩 begin/end, end를 더 불러도 음수가 되지 않음', () => {
  const g = createLoginGate();
  g.begin(); g.begin(); g.end();
  assert.equal(g.blocked(), true);
  g.end(); g.end();
  assert.equal(g.blocked(), false);
  g.begin();
  assert.equal(g.blocked(), true);
});
