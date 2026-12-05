# 묶음 A: 오늘 날짜 · 학사일정 경계 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 운영 모드의 모든 교직원 화면이 실제 오늘(한국 시간)을 쓰고, 쿼터 · 학년도 · 회계 연도 경계가 3월 시작 가정이 아니라 학사일정(2027: 1Q 1/7 · 2Q 4/19 · 3Q 9/1 · 4Q 9/20)과 설정 한 곳에서 나오게 한다.

**Architecture:** 시안용으로 남은 상수 `DEMO_TODAY` · `SCHOOL_YEAR`(`lib/rules.ts`)를 정리해 함수 `today()` · `schoolYear()` · `planYear()`로 바꾼다. 하윤 결정이 걸린 값은 모두 `lib/rules.ts` 맨 위 **"결정 대기" 블록 한 곳**의 상수로 모으고 기존 동작을 기본값으로 둔다 — 값이 정해지면 그 줄만 바꾼다. 쿼터 기한은 함수 하나(`quarterDeadline`)를 정기 업무와 홈이 같이 쓴다.

**Tech Stack:** Next.js 15 · React 19 · TypeScript · `node --test`(lib/*.test.ts)

**Spec:** manager 묶음 A 오더서(완료 기준 A–E), 위키 `wiki/hub/2026-12 hub 기능 점검표.md` 🟡 1·2번, check 계획 검수 R1(2026-12-05).

## Global Constraints

- 운영 모드 = `NEXT_PUBLIC_SUPABASE_URL`과 `NEXT_PUBLIC_SUPABASE_ANON_KEY`가 둘 다 있을 때 (`lib/supabase.ts` `CLOUD`와 같은 조건). 운영 모드는 항상 실제 날짜.
- env는 **글자 그대로** 읽는다: `process.env.NEXT_PUBLIC_SUPABASE_URL`, `process.env.NEXT_PUBLIC_DEMO_TODAY` (브라우저 번들은 이렇게 적힌 것만 값이 들어간다. `process.env[name]` 금지).
- 날짜는 Asia/Seoul 기준 `YYYY-MM-DD` (`Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' })`).
- 결정 대기 값은 추측해서 굳히지 않는다 → "결정 대기" 블록의 기본값 = 기존 동작. 그 값을 고정하는 새 테스트를 쓰지 않는다.
- 고정 서식(`components/ReportSheet.tsx`, `components/PosterHeader.tsx`, `.poster`)은 모양 그대로, 날짜 · 학년도 글자만.
- 저장 키(`hils-hub-demo-v2` 등)와 저장된 데이터는 바꾸지 않는다. 운영 DB는 읽기만.
- `lib/types.ts` ↔ `supabase/schema.sql` 1:1.
- 작업 브랜치 `feat/today-calendar`에 로컬 커밋만. **push · main 반영 · 되돌리기 결정은 manager.** 되돌릴 때는 `git revert`(reset · force 금지).
- 한 커밋 = 한 변경. 메시지에 무엇 · 왜 · "묶음 A". 커밋마다 README 갱신(훅, 반영할 것이 없으면 `# readme:ok`).
- 세션 로그 `docs/log/YYYY-MM-DD.md`는 dev가 쓴다: 오더 · 검수 요청 · 피드백 · 판정을 시각 · 커밋 해시와 한 줄씩. 실명 · 개인정보 · 금액 금지.
- 디자인 변경 없음, 범위 밖(묶음 B–G) 수정 없음, CLAUDE.md 수정 없음.

## 결정 대기 (하윤 → manager). 모두 `lib/rules.ts` "결정 대기" 블록 한 곳

| # | 무엇 | 상수 | 기본값(= 기존 동작) | 바꾸면 |
| --- | --- | --- | --- | --- |
| 1 | 준비 기간(4쿼터 방학 ~ 다음 1쿼터 개학)의 학년도 | `PLAN_YEAR_FROM` | `null` = 준비 화면도 달력 해 (`planYear() === schoolYear()`) | `'4쿼터 방학'`이면 그날부터 준비 화면만 다음 해 |
| 2 | 회계 연도 시작 달 | `SchoolInfo.fiscalStartMonth` | 1 (오더서 기본) · **화면 칸 없음** (check 디자인 권장, 결정 뒤 학교 정보에) | 1–12 |
| 3 | 학기 청구 달 · 쿼터 고지 주기 · 9월 3 · 4쿼터 | `SEMESTER_CHARGE_MONTHS` | `[3, 9]` 그대로 | 예: `[1, 7]` 또는 `[1, 9]` |
| 4 | 시안 모드의 기본 날짜 (env 없을 때) | `DEMO_FALLBACK` | `'2027-03-16'` (시연 데이터가 그대로 보이게) | `null`이면 실제 날짜 |
| 5 | 쿼터 기한 날짜 | `QUARTER_DEADLINE` | `'방학 전날'` (지금 홈 `CadenceTodos`가 쓰는 `quarterRange` 끝) | `'다음 개학 전날'` (`quarterEnd`) |

쿼터 청구 달(쿼터 개학 달)은 오더서 C의 완료 기준이라 학사일정으로 바꾼다. 9월에 3 · 4쿼터가 함께 시작하면 청구 id(`inv-학생-비용-YYYY-MM`) 때문에 그달 쿼터 청구가 학생당 한 건만 생긴다 — 지금 동작을 테스트로 보여 주되 결정 3에 함께 올린다.

## 준비 기간에 무엇이 보이나 (완료 기준 B, 결정 대기 1)

기본값(`PLAN_YEAR_FROM = null`)일 때. 학사일정: 2026 4쿼터 방학 12/17, 2027 1쿼터 개학 1/7.

| 화면 | 쓰는 함수 | 12/5 | 1/3 | 1/7 | 결정 1을 `'4쿼터 방학'`으로 하면 (12/17~) |
| --- | --- | --- | --- | --- | --- |
| 출석 기본 날짜, 홈 할 일, 수납, 정기 업무, 학적 이력 | `today()` | 12/5 | 1/3 | 1/7 | 그대로 |
| 명단 학년 표기 (`app/students/page.tsx:45,116`, `RosterExport.tsx:37`) | `schoolYear()` | 2026 | 2027 | 2027 | 그대로 (기록은 달력 해) |
| 보고서 · 생기부 · 성적 기본 학년도 | `schoolYear()` | 2026 | 2027 | 2027 | 그대로 |
| 홈 "N쿼터" · 쿼터 기한 | `quarterOf(today())` · `quarterDeadline` | 4쿼터 · 12/16 | **1쿼터** (1/1–1/6은 일정상 개학 전이라 월 기준으로 떨어짐) · 4/13 | 1쿼터 · 4/13 | 그대로 |
| 시간표 · 당번표 인쇄 머리 (`PosterHeader.tsx:20`) | `planYear()` · `planQuarter()` | 2026학년도 4쿼터 | 2027학년도 1쿼터 | 2027학년도 1쿼터 | 12/17부터 2027학년도 1쿼터 |
| 과목 운영안 새로 만들기 · 학년도 기본 (`app/subjects/plans/page.tsx:60-61,68`) | `planYear()` (68줄은 고른 학년도 `yf`) | 2026 | 2027 | 2027 | 12/17부터 2027 |
| 시간표 · 로드맵 보관함 이름 · 연도 (`app/admin/timetable/page.tsx:167`, `app/subjects/roadmap/page.tsx:116,126`) | `planYear()` | 2026 | 2027 | 2027 | 12/17부터 2027 |

`planQuarter()` = `planYear()`가 `schoolYear()`보다 크면 1, 아니면 `quarterOf(today())`.
1/1–1/6 "1쿼터"는 제25조("방학까지 그 쿼터")로 보면 2026 4쿼터다. 이 동작은 바꾸지 않고 결정 1과 함께 올린다.

## 그대로 두는 것 (완료 기준 D)

- `lib/graduation.ts` `semesterOf` · `semesterEnd`: 1–6월 / 7–12월, 학칙 제16조 제5항 "학기 말(6월, 12월)" 점검 기준과 같다. 3월 가정이 아니라 바꾸지 않는다.
- `components/TuitionCert.tsx:21`: "1–2월이면 지난해" — 연말정산(지난해 납입분을 1월에 냄)용이라 유지, `DEMO_TODAY`만 `today()`로.
- `components/CadenceTodos.tsx`: 바꾼다 (Task 3).

## Review Focus

1. **서버 시간대**: Vercel(UTC) 렌더에서도 한국 날짜 (UTC 15:00 = KST 다음 날). → Task 1 테스트.
2. **기한보다 일찍 "했음"**: 1쿼터 일을 4/10에 끝내면 다음 기한은 2쿼터 기한이어야 한다 (지금은 4/11부터 찾아 1쿼터 기한이 다시 뜸). → Task 3 테스트.
3. **학사일정이 비어 있는 해**: 쿼터 기한 · 청구 달은 월 기준(3 · 6 · 9 · 12월 말, 1 · 4 · 7 · 10월)으로. `quarterRange`가 다른 해 일정을 집지 않는다. → Task 3 · 4 테스트.
4. **1월 거래**: 회계 연도 시작 1월이면 2027-01-15 거래가 2027 예산 · 수납 달 목록에. → Task 5 테스트.
5. **4쿼터 기한**: 지금 `quarterEnd(y, 4)`는 다음 해 일정을 보지 않고 12/31을 돌려준다. `QUARTER_DEADLINE` 기본값(방학 전날)에서는 4쿼터 방학 전날(2027: 12/16). → Task 3 테스트.

---

### Task 0: 운영 DB의 시연 날짜 건수 세기 (읽기만)

12/2 이후 운영 DB에 `DEMO_TODAY`(2027-03-16)로 저장됐을 수 있는 값: 학적 이력(`lib/store.tsx:274,278`), 입학일 · 상태 날짜, 정기 업무 `lastDone`, 졸업 점검 날짜, 구입 신청일. 실제 날짜로 바뀌면 `lastDone`이 미래라 정기 업무가 계속 "했음"으로 남는다.

- [ ] 세션 임시 폴더에 읽기 전용 스크립트: `.env.local`의 service role로 `hub_kv`를 select만 해서, 모음(key)별로 `"2027-03-16"`이 든 값의 건수와 필드 이름만 센다. 값 · 이름은 출력하지 않는다.
- [ ] 결과(모음별 건수)를 manager에 보고하고 로그에 한 줄. 수정 · 삭제하지 않는다. 처리 방법은 manager 결정.

### Task 1: 오늘 날짜 · 학년도 함수와 결정 대기 블록

**Files:**
- Modify: `lib/rules.ts:4-6` (상수 → 함수 + 결정 대기 블록), `:15, 24, 107-122` (기본 인자)
- Modify: `.env.example` (`NEXT_PUBLIC_DEMO_TODAY=` 설명: 시안 모드에서만, Vercel 시안 배포는 여기에 날짜를 넣거나 비운다)
- Test: `lib/today.test.ts` (새 파일)

**Interfaces:**
- Produces (`lib/rules.ts`):
  - `today(now = new Date()): string` — 운영 모드면 `now`의 KST 날짜. 시안 모드면 `NEXT_PUBLIC_DEMO_TODAY` → 없으면 `DEMO_FALLBACK` → 그것도 `null`이면 KST 날짜.
  - `schoolYear(now?: Date): number` = `today(now)`의 해.
  - `planYear(now?: Date): number` · `planQuarter(now?: Date): number` — 위 "준비 기간" 표의 규칙, `PLAN_YEAR_FROM`이 `null`이면 `schoolYear()` · `quarterOf(today())`.
  - 결정 대기 상수 `PLAN_YEAR_FROM`, `DEMO_FALLBACK`, `QUARTER_DEADLINE`, `SEMESTER_CHARGE_MONTHS` (값은 위 표의 기본값).
- `DEMO_TODAY` · `SCHOOL_YEAR`는 지운다.

- [ ] **Step 1: 실패하는 테스트**

```ts
test('today: 운영 모드는 한국 날짜 (서버가 UTC여도)', () => {
  withEnv({ NEXT_PUBLIC_SUPABASE_URL: 'x', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'y', NEXT_PUBLIC_DEMO_TODAY: '2027-03-16' }, () => {
    assert.equal(today(new Date('2027-01-06T15:00:00Z')), '2027-01-07');
    assert.equal(today(new Date('2027-01-06T14:59:00Z')), '2027-01-06');
  });
});
test('today: 시안 모드는 NEXT_PUBLIC_DEMO_TODAY', () => {
  withEnv({ NEXT_PUBLIC_DEMO_TODAY: '2027-02-01' }, () => assert.equal(today(new Date('2026-12-05T03:00:00Z')), '2027-02-01'));
});
test('schoolYear · planYear: 12/5 · 1/3 · 1/7 (결정 대기 1 기본값)', () => {
  const on = { NEXT_PUBLIC_SUPABASE_URL: 'x', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'y' };
  withEnv(on, () => {
    assert.equal(schoolYear(new Date('2026-12-05T03:00:00Z')), 2026);
    assert.equal(schoolYear(new Date('2027-01-03T03:00:00Z')), 2027);
    assert.equal(planYear(new Date('2026-12-05T03:00:00Z')), 2026);
  });
});
```
`withEnv`는 테스트 파일 안의 작은 도우미(넣고 끝나면 원래 값으로).
- [ ] **Step 2:** `npm test` → `today is not a function`으로 실패
- [ ] **Step 3:** 구현. `lib/supabase.ts`는 import하지 않는다(테스트에서 클라이언트를 만들지 않게). env는 글자 그대로.
- [ ] **Step 4:** `npm test` 통과
- [ ] **Step 5:** 커밋 `묶음 A: today() · schoolYear() · planYear()와 결정 대기 블록`. 이 Task에서는 옛 상수를 지우지 않고 새 함수만 더한다(typecheck 통과 유지). 사용처 교체와 상수 삭제는 Task 2.

### Task 2: 사용처 38개 파일을 함수로

**Files:** `grep -rln "DEMO_TODAY\|SCHOOL_YEAR" app components lib` (38개) + 아래 UTC 날짜 자리

- [ ] **Step 1:** `DEMO_TODAY` → `today()`, `SCHOOL_YEAR` → `schoolYear()`. 단 "준비 기간" 표에서 `planYear()`로 적은 곳은 `planYear()`: `components/PosterHeader.tsx:20`(`HILS {planYear()}학년도 {planQuarter()}쿼터`, 모양 그대로), `app/subjects/plans/page.tsx:60-61`, `:68`(→ `yf`), `app/admin/timetable/page.tsx:167`, `app/subjects/roadmap/page.tsx:116,126`. 컴포넌트 밖 모듈 상수로 잡은 곳은 컴포넌트 안으로(탭을 열어 둔 채 날이 바뀌어도 새로 계산).
- [ ] **Step 2: UTC · 자체 날짜를 같은 함수로**
  - 반드시: `lib/certificates.ts:40` `certBody` 기본 인자 `today()` (지금 `toISOString` → 오전 9시 전엔 어제), `lib/store.tsx:370` 증명서 번호 연도 `Number(today().slice(0, 4))` (번호는 달력 해마다 새로).
  - 같이: `components/StudentHome.tsx:29,324`, `app/api/me/route.ts:51`, `components/StaffHR.tsx:20,57`, `components/CertIssue.tsx:25,53`, `lib/archive.ts:41,168`, `lib/archiveDocs.ts:29,108`. (`updatedAt` 같은 시각 기록 `toISOString()`은 그대로 — 날짜가 아니라 시각.)
- [ ] **Step 3:** `lib/rules.ts`에서 `DEMO_TODAY` · `SCHOOL_YEAR` 삭제 → `npm run typecheck`가 남은 사용처 0을 확인
- [ ] **Step 4:** `npm test && npm run typecheck` 통과
- [ ] **Step 5: 브라우저 확인** (개발 서버)
  - 운영 모드(지금 `.env.local`): 출석 기본 날짜 · 홈 · 수납 · 정기 업무가 실제 오늘, 시간표 인쇄 머리가 "HILS 2026학년도 4쿼터"(결정 1 기본값).
  - 시안 모드(`.env.local`의 Supabase 두 줄을 잠시 빼고 다른 포트로 실행, 끝나면 되돌림): `NEXT_PUBLIC_DEMO_TODAY` 없음 → 2027-03-16, 있음 → 그 날짜.
  - 브라우저 콘솔에서 운영/시안 판별이 서버와 같은지(번들에 env가 들어갔는지).
- [ ] **Step 6:** README(실행 · 두 가지 모드 · 시연 기준일) 갱신 후 커밋 `묶음 A: 오늘 날짜 상수를 today() · schoolYear()로 — 운영 모드는 실제 날짜`

### Task 3: 쿼터 기한 함수 하나 (정기 업무 · 홈)

**Files:**
- Modify: `lib/weeks.ts:9-14` (`quarterRange`에 해 인자)
- Modify: `lib/rules.ts` (`quarterDeadline`)
- Modify: `lib/recurring.ts:13-45` (쿼터 기한, 일찍 끝낸 경우)
- Modify: `components/CadenceTodos.tsx:21-25` (같은 함수, `q*3`월 대체값 삭제)
- Modify: `app/subjects/plans/page.tsx:113` (`quarterRange` 해 인자)
- Modify: `app/admin/routine/page.tsx:21, 27, 136` (설명 · 예시 · 칸)
- Test: `lib/recurring.test.ts`, `lib/quarter.test.ts`

**Interfaces:**
- `quarterRange(cal, q, year: number)`: 그해(`start`가 `year`로 시작하는) "q쿼터 개학" · "q쿼터 방학"만 본다.
- `quarterDeadline(year: number, q: number, cal: CalendarEvent[]): string` (`lib/rules.ts`) — `QUARTER_DEADLINE === '방학 전날'`이면 `quarterRange(cal, q, year)?.end`, `'다음 개학 전날'`이면 `quarterEnd(year, q)`. 일정이 없으면 월 기준 3 · 6 · 9 · 12월 말.
- `nextDue(t, today, cal)` — 쿼터 주기의 기한 = `quarterDeadline`. **세 번째 인자 `cal` 추가**(호출하는 곳: 홈 · 정기 업무 화면은 `hub.calendar`를 넘긴다). `lastDone`이 든 쿼터의 기한이 이미 처리된 것으로 보고 그다음 쿼터 기한을 준다. 학기 주기도 같은 원리(`lastDone`이 든 학기 다음). 매주 · 매월 · 매년은 그대로.
- 쿼터 주기의 `dueDay`: 저장된 값은 두되 쓰지 않는다. 정기 업무 입력 창에서 쿼터를 고르면 날짜 칸 대신 "쿼터 기한(학사일정)" 한 줄 안내, 예시 "소방 시설 자체 점검"의 `dueDay: 25`를 뺀다. 21줄 설명은 "쿼터 기한(학사일정)".

- [ ] **Step 1: 실패하는 테스트**

```ts
const CAL_2027 = [ /* lib/calendar.ts CALENDAR_2027의 1–4쿼터 개학 · 방학 줄 */ ];
test('quarterDeadline: 기본값(방학 전날)', () => {
  assert.deepEqual([1, 2, 3, 4].map(q => quarterDeadline(2027, q, CAL_2027)), ['2027-04-13', '2027-08-10', '2027-09-12', '2027-12-16']);
  assert.equal(quarterDeadline(2028, 1, CAL_2027), '2028-03-31'); // 다른 해 일정은 쓰지 않는다 → 월 기준
});
test('정기 업무 쿼터: 기한 = quarterDeadline, 일찍 끝내면 다음 쿼터', () => {
  const t = { id: 'x', title: '점검', cadence: '쿼터' } as RecurringTask;
  assert.equal(nextDue(t, '2027-01-10', CAL_2027), '2027-04-13');
  assert.equal(nextDue({ ...t, lastDone: '2027-04-10' }, '2027-04-11', CAL_2027), '2027-08-10');
  assert.equal(nextDue(t, '2027-01-10', []), '2027-03-31');
});
test('정기 업무 학기: 6월에 끝내면 12월', () => { /* lastDone 2027-06-05 → 다음 기한 12월 */ });
```
(기대값은 `lib/calendar.ts`의 실제 방학 시작일로 맞춘다 — 위 숫자는 1Q 방학 4/14, 2Q 8/11, 3Q 9/13, 4Q 12/17 기준.)
- [ ] **Step 2:** `npm test` → 실패 확인
- [ ] **Step 3:** 구현. 기존 recurring 테스트 중 3 · 6 · 9 · 12월을 가정한 쿼터 단언은 새 규칙으로.
- [ ] **Step 4:** `npm test && npm run typecheck` 통과
- [ ] **Step 5:** 브라우저: 홈 "주기별 할 일"의 쿼터 기한과 정기 업무 화면의 쿼터 기한이 같은 날짜
- [ ] **Step 6:** README(정기 업무) 갱신 후 커밋 `묶음 A: 쿼터 기한을 함수 하나로 — 정기 업무와 홈이 같은 날짜`

### Task 4: 쿼터 청구 달을 학사일정에서 (학기 청구 달은 결정 대기)

**Files:**
- Modify: `lib/rules.ts` (`quarterStartMonths`)
- Modify: `lib/finance.ts:5-15`
- Test: `lib/finance.test.ts:14-20`

**Interfaces:**
- `quarterStartMonths(year: number): number[]` — 그해 "N쿼터 개학" 달(1–12, 겹치면 한 번), 일정이 없으면 `[1, 4, 7, 10]`.
- `chargesInMonth(fee, ym)`: 쿼터 = `quarterStartMonths(해)`, 학기 = `SEMESTER_CHARGE_MONTHS`(결정 대기 3, 기본 `[3, 9]` 그대로).

- [ ] **Step 1: 실패하는 테스트**

```ts
test('chargesInMonth 쿼터: 학사일정 개학 달', () => {
  setQuarterStarts(CAL_2027);
  const q = { ...tuition, cycle: '쿼터' as const };
  assert.deepEqual(['2027-01', '2027-03', '2027-04', '2027-09', '2027-10'].map(m => chargesInMonth(q, m)), [true, false, true, true, false]);
  setQuarterStarts([]);
  assert.equal(chargesInMonth(q, '2027-04'), true);
});
test('9월에 3 · 4쿼터가 함께 시작하면 쿼터 청구는 학생당 한 건 (지금 동작, 결정 대기 3)', () => {
  setQuarterStarts(CAL_2027);
  const inv = generateInvoices([student], [{ ...tuition, cycle: '쿼터' }], [], '2027-09', []);
  assert.equal(inv.filter(i => i.studentId === student.id).length, 1);
  setQuarterStarts([]);
});
```
기존 `chargesInMonth({ …쿼터 }, '2027-06') === true` 단언은 새 규칙으로 바꾸고, 학기 단언(`'2027-03' → true`)은 그대로 둔다.
- [ ] **Step 2:** `npm test` → 실패 확인
- [ ] **Step 3:** 구현, `QUARTER_MONTHS` 삭제, `SEMESTER_MONTHS` → `SEMESTER_CHARGE_MONTHS`
- [ ] **Step 4:** `npm test` 통과
- [ ] **Step 5:** README(수납) 갱신 후 커밋 `묶음 A: 쿼터 청구 달을 학사일정 개학 달로 (학기는 결정 대기)`

### Task 5: 회계 연도 시작 달 (기본 1월, 화면 칸 없음)

**Files:**
- Modify: `lib/types.ts:141-148` (`SchoolInfo.fiscalStartMonth?: number`) ↔ `supabase/schema.sql:451-456` (`fiscal_start_month int not null default 1`)
- Modify: `lib/budget.ts:18, 51, 103` (`schoolYearOf`, `budgetReport`, `projectSummary`)
- Modify: `components/Finance.tsx:20-28` (`monthsOf`), `:381` (`schoolYearOf` 호출)
- Test: `lib/budget.test.ts:8-9`, `lib/finance.test.ts` 또는 `monthsOf`를 `lib/budget.ts`로 옮겨 테스트

**Interfaces:**
- `schoolYearOf(date: string, startMonth = 1): number`
- `fiscalMonths(today: string, startMonth = 1): string[]` (`lib/budget.ts`로 옮김) — 그 회계 연도 열두 달 `YYYY-MM`.
- `budgetReport(…, startMonth = 1)`, `projectSummary(…, startMonth = 1)`. `Finance.tsx`는 `hub.schoolInfo?.fiscalStartMonth ?? 1`을 넘긴다.

- [ ] **Step 1: 실패하는 테스트**

```ts
test('schoolYearOf: 기본 1월, 설정으로 바꿈', () => {
  assert.equal(schoolYearOf('2027-01-15'), 2027);
  assert.equal(schoolYearOf('2026-12-31'), 2026);
  assert.equal(schoolYearOf('2027-02-28', 3), 2026);
  assert.equal(schoolYearOf('2027-03-01', 3), 2027);
});
test('fiscalMonths: 1월 시작이면 1–12월', () => {
  assert.deepEqual(fiscalMonths('2027-01-15'), ['2027-01', /* … */ '2027-12']);
  assert.equal(fiscalMonths('2027-01-15', 3)[0], '2026-03');
});
test('budgetReport: 1월 거래가 그해 예산에', () => { /* 2027-01-20 출금 → budgetReport(…, 2027)에서 그 항목 spent > 0 */ });
```
- [ ] **Step 2:** `npm test` → `schoolYearOf('2027-01-15') === 2026`으로 실패
- [ ] **Step 3:** 구현 (화면 칸은 만들지 않는다)
- [ ] **Step 4:** `npm test && npm run typecheck` 통과
- [ ] **Step 5:** README(수납 · 결정 대기) 갱신 후 커밋 `묶음 A: 회계 연도 시작 달 설정값 (기본 1월) — 수납 달 목록 · 예산`

### Task 6: 확인과 검수 요청

- [ ] `npm test && npm run typecheck` 결과 저장
- [ ] 고정 서식 확인: 시간표 · 당번표 인쇄 미리보기, 학습 진도 보고서 — 모양 그대로, 글자만(학년도 · 쿼터)
- [ ] `git diff main --stat`으로 저장 키 · `lib/seed.ts` · 저장 형식 변경 없음 확인
- [ ] 로그 한 줄 + check에 검수 요청(SendMessage): 한 것 / 브랜치 `feat/today-calendar` · 커밋 해시 / 테스트 결과 / 스스로 확인한 것(테스트, DESIGN.md · 토큰 · 부품, 고정 서식) / 남은 결정 대기 1–5와 Task 0 건수. push · main 반영은 하지 않는다.
