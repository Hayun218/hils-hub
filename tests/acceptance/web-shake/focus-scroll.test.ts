// B-14 웹 인터랙션 흔들림 · 묶음 1(공통 부품). 매니저만 고친다.
// 근거(매니저 재현 12/9, 3100 · 1485폭): 생활 기록 입력 줄의 날짜를 화면 아래쪽에서 누르면 달력이 열리며
// 달력 칸에 포커스가 가면서 화면이 약 240px 위로 밀린다(Calendar의 .focus()가 스크롤을 일으킴).
// 완료 기준 1 · 3 (하윤 12/9: 스크롤 자체가 아니라 화면 전체가 흔들리거나 바뀌는 것이 싫다): 누르기 · 창 열고 닫기로 화면이 밀리지 않는다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const between = (src: string, start: RegExp, end: RegExp) => {
  const i = src.search(start); assert.ok(i >= 0, `시작을 못 찾음: ${start}`);
  const rest = src.slice(i + 1); const j = rest.search(end);
  return src.slice(i, j >= 0 ? i + 1 + j : undefined);
};
const focusCalls = (src: string) => [...src.matchAll(/\.focus\(([^)]*)\)/g)].map(m => m[0]);

test('달력(Calendar)의 포커스 이동은 화면을 스크롤하지 않는다 (preventScroll)', () => {
  const cal = between(read('components/ui.tsx'), /function Calendar\(/, /\n(export )?function /);
  const calls = focusCalls(cal);
  assert.ok(calls.length > 0, '달력 안 포커스 호출이 없음');
  assert.deepEqual(calls.filter(c => !/preventScroll:\s*true/.test(c)), []);
});

test('DateNav 닫을 때 날짜 단추로 돌아가는 포커스도 스크롤하지 않는다', () => {
  const nav = between(read('components/ui.tsx'), /export function DateNav\(/, /\n(export )?function /);
  assert.deepEqual(focusCalls(nav).filter(c => !/preventScroll:\s*true/.test(c)), []);
});

test('DateNav 달력은 아래 공간이 모자라면 위로 열린다 (화면을 밀지 않고 달력이 다 보임)', () => {
  const nav = between(read('components/ui.tsx'), /export function DateNav\(/, /\n(export )?function /);
  assert.match(nav, /date-pop[^"'`]*\bup\b|\bup\b[^"'`]*date-pop|'up'|"up"/, 'DateNav가 위로 여는 경우를 정하지 않음');
  assert.match(read('app/system.css'), /\.date-pop\.up\s*\{[^}]*bottom:/, '.date-pop.up (위로 열림) 스타일이 없음');
});

test('창 포커스(ModalFocus)는 열 때 · 닫고 돌아갈 때 뒤 화면을 스크롤하지 않는다', () => {
  const calls = focusCalls(read('components/ModalFocus.tsx'));
  assert.ok(calls.length > 0);
  assert.deepEqual(calls.filter(c => !/preventScroll:\s*true/.test(c)), []);
});

// 하윤 결정 12/9 (날짜 단추 "화살표 모으기"): ‹ › 를 날짜 글자 앞에 붙여 둔다.
// 날짜 글자 길이 · 「오늘」에 따라 화살표가 움직이지 않고, › 앞 빈 틈도 없다.
test('DateNav는 ‹ › 두 화살표가 날짜 글자 단추보다 앞에 나란히 있다', () => {
  const nav = between(read('components/ui.tsx'), /export function DateNav\(/, /\n(export )?function /);
  const prev = nav.indexOf('DATE_NAV.prev'), next = nav.indexOf('DATE_NAV.next'), btn = nav.indexOf('className="date-nav-btn"');
  assert.ok(prev > 0 && next > 0 && btn > 0, 'DateNav 부품을 못 찾음');
  assert.ok(prev < next && next < btn, '‹ › 가 날짜 글자 단추 앞에 있지 않음');
});
