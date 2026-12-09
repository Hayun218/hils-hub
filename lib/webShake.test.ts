// 카드 B-14 웹 인터랙션 흔들림 · 묶음 1 (2026-12-09): 날짜 고르기 달력이 화면을 밀지 않고 열린다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { popOpensUp, popPlace } from './dateNav.ts';

test('아래 공간이 넉넉하면 달력은 아래로 열린다', () => {
  assert.equal(popOpensUp(100, 140, 380, 900), false);
});
test('화면 아래쪽 단추: 아래가 모자라고 위가 넉넉하면 위로 열린다', () => {
  assert.equal(popOpensUp(700, 740, 380, 900), true);
});
test('위 · 아래 모두 모자라면 더 넓은 쪽(아래)이면 아래로 연다', () => {
  assert.equal(popOpensUp(150, 190, 380, 450), false);
});
test('딱 맞는 아래 공간이면 위로 옮기지 않는다', () => {
  assert.equal(popOpensUp(500, 520, 380, 900), false);
});

// 2바퀴: 판은 body에 fixed로 그린다 (생활 기록 입력 상자 .table-wrap에 잘리지 않게). 자리는 창 기준
const anchor = (top: number, left = 400, width = 320) => ({ top, bottom: top + 40, left, right: left + width });

test('아래로 열 때: 단추 아래 + 간격, 가로는 단추 가운데', () => {
  assert.deepEqual(popPlace(anchor(100), 312, 380, 1485, 900, 4), { up: false, left: 404, top: 144 });
});
test('창 아래쪽 단추: 위로 열고 bottom으로 단추 위에 붙인다', () => {
  assert.deepEqual(popPlace(anchor(740), 312, 380, 1485, 900, 4), { up: true, left: 404, bottom: 164 });
});
test('가로는 창 왼쪽 · 오른쪽 밖으로 나가지 않는다', () => {
  assert.equal(popPlace(anchor(100, 0, 40), 312, 380, 1485, 900, 4).left, 0);
  assert.equal(popPlace(anchor(100, 1460, 20), 312, 380, 1485, 900, 4).left, 1485 - 312);
});
test('간격까지 더해 모자라면 위로 연다', () => {
  // 아래 공간 900 − 520 = 380 = 판 높이지만 간격 4까지 384가 필요 → 위(480)가 더 넉넉하니 위로
  assert.equal(popPlace(anchor(480), 312, 380, 1485, 900, 4).up, true);
  assert.equal(popPlace(anchor(476), 312, 380, 1485, 900, 4).up, false); // 아래 384 = 필요한 높이
});

// 묶음 2: 누르기로 글자가 바뀌어 옆 단추가 밀리지 않게
const src = (p: string) => fs.readFileSync(path.join(import.meta.dirname, '..', p), 'utf8');
test('보고서 설정 단추 글자는 하나로 고정 (열림은 aria-expanded + 화살표)', () => {
  const s = src('components/ReportSettings.tsx');
  assert.doesNotMatch(s, /보고서 설정 닫기/);
  assert.match(s, /aria-expanded=\{open\}>보고서 설정<Chevron dir=\{open \? 'up' : 'down'\}/);
});
test('서식 저장 상태 글자는 고정 폭 자리(save-state)를 쓴다', () => {
  assert.match(src('app/forms/[no]/FormWorkspace.tsx'), /className="[^"]*\bsave-state\b[^"]*">\{saved \? '저장됨' : '저장 중…'\}/);
  assert.match(src('app/system.css'), /\.save-state\s*\{[^}]*min-width:\s*var\(--save-state-w\)/);
});

// 3바퀴: 판을 재는 동안에도 달력 첫 칸에 포커스가 걸리고, Tab으로 판 밖에 포커스만 빠지지 않는다
test('DateNav 판: 잴 때 visibility hidden을 쓰지 않고, Tab은 판을 닫는다', () => {
  const ui = src('components/ui.tsx');
  const nav = ui.slice(ui.indexOf('export function DateNav('), ui.indexOf('function Calendar('));
  assert.doesNotMatch(nav, /visibility:\s*'hidden'/);
  assert.match(nav, /onKeyDown=\{e => \{ if \(e\.key === 'Tab'\) \{ e\.preventDefault\(\); close\(\); \} \}\}/);
});

test('고른 탭에도 포커스 안쪽 링: .on의 box-shadow: none을 이기는 .on:focus-visible 규칙', () => {
  assert.match(src('app/system.css'), /\.flat \.tabs button\.on:focus-visible[^{]*\{[^}]*box-shadow:\s*var\(--focus-ring-inset\)/);
});
