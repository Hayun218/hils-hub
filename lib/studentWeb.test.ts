// B-61 학생 화면 웹 중심 · 로딩 표시 (+ B-15 탭 포커스 링 · B-09-6·7 마이페이지). 인수 시험 밖 완료 기준 확인.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const raw = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const css = (p: string) => raw(p).replace(/\/\*[\s\S]*?\*\//g, '');
const sys = css('app/system.css');
const media = (w: string) => [...sys.matchAll(new RegExp(`@media[^{]*${w}[^{]*\\{([\\s\\S]*?)\\n\\}`, 'g'))].map(x => x[1]).join('\n');

test('PageLoading 문구는 lib/messages.ts LOADING 하나', () => {
  assert.match(raw('lib/messages.ts'), /export const LOADING = '불러오는 중…'/);
  assert.match(raw('components/ui.tsx'), /export function PageLoading\(\)[\s\S]{0,300}\{LOADING\}/);
});

test('학생을 id로 찾는 화면은 데이터가 오기 전에 "찾을 수 없음" 대신 로딩 표시', () => {
  for (const f of ['app/students/[id]/page.tsx', 'app/students/kpi/[id]/page.tsx', 'app/admin/finance/student/[id]/page.tsx']) {
    const src = raw(f);
    const load = src.indexOf('if (!hub.loaded) return <PageLoading />');
    const nf = src.indexOf('if (!s) return');
    assert.ok(load >= 0 && load < nf, f);
  }
});

test('학생 화면 컴퓨터 틀: 교직원과 같은 위 막대(.topnav 공통 규칙), 왼쪽 메뉴 · 학생 휴대폰 막대는 숨김', () => {
  const d = media('min-width:\\s*1001px');
  assert.match(d, /:is\(\.app, \.stu\) > \.topnav \{[^}]*position:\s*sticky/);
  assert.match(d, /\.stu-top, \.stu > \.stu-nav \{[^}]*display:\s*none/);
  assert.match(raw('components/StudentHome.tsx'), /className="topnav no-print"[\s\S]{0,200}topnav-brandcell/);
});

test('학생 프로필은 교직원과 같은 profile-btn · profile-menu, 마이페이지 · 로그아웃', () => {
  const h = raw('components/StudentHome.tsx');
  for (const c of ['profile-btn', 'profile-menu', 'profile-head']) assert.match(h, new RegExp(`className="${c}"`));
  assert.match(h, />마이페이지</);
  assert.match(h, /className="me-dl"/);
});

test('학생 홈: 두 칸(할 일 · 피드백 | 일정 · 출결) → 졸업 단계 (할 일이 맨 위)', () => {
  const h = raw('components/StudentHome.tsx');
  const home = h.slice(h.indexOf('function Home('), h.indexOf('function GradStages('));
  // 카드는 공통 Card 부품(title)으로 (B-61)
  const order = ['"dash-grid"', 'title="할 일"', '피드백`}', 'title="다가오는 일정"', 'title="올해 출결"', '<h2>졸업 단계'].map(x => home.indexOf(x));
  assert.ok(order.every(i => i >= 0), String(order));
  assert.deepEqual([...order].sort((a, b) => a - b), order);
});

test('학생에게 보내는 학사일정은 상담 · 검정고시를 빼고 메모(note) 없이', () => {
  const v = raw('lib/studentView.ts');
  assert.match(v, /calendar: upcoming\(today\(\), 5, \(h\.calendar \|\| \[\]\)\.filter\(e => e\.kind !== '상담' && e\.kind !== '검정고시'\)\)\.map\(e => \(\{ start: e\.start, end: e\.end, title: e\.title, kind: e\.kind \}\)\)/);
});

test('휴대폰 학생 아래 탭은 교직원 .tabbar 부품, 아래 여백은 .page 하나', () => {
  assert.match(raw('components/StudentHome.tsx'), /className="stu-nav tabbar no-print"/);
  assert.match(media('max-width:\\s*760px'), /\.stu \{ padding-bottom: 0; \}/);
});

test('학생 찾기 이동은 useTransition으로, 기다리는 동안 본문 자리에 PageLoading', () => {
  const sh = raw('components/Shell.tsx');
  assert.match(sh, /startNav\(\(\) => router\.push\(`\/students\/\$\{id\}`\)\)/);
  assert.match(sh, /navPending \? <PageLoading \/> : children/);
});

test('학생 화면 본문은 .stu-page 안에서 구역 사이 --section-gap, 머리 → 첫 내용 = --page-head-gap', () => {
  assert.match(sys, /\.stu-page \{[^}]*gap:\s*var\(--section-gap\)/);
  assert.match(sys, /\.stu-page > \.page-head \{[^}]*calc\(var\(--page-head-gap\) - var\(--section-gap\)\)/);
});

test('탭 포커스 링: 글자에서 --tab-focus-gap 떨어진 의사 요소, 탭 상자 좌우 안쪽은 0 그대로', () => {
  assert.match(sys, /\.tabs button:focus-visible::before[^{]*\{[^}]*inset:\s*0 calc\(var\(--tab-focus-gap\) \* -1\)/);
  assert.match(raw('app/tokens.css'), /--tab-focus-gap:\s*\d+px/);
  assert.match(media('max-width:\\s*760px'), /\.tabs, \.page \.tabs, \.flat \.tabs \{ margin-inline: calc\(var\(--tab-focus-gap\) \* -1\); padding-inline: var\(--tab-focus-gap\); \}/);
});

test('마이페이지 휴대폰: 항목-값은 한 줄에 하나, 증명서 칸은 가로 꽉', () => {
  const m = media('max-width:\\s*760px');
  assert.match(m, /\.me-dl \{[^}]*grid-template-columns:\s*minmax\(0, 1fr\)/);
  assert.match(m, /\.me-cert select, \.me-cert input \{[^}]*flex:\s*1 1 100%/);
});

test('탭 포커스 링이 어느 폭에서도 잘리지 않는다: ≥761 탭 줄 overflow visible, ≤760 가로 넘김 탭 줄은 padding-inline ≥ --tab-focus-gap', () => {
  assert.match(media('min-width:\\s*761px'), /\.tabs, \.page \.tabs, \.flat \.tabs \{ overflow: visible; \}/);
  const m = media('max-width:\\s*760px');
  assert.match(m, /\.tabs, \.page \.tabs, \.flat \.tabs \{[^}]*overflow-x:\s*auto/);
  assert.match(m, /\.tabs, \.page \.tabs, \.flat \.tabs \{[^}]*padding-inline:\s*var\(--tab-focus-gap\)/);
});

test('학생 메뉴: 위 막대 탭 5개(홈 빼고) 순서, 아래 탭은 홈 가운데 5칸', () => {
  const h = raw('components/StudentHome.tsx');
  const tabs = [...h.slice(h.indexOf('const TABS:')).matchAll(/\{ key: '([^']+)'(, bar: true)?/g)].slice(0, 6).map(m => [m[1], !!m[2]] as const);
  assert.deepEqual(tabs.filter(([k]) => k !== '홈').map(([k]) => k), ['주간 계획', '쿼터 성장 목표', '학습 기록', '졸업 요건', '요청']);
  assert.deepEqual(tabs.filter(([, b]) => b).map(([k]) => k), ['주간 계획', '쿼터 성장 목표', '홈', '학습 기록', '요청']);
  assert.doesNotMatch(h, /['"]학생 자료['"]/);
});


test('학생 위 막대 탭은 누르면 바로 이동: 세부 메뉴(tab-wrap · tab-menu) · 세부 메뉴용 구역 id 없음', () => {
  const src = raw('components/StudentHome.tsx') + raw('components/StudentKpi.tsx');
  assert.doesNotMatch(src, /tab-wrap|tab-menu|subsOf|goSub/);
  assert.doesNotMatch(src, /id="stu-(plan-past|kpi-past|grad-stage|grad-req|req-kinds|req-list)"/);
});

test('학생 화면 단추는 명사형: 「~하기 · ~할게요 · ~해요 · 고르기 · 더하기 · 빼기 · 지우기 · 바꾸기 · 고치기」 꼴 없음', () => {
  const bad = /(하기|할게요|해요|고르기|더하기|빼기|지우기|바꾸기|고치기)$/;
  const found: string[] = [];
  for (const f of ['components/StudentHome.tsx', 'components/StudentKpi.tsx', 'components/StudentReflection.tsx', 'components/StudentRequests.tsx']) {
    const src = raw(f);
    for (const m of src.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)) {
      const aria = /aria-label=["']([^"']+)["']/.exec(m[0])?.[1];
      // 단추 안 글자: 태그 밖 글자 + 따옴표 문자열(삼항 · 기본값)
      const texts = [aria, ...m[2].split(/<[^>]*>|\{|\}/).map(x => x.trim()), ...[...m[2].matchAll(/'([^']+)'/g)].map(x => x[1])];
      for (const t of texts) if (t && /[가-힣]/.test(t) && bad.test(t.trim())) found.push(`${f}: ${t.trim()}`);
    }
  }
  assert.deepEqual(found, []);
});

test('학생 화면 단추는 교직원 부품(.btn · .btn.primary · .linklike · .chip): 따로 만든 stu-cta · stu-ghost · stu-link · stu-chip 없음', () => {
  for (const f of ['components/StudentHome.tsx', 'components/StudentKpi.tsx', 'components/StudentReflection.tsx', 'components/StudentRequests.tsx', 'components/PlanWeeks.tsx']) {
    assert.doesNotMatch(raw(f), /\bstu-(cta|ghost|link|chip)\b/, f);
  }
  assert.doesNotMatch(sys, /\.stu-(cta|ghost|link|chip|kpi-plan)\b/, 'system.css에 학생 전용 단추 규칙이 남음');
});

test('주간 계획 주 고르기 · 화면 안 탭(현재 주 | 주차별 기록): 고친 것이 있으면 학생 버리기 확인(lib/messages STUDENT_ASK_DISCARD_*)을 거쳐 바꾼다', () => {
  const src = raw('components/StudentHome.tsx');
  assert.match(src, /onChange=\{pickWeek\}/);
  assert.match(src, /const guarded = [^\n]*if \(dirtyRef\.current\) setAskGo/);
  assert.match(src, /const pickWeek = [^\n]*guarded\(/);
  assert.match(src, /const pickView = [^\n]*guarded\(/);
  assert.match(src, /<ListTabs items=\{\[\{ key: '현재 주' as const \}, \{ key: '주차별 기록' as const \}\]\} value=\{view\} onChange=\{pickView\}/);
  assert.match(src, /STUDENT_ASK_DISCARD_NEW : STUDENT_ASK_DISCARD_EDIT/);
});

// 앱 전체 단추 글자 (B-61 reviewer): 「빼기 · 지우기 · 없애기 · 더하기 · 할게요」는 어디서도 실패, 「~기」 꼴은 학생 화면에서 실패.
// 교직원 화면의 「~기」는 지금 있는 것만 허용 목록(매니저 결정 대기, 보고함) — 새로 생기면 실패. 「닫기」는 허용.
const KI_BASELINE = new Set<string>([")에서 불러오기","75분으로 맞추기","CSV 내려받기","Word 내려받기","Word로 내려받기","· 방식 · 조장 나이 · 섞기","가상 기록 채우기","개인 시간표 만들기","검정고시 접기","결과 바꾸기","계정 만들기","고치기","교재를 한 줄로 합치기","그대로 쓰기","기록 쓰기","기본 권한으로 맞추기","남기기","넣기","다시 만들기","다시 섞기","단계 쓰기","담임별 인원 닫기","대기","더보기","데이터 내보내기","독서록 열기","돌아가기","등록하고 학생 기록 열기","로그인으로 돌아가기","만들기","메뉴 닫기","메뉴 열기","명단 내보내기","모두 만들기","목표 초안 넣기","문의 받기","바꾸기","반 전체에 예시 초안 넣기","보기","불러오기","붙여넣기","비교 닫기","빈 칸에 모두 넣기","사유 적고 확정 풀기","설정으로 가기","수업 더보기","승인 · 평가 대기","쓰기","알림 보내기","여러 파일 한 번에 올리기","연결 풀기","열기","올린 직인 보기","원본 미리보기","웹에서 독서록 쓰기","이 브라우저 기록을 Supabase로 올리기","이 영역 줄 줄이기","이 판 쓰기","이 판으로 바꾸기","이대로 만들기","이름 바꾸기","작성 요령 · 예시 모두 보기","작성 요령 모두 접기","재직으로 되돌리기","전자기기","전체 표 보기","접기","정기","정하기","처음 양식으로 되돌리기","초안 넣기","최신판 찾기","칸 채우기","쿼터 학습 진도 보고서 열기","편집 끝내기","풀기","학사일정으로 다시 채우기","학생 찾기","합치기","확정 풀기"]);
function buttonTexts(src: string): string[] {
  const out: string[] = [];
  for (const m of src.matchAll(/<button\b((?:[^>]|=>)*)>([\s\S]*?)<\/button>/g)) {
    const aria = /aria-label=["']([^"']+)["']/.exec(m[0])?.[1];
    const texts = [aria, ...m[2].split(/<[^>]*>|\{|\}/).map(x => x.trim()), ...[...m[2].matchAll(/'([^']+)'/g)].map(x => x[1])];
    for (const t0 of texts) { const t = (t0 || '').replace(/^[\s\S]*>/, '').trim().replace(/^[+←›\s]+|[▾▴›→\s]+$/g, ''); if (t && /[가-힣]/.test(t)) out.push(t); }
  }
  return out;
}
function tsxFiles(dir: string): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...tsxFiles(p)); else if (p.endsWith('.tsx')) out.push(p);
  }
  return out;
}
const STUDENT_FILES = ['components/StudentHome.tsx', 'components/StudentKpi.tsx', 'components/StudentReflection.tsx', 'components/PlanWeeks.tsx', 'components/StudentReadingLog.tsx', 'components/ReadingLogBook.tsx'];
// 독서록 편집은 자동 임시 저장이라 「취소」(되돌리기) 대신 「완료」(편집 닫기)만 둔다 (개발자 12/9, 매니저 지시: 독서록만 예외)
const CANCEL_EXEMPT = ['components/StudentReadingLog.tsx'];

test('앱 전체 단추 글자: 빼기 · 지우기 · 없애기 · 더하기 · 할게요 없음, 「~기」는 학생 화면 0 · 교직원은 지금 목록 밖으로 늘지 않음', () => {
  const hard: string[] = [], ki: string[] = [];
  for (const f of [...tsxFiles('app'), ...tsxFiles('components')]) {
    for (const t of buttonTexts(raw(f))) {
      if (/(빼기|지우기|없애기|더하기|할게요)$/.test(t)) hard.push(`${f}: ${t}`);
      else if (/기$/.test(t) && t !== '닫기' && (STUDENT_FILES.includes(f) || !KI_BASELINE.has(t))) ki.push(`${f}: ${t}`);
    }
  }
  assert.deepEqual(hard, []);
  assert.deepEqual(ki, []);
});

test('학생 화면 편집 상태(setEditing)가 있는 부품은 같은 부품 안에 「취소」 단추', () => {
  for (const f of STUDENT_FILES.filter(x => !CANCEL_EXEMPT.includes(x))) {
    const src = raw(f);
    const parts = src.split(/\n(?=(?:export )?(?:default )?function )/);
    for (const p of parts) {
      if (/setEditing\(true\)/.test(p) || /\bconst \[p, setP\] = useState<CareerPlan>/.test(p)) assert.match(p, />취소<\/button>/, `${f}: ${p.slice(0, 60)}`);
    }
  }
});

test('학생 화면 CSS: padding · margin에 px 숫자 없음(0 · 1px 선만), 토큰으로', () => {
  const STU = /\.(stu\b|stu-|pw-|mission-|rf-|ei-|ui-card|my-goal|plan-table|plan-x|plan-add|plan-view)/;
  const bad: string[] = [];
  for (const m of sys.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!STU.test(m[1])) continue;
    for (const d of m[2].matchAll(/((?:padding|margin)[a-z-]*)\s*:([^;}]*)/g)) {
      if (/(?<![\w.-])(?!1px)(?!0px)\d+px/.test(d[2])) bad.push(`${m[1].trim().slice(-60)} { ${d[1]}:${d[2]} }`);
    }
  }
  assert.deepEqual(bad, []);
});

test('정기 면담 때 나눌 이야기(자기 평가 ask)는 쿼터 성장 목표 화면에 늘 보인다 (돌아보기 기간과 상관없이)', () => {
  const home = raw('components/StudentHome.tsx');
  const line = home.split('\n').find(l => l.includes('<TalkLine'));
  assert.ok(line, 'StudentHome에 TalkLine이 없음');
  assert.doesNotMatch(line!, /finalOpen|window\.|&&\s*<TalkLine/, 'TalkLine이 기간 조건 안에 있음');
  const rf = raw('components/StudentReflection.tsx');
  const fn = rf.slice(rf.indexOf('export function TalkLine'), rf.indexOf('/** KPI 띠 안 접힌 한 줄'));
  assert.doesNotMatch(fn, /return null/, 'TalkLine이 스스로 숨음');
  assert.match(fn, /mine\?\.ask/);
});

test('system.css의 .stu-* 클래스는 모두 화면 코드에서 쓰인다 (안 쓰는 학생 CSS 없음)', () => {
  const code = [...tsxFiles('app'), ...tsxFiles('components')].map(raw).join('\n') + raw('lib/studentView.ts');
  const names = [...new Set([...sys.matchAll(/\.(stu-[a-z0-9-]+)/g)].map(m => m[1]))];
  const unused = names.filter(n => !code.includes(n));
  assert.deepEqual(unused, []);
});

test('학생 확인 창 제목은 서술형 한 문장(「?」로 끝나지 않음): 학생 화면 ConfirmDialog · lib/messages 학생 문구', () => {
  const bad: string[] = [];
  for (const f of STUDENT_FILES) for (const m of raw(f).matchAll(/<ConfirmDialog\b[^>]*?title="([^"]+)"/g)) if (/\?\s*$/.test(m[1])) bad.push(`${f}: ${m[1]}`);
  const msg = raw('lib/messages.ts');
  for (const m of msg.matchAll(/export const (STUDENT_\w+|studentAsk\w+)[^\n]*title: ['`]([^'`]+)['`]/g)) if (/\?\s*$/.test(m[2])) bad.push(`${m[1]}: ${m[2]}`);
  for (const m of msg.matchAll(/export const (studentAsk\w+)[\s\S]*?title: `([^`]+)`/g)) if (/\?\s*$/.test(m[2])) bad.push(`${m[1]}: ${m[2]}`);
  assert.deepEqual(bad, []);
});

test('독서록 편집(예외): 「취소」 대신 「완료」로 닫고, 자동 임시 저장 · 브라우저 보관이 있다', () => {
  const src = raw('components/StudentReadingLog.tsx');
  assert.match(src, />완료<\/button>/);
  assert.match(src, /AUTOSAVE_MS = 3000/);
  assert.match(src, /localStorage\.setItem/);
});
