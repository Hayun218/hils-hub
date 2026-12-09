// B-14 범위 추가 2 (하윤 12/9 "다음 새 카드 후보도 디자인 관련이라서 이거까지 적용하고 커밋하자"). 매니저만 고친다.
// reviewer P3 네 가지: 탭 포커스 링 잘림 · 칩 켜짐 값 두 곳 · 탭 간격 토큰 중복 · 호버 바탕 하드코딩.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const sys = read('app/system.css'), glob = read('app/globals.css'), tokens = read('app/tokens.css');
const rulesOf = (s: string) => [...s.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({ sel: m[1].trim().split('\n').pop()!.trim(), body: m[2] }));

test('바탕 없는 화면 안 탭의 포커스 링이 잘리지 않는다 (안쪽 링 또는 탭 줄 overflow visible)', () => {
  const rs = rulesOf(sys);
  const focus = rs.filter(r => /\.tabs button:focus-visible/.test(r.sel)).pop();
  const inset = !!focus && /box-shadow\s*:[^;]*inset/.test(focus.body);
  const ov = rs.filter(r => r.sel.split(',').some(s => /^(\.page |\.flat |\.page\.flat )?\.tabs$/.test(s.trim())) && /overflow(-x)?\s*:/.test(r.body)).pop();
  const visible = !!ov && /overflow(-x)?\s*:\s*visible/.test(ov.body);
  assert.ok(inset || visible, '탭 포커스 링이 overflow에 잘릴 수 있음');
});

test('칩 켜짐 색은 tokens.css 한 곳에서만 정한다', () => {
  assert.doesNotMatch(sys, /--chip-(bg|fg)-on\s*:/, 'system.css가 --chip-*-on을 다시 정함');
  assert.match(tokens, /--chip-bg-on\s*:\s*var\(--brand\)/);
});

test('탭 간격 토큰이 둘로 겹치지 않는다', () => {
  const a = /--tab-gap\s*:/.test(tokens), b = /--tab-gap-text\s*:/.test(tokens);
  assert.ok(!(a && b), '--tab-gap과 --tab-gap-text가 둘 다 있음');
});

test('호버 바탕은 토큰만 쓴다 (예외: 어두운 바탕 위 · 위험 · 주요 단추 · 세그먼트 흰 칸)', () => {
  const EXC = /toast|danger|primary|^\.nav a|nav-toggle|\.seg /;
  const bad: string[] = [];
  for (const [f, s] of [['system.css', sys], ['globals.css', glob]] as const)
    for (const r of rulesOf(s)) {
      if (!/:hover/.test(r.sel) || EXC.test(r.sel)) continue;
      const bg = (r.body.match(/background(-color)?\s*:\s*([^;]+)/) || [])[2];
      if (bg && /#[0-9a-f]{3,8}|rgba?\(|var\(--g\d|var\(--cn-\d/i.test(bg)) bad.push(`${f} ${r.sel} → ${bg.trim()}`);
    }
  assert.deepEqual(bad, []);
});
