// 디자인 검수 묶음 1 ⑩: 누르기 · 올리기 · 고르기(상태 규칙)가 크기를 바꾸지 않는다 — CSS를 읽는 정적 시험.
// 상태 규칙 = :hover · :active · :focus(-visible/-within) · .on · .active · [aria-expanded|selected|pressed] · :checked · :disabled
// 크기 속성 = 글자 크기 · 여백 · 테두리 두께 · 폭 · 높이 · 줄 높이 · 사이 · scale · 선 굵기
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const FILES = ['app/tokens.css', 'app/system.css', 'app/globals.css'];

// 고정 서식(모양을 바꾸지 않는 원본 양식)과 학생 화면(이 묶음 밖)은 뺀다
const FIXED = /\.(poster|tt-card|tt-block|duty-sheet|rs|paper|re-paper|form-doc|cal-poster|paper-table|paper-sec|ff|ff-input|ff-choice|rm-cell|rm-grid|stu|stu-[\w-]+)\b/;
const STATE = /:hover|:active|:focus|\.on\b|\.active\b|\[aria-(expanded|selected|pressed)|:checked|:disabled/;
const SIZE = /(?:^|[;{\s])(font-size|padding(?:-\w+)?|margin(?:-\w+)?|border(?:-(?:top|bottom|left|right))?(?:-width)?|width|height|min-width|min-height|max-width|max-height|line-height|gap|row-gap|column-gap|stroke-width)\s*:\s*([^;]+)/g;

// 일부러 남긴 굵기 변화: 줄 전체 폭을 쓰는 메뉴 항목 · 펼침 목록 항목(옆에 밀릴 것이 없음),
// 아래 탭(항목이 같은 폭), 칩(평소에도 600 = 같은 굵기), 과목 목록(줄 전체 폭).
// 위쪽 1단계 탭(.topnav · .topnav-tabs · .tab-wrap)은 예외가 아니다 — 탭 줄은 화면이 바뀌어도 남으니 600 고정 (reviewer P2-1)
// 화면 안 탭 · 세그먼트(.tabs · .seg · .lvl-tabs)는 예외가 아니다 — 고를 때도 평소와 같은 600 (디자인 검수 묶음 1 (마))
const WEIGHT_OK = [
  '.nav a.on', '.tab-menu a.on', '.tabbar a.on',
  '.chip.on', '.filter-chips button.on', '.class-filter button.on', '.filter-chips button[aria-pressed="true"]',
  '.subj-item.on', 'span.ff-choice.on',
];
const weightOk = (sel: string) => WEIGHT_OK.includes(sel);

test('화면 안 탭 · 세그먼트는 고를 때 굵기가 바뀌지 않는다', () => {
  for (const f of FILES) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.doesNotMatch(src, /(^|[,}\s])(\.flat )?\.(tabs|seg|lvl-tabs)( |\.att )?button\.on[^{]*\{[^}]*font-weight/m, f);
  }
});

type Hit = { file: string; line: number; sel: string; prop: string; value: string };

function stateRules(file: string): Hit[] {
  const src = fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' '));
  const hits: Hit[] = [];
  for (const m of src.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sel = m[1].trim();
    if (sel.startsWith('@') || !STATE.test(sel)) continue;
    const line = src.slice(0, m.index! + m[1].length).split('\n').length;
    for (const part of sel.split(',').map(x => x.trim())) {
      if (!STATE.test(part) || FIXED.test(part) || part.includes('::')) continue; // 가상 요소(밑줄 · 표시)는 흐름 밖 장식
      for (const p of m[2].matchAll(SIZE)) hits.push({ file, line, sel: part, prop: p[1], value: p[2].trim() });
      for (const p of m[2].matchAll(/(?:^|[;{\s])(font-weight)\s*:\s*([^;]+)/g)) {
        if (!weightOk(part)) hits.push({ file, line, sel: part, prop: p[1], value: p[2].trim() });
      }
      for (const p of m[2].matchAll(/transform\s*:\s*([^;]*scale[^;]*)/g)) hits.push({ file, line, sel: part, prop: 'transform', value: p[1] });
    }
  }
  return hits;
}

test('상태 규칙이 크기 속성을 바꾸지 않는다 (고정 서식 · 학생 화면 제외, 굵기 예외는 이름으로)', () => {
  const hits = FILES.flatMap(stateRules).map(h => `${h.file}:${h.line} ${h.sel} { ${h.prop}: ${h.value} }`);
  assert.deepEqual(hits, []);
});

test('transition: all 이 없다 (색 · 바탕 · 그림자 · 불투명도만)', () => {
  for (const f of FILES) assert.doesNotMatch(fs.readFileSync(path.join(ROOT, f), 'utf8'), /transition\s*:\s*all\b/, f);
});

test('휴대폰 두 번 누르기 확대 방지는 누르는 것에만, 화면 확대 자체는 막지 않는다', () => {
  const sys = fs.readFileSync(path.join(ROOT, 'app/system.css'), 'utf8');
  assert.match(sys, /touch-action:\s*manipulation/);
  assert.match(sys, /-webkit-text-size-adjust:\s*100%/);
  const layout = fs.readFileSync(path.join(ROOT, 'app/layout.tsx'), 'utf8');
  assert.doesNotMatch(layout, /user-scalable\s*[:=]\s*(no|false|0)|userScalable\s*:\s*false|maximumScale\s*:\s*1\b/);
});

test('표 줄 hover는 누를 수 있는 줄(tr.row-link) 공통 규칙 한 곳만: 칸마다 칠하는 tr:hover td 배경이 없다', () => {
  for (const f of FILES) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const bad = [...src.matchAll(/([^{}]*tr(?:\.[\w-]+)*:hover[^{]*)\{([^}]*)\}/g)]
      .filter(m => /\btd\b|>\s*:(first|last)-child/.test(m[1]) && /background|box-shadow/.test(m[2]) && !/::before/.test(m[1]))
      .map(m => m[1].trim());
    assert.deepEqual(bad, [], f);
  }
  const sys = fs.readFileSync(path.join(ROOT, 'app/system.css'), 'utf8');
  assert.match(sys, /\.t tr\.row-link:hover > td:first-child::before \{ background: var\(--row-hover\)/);
});
