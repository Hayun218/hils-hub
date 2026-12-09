// B-61 학생 화면 웹 중심 · 로딩 표시 (+ B-15 · B-09-6·7 흡수, 하윤 12/9). 매니저만 고친다.
// 근거: 학생은 휴대폰이 없고 노트북 웹으로만 쓴다. 지금 학생 화면은 본문 최대 720 · 자체 제목(stu-title)이라
// 교사 화면(.page.flat 최대 1200 · PageHead)과 틀이 다르다. 휴대폰(≤760) 아래 탭 배치는 그대로 둔다.
// 화면으로만 볼 것(착수안 "브라우저 확인"): 1280 · 1440 나란히 비교, 학생 찾기 뒤 깜빡임 0, 탭 포커스 링 여백, 흔들림 측정.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const raw = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const css = (p: string) => raw(p).replace(/\/\*[\s\S]*?\*\//g, '');
const sys = css('app/system.css');
const home = raw('components/StudentHome.tsx');
const rulesOf = (s: string) => [...s.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({ sel: m[1].trim().split('\n').pop()!.trim(), body: m[2] }));
const walk = (d: string): string[] => fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })
  .flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : /\.tsx$/.test(e.name) ? [path.join(d, e.name)] : []);

test('학생 화면 본문은 교사 화면과 같은 틀(.page.flat)을 쓴다', () => {
  assert.match(home, /className=["'`][^"'`]*\bpage flat\b/, 'StudentHome 본문에 page flat 틀이 없음');
});

test('학생 화면 본문 폭을 720으로 따로 좁히지 않는다 (교사 화면 폭 규칙 하나)', () => {
  const bad = rulesOf(sys).filter(r => /\.stu-main/.test(r.sel) && /max-width\s*:[^;]*720px/.test(r.body)).map(r => r.sel);
  assert.deepEqual(bad, []);
});

test('학생 화면 제목은 교사 화면과 같은 PageHead를 쓴다 (stu-title 없음)', () => {
  assert.match(home, /<PageHead\b/, 'StudentHome이 PageHead를 쓰지 않음');
  const left = walk('components').filter(f => /className=["'`][^"'`]*\bstu-title\b/.test(raw(f)));
  assert.deepEqual(left, [], 'stu-title을 아직 쓰는 파일');
});

test('휴대폰(≤760 또는 ≤1000) 학생 아래 탭 배치는 그대로 남는다', () => {
  const m = [...sys.matchAll(/@media[^{]*max-width:\s*(760|1000)px[^{]*\{([\s\S]*?)\n\}/g)].map(x => x[2]).join('\n');
  assert.match(m, /\.stu-nav\s*\{[^}]*position:\s*fixed/, '아래 탭 고정 배치가 사라짐');
  assert.match(m, /\.stu-nav\s*\{[^}]*grid-auto-flow:\s*column/, '아래 탭 가로 배치가 사라짐');
});

test('로딩 표시는 ui.tsx 공통 부품 하나(PageLoading)로 쓴다', () => {
  assert.match(raw('components/ui.tsx'), /export function PageLoading\b/);
  assert.match(home, /<PageLoading\b/, '학생 화면 첫 불러오기가 공통 로딩 표시를 쓰지 않음');
});

test('학생 상세는 데이터가 오기 전에 "찾을 수 없습니다" 대신 로딩 표시를 낸다', () => {
  const src = raw('app/students/[id]/page.tsx');
  const load = src.search(/!hub\.loaded[\s\S]{0,40}PageLoading|PageLoading[\s\S]{0,80}!hub\.loaded/);
  const notFound = src.indexOf('학생을 찾을 수 없습니다');
  assert.ok(load >= 0, '학생 상세에 hub.loaded 로딩 처리가 없음');
  assert.ok(notFound < 0 || load < notFound, '로딩 처리가 "찾을 수 없습니다"보다 뒤에 있음');
});

test('화면의 Suspense는 빈 화면 대신 로딩 표시를 fallback으로 둔다', () => {
  const bad = walk('app').filter(f => /<Suspense>/.test(raw(f)));
  assert.deepEqual(bad, [], 'fallback 없는 <Suspense>');
});

test('마이페이지 증명서 신청 줄은 휴대폰 폭에서 넘치지 않게 줄을 바꾼다', () => {
  const m = [...sys.matchAll(/@media[^{]*max-width:\s*760px[^{]*\{([\s\S]*?)\n\}/g)].map(x => x[1]).join('\n');
  assert.match(m, /\.me-cert[^{]*\{[^}]*flex-wrap:\s*wrap/, '휴대폰 폭 .me-cert 줄바꿈 규칙 없음');
});

// 범위 추가(개발자 12/9 B-61 중): "미납내역만 또 연한 색상이네 디자인 통일성!" → 탭은 건수 0이어도 흐리게 하지 않는다.
test('목록 탭(ListTabs)은 0건이어도 글자색을 흐리게 바꾸지 않는다', () => {
  assert.doesNotMatch(raw('components/ui.tsx'), /count === 0 \? ' empty'/, 'ListTabs가 0건에 empty 클래스를 붙임');
  const dim = rulesOf(sys).concat(rulesOf(css('app/globals.css'))).filter(r => /\.(list-)?tabs[^{]*\.empty/.test(r.sel) && /color\s*:/.test(r.body)).map(r => r.sel);
  assert.deepEqual(dim, []);
});

// 범위 변경(개발자 12/9 "학생은 너무 없어보이는 디자인… 위쪽에 메뉴를 두는 식으로 교사용 페이지랑 유사한 느낌" + "본인의 졸업 단계도 확인할 수 있도록"):
// 데스크톱 학생 메뉴는 왼쪽 메뉴가 아니라 교직원과 같은 위 막대 탭, 홈은 대시보드형, 졸업 단계(초등 수료 → 중등 수료 → 고등 졸업) 표시.
test('데스크톱 학생 메뉴는 교직원과 같은 위 막대 탭 모양(topnav-tabs)을 쓴다', () => {
  assert.match(home, /className=["'`{][^"'`]*\btopnav-tabs\b/, 'StudentHome에 위 막대 탭(topnav-tabs)이 없음');
});

test('데스크톱 학생 틀에 왼쪽 메뉴 칸(--side-w)이 없다', () => {
  const desk = sys.replace(/@media[^{]*max-width[^{]*\{[\s\S]*?\n\}/g, '');
  const bad = rulesOf(desk).filter(r => r.sel.split(',').some(x => x.trim() === '.stu') && /grid-template-columns\s*:[^;]*--side-w/.test(r.body)).map(r => r.sel);
  assert.deepEqual(bad, []);
});

test('학생 화면에서 본인의 졸업 단계(초등 수료 · 중등 수료 · 고등 졸업)를 볼 수 있다', () => {
  assert.match(home, /\b(TRACK_LABEL|TRACKS)\b/, 'StudentHome이 졸업 단계(lib/graduation TRACKS · TRACK_LABEL)를 쓰지 않음');
});

// 범위 추가(개발자 12/9 "로딩 화면 디자인 시스템으로 만들어서 앱에서 학생찾기할때 가만히 있는 화면 없도록"):
// 로딩은 글자 한 줄이 아니라 디자인 시스템 부품(토큰으로 그린 뼈대), 화면을 옮길 때 바로 보이고(App Router loading), 학생 찾기는 누르자마자 반응한다.
test('PageLoading은 system.css의 디자인 시스템 모양(.page-loading)으로 그린다', () => {
  assert.match(raw('components/ui.tsx'), /function PageLoading[\s\S]{0,400}page-loading/, 'PageLoading에 .page-loading 모양이 없음');
  const r = rulesOf(sys).filter(x => /\.page-loading/.test(x.sel));
  assert.ok(r.length > 0, 'system.css에 .page-loading 규칙 없음');
  assert.deepEqual(r.filter(x => /#[0-9a-f]{3,8}\b|rgba?\(/i.test(x.body)).map(x => x.sel), [], '.page-loading에 하드코딩 색');
});

test('로딩 움직임은 동작 줄이기 설정을 따른다 (prefers-reduced-motion)', () => {
  assert.match(sys, /prefers-reduced-motion[^{]*\{[\s\S]*?\.page-loading/, '.page-loading 움직임 줄이기 규칙 없음');
});

test('화면을 옮기는 동안 바로 로딩이 보인다 (app/loading.tsx → PageLoading)', () => {
  const f = 'app/loading.tsx';
  assert.ok(fs.existsSync(path.join(ROOT, f)), 'app/loading.tsx 없음');
  assert.match(raw(f), /PageLoading/);
});

test('학생 찾기에서 학생을 고르면 기다리는 동안 반응을 보인다 (useTransition · 대기 표시)', () => {
  const sh = raw('components/Shell.tsx');
  assert.match(sh, /useTransition|startTransition/, 'Shell 학생 찾기 이동에 전환 대기 처리가 없음');
});

// 범위 추가(개발자 12/9 "마이페이지 가는것도 그렇고 큰 프레임은 교사용 페이지랑 유사하게 학생용 앱 디자인도"):
// 학생도 오른쪽 위 프로필 → 마이페이지(내 계정: 이름 · 반 · 비밀번호 · 로그아웃), 휴대폰 틀도 교직원과 같은 위 막대 · 아래 탭 모양.
test('학생 화면에 교직원과 같은 프로필 → 마이페이지가 있다', () => {
  assert.match(home, /마이페이지/, 'StudentHome에 마이페이지가 없음');
});

// 범위 추가(개발자 12/9 "기록 성장 이런 용어들도 공통 용어로 맞춰줘 쿼터 성장 기록 같은거 이전 내역도 볼 수 있어야 하고"):
// 학생 메뉴 이름은 교직원 메뉴(lib/menu.ts)와 같은 낱말을 쓴다. 단 「학생 자료」는 학생 본인 화면이라 어색 → 「학습 기록」(독서록 · 자료 · 성적) (개발자 12/9 "학생자료라고 하면 안돼지 학생 것인데 본인 거잖아").
test('학생 메뉴 이름은 교직원 메뉴와 같은 공통 용어를 쓴다 (「기록」 · 「성장」 · 「계획」 단독 탭 없음)', () => {
  for (const w of ['쿼터 성장 목표', '주간 계획', '학습 기록', '졸업 요건']) assert.ok(home.includes(`'${w}'`) || home.includes(`"${w}"`), `학생 메뉴에 「${w}」 없음`);
  const tabs = home.match(/type Tab\s*=([^;]+);/);
  assert.ok(tabs, 'Tab 타입을 못 찾음');
  for (const w of ['기록', '성장', '계획']) assert.doesNotMatch(tabs![1], new RegExp(`'${w}'`), `탭 이름 「${w}」가 남음`);
});
