// 담임 스위치(오더 Z): 켠 상태 · 끈 상태 둘 다. 가상 데이터만.
import test from 'node:test';
import assert from 'node:assert/strict';
import { HOMEROOM_ON, hrText, myHomeroomStudents, scopeStudents } from './homeroom.ts';

const st = [
  { id: 'a', homeroom: 't1', status: '재학' },
  { id: 'b', homeroom: 't2', status: '재학' },
  { id: 'c', homeroom: 't1', status: '졸업' },
] as never[];

test('지금 스위치는 꺼져 있다 (2026-12-08 하윤)', () => {
  assert.equal(HOMEROOM_ON, false);
});

test('켠 상태: 내 담임 재학생만, 범위도 내 담임', () => {
  assert.deepEqual(myHomeroomStudents(st, 't1', true).map((s: { id: string }) => s.id), ['a']);
  assert.deepEqual(scopeStudents(st, 't1', st, true).map((s: { id: string }) => s.id), ['a', 'c']);
  assert.deepEqual(scopeStudents(st, 't9', st, true).map((s: { id: string }) => s.id), ['a', 'b', 'c']); // 담임 학생이 없으면 전체
  assert.equal(hrText('담임 한마디', '교사 한마디', true), '담임 한마디');
});

test('끈 상태: 내 담임은 늘 비고, 범위는 전체 — 저장된 담임 값이 있어도', () => {
  assert.deepEqual(myHomeroomStudents(st, 't1', false), []);
  assert.deepEqual(scopeStudents(st, 't1', st, false).map((s: { id: string }) => s.id), ['a', 'b', 'c']);
  assert.equal(hrText('담임 한마디', '교사 한마디', false), '교사 한마디');
  assert.equal(hrText('담임 한마디', '교사 한마디'), '교사 한마디'); // 기본값 = 스위치
});

test('작성자 기본값의 담임 후보: 켜면 학생 담임(+담임 교사들), 끄면 없음', async () => {
  const { homeroomAuthors } = await import('./homeroom.ts');
  const ts = [{ id: 't1', homeroomFor: '중고등' }, { id: 't2' }] as never[];
  assert.deepEqual(homeroomAuthors({ homeroom: 't2' }, ts, true, true), ['t2', 't1']);
  assert.deepEqual(homeroomAuthors({ homeroom: 't2' }, ts, false, true), ['t2']);
  assert.deepEqual(homeroomAuthors({ homeroom: 't2' }, ts, true, false), []);
});
