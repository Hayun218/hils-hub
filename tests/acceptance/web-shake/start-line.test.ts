// B-14 범위 추가 (하윤 12/9 "알약 버튼과 언더바 버튼 적절히 되어야 할것 같네 우선 반영해줘"). 매니저만 고친다.
// 원칙: 바탕이 늘 보이는 것(칩)은 상자 끝을, 바탕이 없는 것(화면 안 탭 · ‹ 아이콘)은 글자를 본문 시작선에.
// 호버 때 없던 상자가 새로 생기지 않는다. 매니저 측정(12/9): 제목 0 · ‹ +10 · 칩 +12 · 탭 +14.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const css = fs.readFileSync(path.join(ROOT, 'app/system.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const tokens = fs.readFileSync(path.join(ROOT, 'app/tokens.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
// 미디어 쿼리 밖(데스크톱 기본) 규칙만: 단순히 @media 블록을 지운다
const stripMedia = (s: string) => { let out = '', i = 0; while (i < s.length) { const m = s.indexOf('@media', i); if (m < 0) { out += s.slice(i); break; } out += s.slice(i, m); let j = s.indexOf('{', m), d = 1; j++; while (d && j < s.length) { if (s[j] === '{') d++; else if (s[j] === '}') d--; j++; } i = j; } return out; };
const rules = [...stripMedia(css).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({ sel: m[1].trim(), body: m[2] }));
const lastWith = (want: RegExp, prop: string) => rules.filter(r => r.sel.split(',').some(s => want.test(s.trim())) && new RegExp(`(^|;|\\s)${prop}\\s*:`).test(r.body)).pop();
const val = (body: string, prop: string) => (body.match(new RegExp(`(?:^|;|\\s)${prop}\\s*:\\s*([^;]+)`)) || [])[1]?.replace('!important', '').trim();
const noFill = (v?: string) => !v || /^(none|transparent|0)$/.test(v);

test('화면 안 탭: 고른 탭은 바탕 없이 deep 밑줄', () => {
  const bg = lastWith(/^(\.page )?(\.flat )?\.tabs button\.on$/, 'background');
  assert.ok(noFill(bg && val(bg.body, 'background')), `고른 탭 바탕: ${bg && val(bg.body, 'background')}`);
  const ul = lastWith(/^(\.page )?(\.flat )?\.tabs button\.on$/, 'border-bottom(-color)?');
  assert.ok(ul && /var\(--brand\)/.test(ul.body), '고른 탭 밑줄이 deep(--brand)이 아님');
});

test('화면 안 탭: 호버 때 상자가 생기지 않는다 (글자색만)', () => {
  const h = lastWith(/^(\.page )?(\.flat )?\.tabs button:hover/, 'background');
  assert.ok(noFill(h && val(h.body, 'background')), `호버 바탕: ${h && val(h.body, 'background')}`);
});

test('화면 안 탭: 좌우 안쪽 여백 0 — 글자 = 상자, 첫 탭 글자가 본문 시작선', () => {
  const p = lastWith(/^(\.page )?(\.flat )?\.tabs button$/, 'padding');
  const v = p && val(p.body, 'padding');
  assert.ok(v, '탭 padding 규칙 없음');
  const parts = v!.split(/\s+/);
  const lr = parts.length === 1 ? parts[0] : parts[1];
  assert.equal(lr, '0', `탭 좌우 padding: ${v}`);
});

test('칩: 안 고른 칩도 바탕이 늘 보인다 (단추로 읽힘)', () => {
  const v = (tokens.match(/--chip-bg\s*:\s*([^;]+);/) || [])[1]?.trim();
  assert.ok(v && !noFill(v), `--chip-bg: ${v}`);
});

test('날짜 ‹ 아이콘: 줄 맨 앞 아이콘을 시작선에 맞추고 호버 면은 바깥으로 (음수 margin-left)', () => {
  const r = rules.find(x => /\.date-nav\s*>[^,]*:first-child/.test(x.sel) && /margin-left\s*:\s*calc\(\s*-1/.test(x.body));
  assert.ok(r, '.date-nav > …:first-child { margin-left: calc(-1 * …) } 규칙이 없음');
});

test('DESIGN.md에 옛 규칙 "밑줄 없는 알약"(화면 안 탭)이 남아 있지 않다', () => {
  const d = fs.readFileSync(path.join(ROOT, 'DESIGN.md'), 'utf8');
  assert.doesNotMatch(d, /화면 안 탭은 밑줄 없는 알약/);
});
