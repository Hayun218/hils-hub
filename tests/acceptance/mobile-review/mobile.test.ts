// 휴대폰 화면 전체 검수 (하윤 착수 승인 2026-12-08, .claude/approved/mobile-review.md)
// 화면으로만 확인되는 기준(390 · 360 폭 옆으로 밀림 없음, 이름 겹침 없음, 아래 목록 열고 닫기)은 브라우저 확인.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');

/** @media 블록 안의 규칙 [조건, 선택자, 본문] 을 모두 꺼낸다 (주석 제거 후 중괄호 짝 맞추기) */
function mediaRules(css: string): [string, string, string][] {
  css = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out: [string, string, string][] = [];
  const re = /@media([^{]*)\{/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(css))) {
    let depth = 1, i = re.lastIndex;
    const start = i;
    while (i < css.length && depth) { if (css[i] === '{') depth++; else if (css[i] === '}') depth--; i++; }
    const body = css.slice(start, i - 1);
    for (const r of body.matchAll(/([^{}]+)\{([^{}]*)\}/g)) out.push([m[1].trim(), r[1].trim(), r[2]]);
    re.lastIndex = i;
  }
  return out;
}
const isPhone = (cond: string) => { const w = cond.match(/max-width:\s*(\d+)px/); return !!w && Number(w[1]) <= 760; };
const FIXED = /tt-|poster|duty|cal-|\.rs\b|paper|form-doc/;

test('휴대폰 폭에서 목록 표를 넓이 고정으로 옆으로 밀지 않는다 (table min-width 400px 이상 없음, 고정 서식 제외)', () => {
  const hits: string[] = [];
  for (const f of ['app/system.css', 'app/globals.css']) {
    for (const [cond, sel, body] of mediaRules(read(f))) {
      if (!isPhone(cond) || !/table/.test(sel)) continue;
      const mw = body.match(/min-width:\s*(\d+)px/);
      if (mw && Number(mw[1]) >= 400 && !FIXED.test(sel.replace(/:not\((?:[^()]|\([^()]*\))*\)/g, ''))) hits.push(`${f}: ${sel} { min-width: ${mw[1]}px }`);
    }
  }
  assert.deepEqual(hits, []);
});

test('휴대폰 아래 탭은 출석 · 생활 기록 · 홈 · 학생 찾기 · 메뉴 순서다 (홈 가운데, "더보기" 없음)', () => {
  const shell = read('components/Shell.tsx');
  const tabbar = shell.slice(shell.indexOf('className="tabbar'), shell.indexOf('</nav>', shell.indexOf('className="tabbar')));
  const block = shell.slice(shell.indexOf('const TABBAR'));
  const labels = [...block.slice(0, block.indexOf('];')).matchAll(/label:\s*'([^']+)'/g)].map(x => x[1]);
  // TABBAR 배열 + 탭 막대 안에 직접 쓴 단추 글자
  const inline = [...tabbar.matchAll(/<span>([^<{]+)<\/span>/g)].map(x => x[1]);
  const all = [...labels, ...inline];
  const WANT = ['출석', '생활 기록', '홈', '학생 찾기', '메뉴'];
  assert.deepEqual(all.filter(l => WANT.includes(l)), WANT, `아래 탭 글자: ${all.join(', ')}`);
  assert.ok(!all.includes('더보기') && !all.includes('일정') && !all.includes('학생'), `빠져야 할 탭이 남음: ${all.join(', ')}`);
});

test('휴대폰 학생 고르기는 공통 부품 하나로 학생 자료 · 졸업 요건 · 아래 탭 학생 찾기가 함께 쓴다', () => {
  const ui = read('components/ui.tsx');
  assert.match(ui, /export function StudentPicker\b/, 'components/ui.tsx에 StudentPicker가 없음');
  for (const f of ['components/GradRecords.tsx', 'components/Shell.tsx']) assert.match(read(f), /StudentPicker/, `${f}가 StudentPicker를 쓰지 않음`);
  const grad = read('app/students/graduation/page.tsx');
  assert.match(grad, /StudentPicker/, '졸업 요건 현황이 StudentPicker를 쓰지 않음');
});
