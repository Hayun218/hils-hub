// 카드 "휴대폰 화면 전체 검수" (2026-12-08): 목록 표 두 줄 · 줄 전체 누르기 · 날짜 고르기 · 고르기 칸 화살표 · 벌점 부호 · 칩 이름표
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { dateLabel, monthCells, shiftDate, addMonth } from './dateNav.ts';
import { pointLabel, recordDetail } from './recordDetail.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const css = read('app/system.css') + read('app/globals.css');

test('달력 한 장은 달과 상관없이 늘 42칸(6주) — 달을 넘겨도 판 크기가 그대로', () => {
  for (const m of ['2027-02', '2027-04', '2026-08', '2027-05']) assert.equal(monthCells(m).length, 42, m);
  const apr = monthCells('2027-04'); // 2027-04-01 = 목요일
  assert.equal(apr.indexOf('2027-04-01'), 4);
  assert.equal(apr.filter(Boolean).length, 30);
  assert.equal(monthCells('2027-02').filter(Boolean).length, 28);
});

test('날짜 글자: 같은 해는 "4월 21일 (수)", 다른 해는 짧은 꼴 "26. 12. 8 (화)"', () => {
  assert.equal(dateLabel('2027-04-21', '2027-04-21'), '4월 21일 (수)');
  assert.equal(dateLabel('2026-12-08', '2027-04-21'), '26. 12. 8 (화)'); // 설명서 2바퀴 M2: 다른 해는 짧은 꼴
  assert.equal(shiftDate('2027-02-28', 1), '2027-03-01');
  assert.equal(shiftDate('2027-01-01', -1), '2026-12-31');
  assert.equal(addMonth('2027-12', 1), '2028-01');
  assert.equal(addMonth('2027-03', -3), '2026-12');
});

test('출석 날짜는 공통 DateNav로, 오늘 뒤는 고를 수 없다 (브라우저 기본 date 입력 없음)', () => {
  const att = read('app/records/attendance/page.tsx');
  assert.match(att, /<DateNav[^>]*max=\{today\(\)\}/);
  assert.doesNotMatch(att.slice(att.indexOf('att-date'), att.indexOf('att-date') + 600), /type="date"/);
});

test('벌점 한 건 · 고르기 항목은 "−N"(U+2212), 상점은 "+N". 저장 값은 양수 그대로', () => {
  assert.equal(pointLabel('demerit', 2), '−2');
  assert.equal(pointLabel('merit', 1), '+1');
  assert.match(recordDetail({ type: 'demerit', data: { points: 3, area: '생활' } }), /^−3점/);
  const qm = read('components/QuickMerit.tsx');
  assert.match(qm, /pointLabel\(kind, i\.points\)/);
  assert.doesNotMatch(read('app/records/life/page.tsx'), /`벌점 \$\{r\.data\.points\}`/);
});

test('목록 줄 열기는 공통 rowLink 하나: 화면에서 className="row-link"를 직접 쓰지 않는다', () => {
  const files = ['app/records/interviews/page.tsx', 'app/students/kpi/page.tsx', 'app/records/schoolrecord/page.tsx', 'app/students/plans/page.tsx',
    'app/students/monthly/page.tsx', 'app/students/page.tsx', 'app/students/admission/page.tsx', 'app/reports/page.tsx', 'app/records/diagnosis/page.tsx',
    'app/subjects/plans/page.tsx', 'app/forms/page.tsx', 'app/forms/[no]/FormWorkspace.tsx', 'app/admin/routine/page.tsx',
    'app/records/life/page.tsx', 'components/GedPanel.tsx', 'components/StudentRequests.tsx', 'app/students/safety/page.tsx'];
  for (const f of files) {
    const s = read(f);
    assert.match(s, /rowLink\(/, f);
    assert.doesNotMatch(s, /className=\{?[`"']row-link/, f);
  }
  // 입학: 이름 글자만 링크였던 줄 → 줄 전체
  assert.doesNotMatch(read('app/students/admission/page.tsx'), /<td><Link href=\{`\/students\/\$\{s\.id\}`\}><b>/);
});

test('휴대폰 두 줄 모양(.m-rows)은 대상 화면 표 모두에, 규칙은 system.css 한 곳', () => {
  const targets = ['app/records/interviews/page.tsx', 'app/students/kpi/page.tsx', 'app/records/schoolrecord/page.tsx', 'app/students/plans/page.tsx',
    'app/students/monthly/page.tsx', 'app/students/page.tsx', 'app/students/admission/page.tsx', 'app/reports/page.tsx', 'app/records/diagnosis/page.tsx',
    'app/subjects/plans/page.tsx', 'app/admin/users/page.tsx', 'components/Accounting.tsx', 'app/forms/page.tsx',
    'app/forms/[no]/FormWorkspace.tsx', 'app/admin/duty/page.tsx'];
  for (const f of targets) assert.match(read(f), /className="t [^"]*\bm-rows\b|className="t m-rows/, f);
  assert.match(read('app/system.css'), /table\.t\.m-rows tr > td\.m-end/);
  assert.match(read('app/system.css'), /table\.t\.m-rows > :is\(thead, colgroup\) \{ display: none; \}/);
});

test('고르기 칸 화살표는 한 벌: --pick-chevron을 쓰는 규칙이 하나, 다른 곳에 화살표 그림이 없다', () => {
  const uses = css.match(/var\(--pick-chevron\)/g) || [];
  assert.equal(uses.length, 1, `--pick-chevron 사용 ${uses.length}곳`);
  assert.doesNotMatch(css, /select[^{]*\{[^}]*background:[^;]*url\(/);
  assert.match(read('app/system.css'), /padding-right: calc\(var\(--sel-x\) \+ var\(--sel-i\) \+ var\(--select-icon-gap\)\)/);
});

test('칩 줄은 이름표 없이 첫 칩부터 (label은 aria-label로만)', () => {
  const ui = read('components/ui.tsx');
  const chips = ui.slice(ui.indexOf('export function FilterChips'), ui.indexOf('export function ClassFilter'));
  assert.doesNotMatch(chips, /filter-label/);
  assert.match(chips, /aria-label=\{label\}/);
});

test('메뉴 서랍: 큰 묶음은 하나만 열리고, 큰 묶음 글자가 세부보다 크다', () => {
  const shell = read('components/Shell.tsx');
  assert.match(shell, /setDrawerGroup\(isOpen \? null : n\.id\)/);
  const tok = read('app/tokens.css');
  const px = (name: string) => { const v = tok.match(new RegExp(`--${name}:\\s*var\\(--t-([a-z0-9]+)\\)`))![1]; return Number(tok.match(new RegExp(`--t-${v}:\\s*(\\d+)px`))![1]); };
  assert.ok(px('drawer-group-font') > px('drawer-leaf-font'));
});

// ── 2바퀴 보완 ──
test('2바퀴: 옆으로 밀리던 목록 표도 두 줄(.m-rows) 또는 세로 쌓기(.rows-m)로', () => {
  const two = ['app/admin/certificates/page.tsx', 'components/StaffHR.tsx', 'app/me/page.tsx', 'app/subjects/books/page.tsx', 'app/students/graduation/page.tsx',
    'components/RoadmapCompare.tsx', 'app/students/safety/page.tsx', 'app/admin/routine/page.tsx', 'components/StudentRequests.tsx', 'components/Finance.tsx'];
  for (const f of two) assert.match(read(f), /className="t [^"]*\bm-rows\b|className="t m-rows/, f);
  assert.match(read('components/Finance.tsx'), /className="t budget-t rows-m"/); // 예산 줄 입력은 세로 쌓기
  // 금액은 1줄 오른쪽(m-end), 자릿수 맞춤
  assert.match(read('app/system.css'), /td\.m-end \{[^}]*font-variant-numeric: tabular-nums/);
});

test('2바퀴: 두 줄의 빈 칸 · "-"만 있는 칸은 이름표와 함께 숨긴다 (공통: useBlankCells + data-blank)', () => {
  const sys = read('app/system.css');
  assert.match(sys, /:is\(:empty, \[data-blank\]\) \{ display: none; \}/);
  assert.doesNotMatch(sys.slice(sys.indexOf('목록 표 두 줄 (.m-rows')), /:not\(:empty\)(?!, \[data-blank\])/); // " · " 잇기도 숨긴 칸을 건너뛴다
  assert.match(read('components/Shell.tsx'), /useBlankCells\(\)/);
});

test('2바퀴: 새 시트 클래스가 예전 이름(성적 목록 .sheet-list)과 겹치지 않는다', () => {
  const ui = read('components/ui.tsx');
  assert.doesNotMatch(ui, /"sheet-list"|className="sheet"|sheet-bg/);
  const sys = read('app/system.css');
  assert.doesNotMatch(sys.replace(/\.grade-side \.sheet-list[^\n]*/g, ''), /\.sheet-list/);
  assert.match(ui, /picker-check/); // 고른 줄 오른쪽 체크
});

test('2바퀴: 막힌 아이콘 단추는 상자 없이 흐린 아이콘', () => {
  assert.match(read('app/system.css'), /\.btn\.icon:disabled, \.btn\.icon\[aria-disabled="true"\] \{ background: none; box-shadow: none;/);
});

test('2바퀴: 고르기 줄 select = 칩 높이 (토큰 하나), 양식 안 select는 빼고', () => {
  const tok = read('app/tokens.css');
  assert.match(tok, /--pick-h: var\(--chip-h\);/);
  assert.match(read('app/system.css'), /:is\(\.pick, \.year-pick, \.report-bar, \.period-bar, \.filter-bar, \.toolbar\) select[^{]*\.qm-box \*[^{]*\{[^}]*height: var\(--pick-h\)/);
});

test('2바퀴: 로그인 칸은 아이디(운영 · 시안 같음), 이메일 낱말 없음', () => {
  const a = read('components/AuthScreen.tsx');
  assert.match(a, /<label className="field">아이디\s*<input type="text"/);
  assert.doesNotMatch(a, /이메일/);
  assert.match(read('lib/auth.tsx'), /toEmail\(email\)/);
});

test('2바퀴: 성적은 목록 한 단, 줄 바로 아래 점수표 · 평균은 위 요약 한 줄 · 표는 내용만큼 폭', () => {
  const g = read('app/records/grades/page.tsx');
  assert.doesNotMatch(g, /320px minmax/);
  assert.doesNotMatch(g, /왼쪽에서|오른쪽 위/);
  assert.doesNotMatch(g, />평균<\/td>/);
  assert.match(g, /className="summary-line score-avg"/);
  assert.match(g, /<ExpandItem /); // 줄 아래 펼침은 공통 부품(useExpand · ExpandItem)
  assert.match(read('components/ui.tsx'), /aria-expanded=\{open\}/);
  assert.match(read('app/system.css'), /table\.t\.score-table \{ width: auto; min-width: 0; \}/);
});

test('휴대폰 탭 짧은 이름: 쿼터 성장 목표는 짧은 이름 · 긴 이름 짝, 읽기용 이름은 긴 이름', () => {
  const ui = read('components/ui.tsx');
  assert.match(ui, /short\?: string/);
  assert.match(ui, /aria-label=\{i\.short \?/);
  assert.match(read('app/students/kpi/page.tsx'), /'미작성 · 작성 중 · 반려': '작성'/);
});


test('교직원 목록은 줄 아래 펼침(성적과 같은 부품), 창 상세 없음 · 재직 상태 칩(숫자)', () => {
  const p = read('app/admin/staff/page.tsx');
  assert.match(p, /<ExpandItem /);
  assert.doesNotMatch(p, /className="modal-bg" data-autosave/);
  assert.match(p, /<FilterChips label="재직 상태".*counts=\{counts\}/);
  assert.match(read('components/CertIssue.tsx'), /발급일<input type="date"/);
});
