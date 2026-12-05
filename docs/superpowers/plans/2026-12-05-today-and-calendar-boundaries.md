# 오늘 날짜 · 1월 시작 달력 경계 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 운영 모드에서 모든 교직원 화면이 실제 오늘 날짜를 쓰고, 쿼터 · 학기 · 학년도 · 회계 연도 경계가 3월 시작 가정이 아니라 학사일정(1/7 개학)과 학칙에서 나오게 한다.

**Architecture:** `lib/rules.ts`의 상수 `DEMO_TODAY` · `SCHOOL_YEAR`를 함수 `today()` · `schoolYear()`로 바꾸고 37개 파일의 사용처를 바꾼다. 쿼터 경계는 이미 있는 `setQuarterStarts`(학사일정 "N쿼터 개학") 하나에서 읽는다: 정기 업무의 쿼터 기한 = `quarterEnd`, 쿼터 청구 달 = 쿼터 개학 달. 회계 연도 시작월은 학교 정보 설정값(기본 1월).

**Tech Stack:** Next.js 15 · React 19 · TypeScript · `node --test`(lib/*.test.ts)

**Spec:** 위키 `~/Documents/HILS/wiki/hub/2026-12 hub 기능 점검표.md` — 🟡 1번(오늘 날짜), 🟡 2번(경계), 대조표 "시스템 기준일" · "쿼터·학기·학년도 경계" 행. 업무 지시 ①②.

## Global Constraints

- 운영 모드 = `NEXT_PUBLIC_SUPABASE_URL`과 `NEXT_PUBLIC_SUPABASE_ANON_KEY`가 둘 다 있을 때 (`lib/supabase.ts` `CLOUD`와 같은 조건).
- 운영 모드는 항상 실제 날짜. 시연 날짜는 설정(`NEXT_PUBLIC_DEMO_TODAY`, 시안 모드에서만)으로만.
- 날짜는 한국 시간(Asia/Seoul) 기준 `YYYY-MM-DD`.
- 학기 = 1–6월 / 7–12월 (학칙 제16조 제5항 "학기 말(6월, 12월)"). `lib/graduation.ts` `semesterOf`는 이미 이 기준이라 바꾸지 않는다.
- 회계 연도 시작월은 **[결정 대기]** → 설정값, 기본 1월. 추측해서 다른 값을 넣지 않는다.
- 쿼터 고지 주기(매월/쿼터)·비용표는 **[결정 대기, 정할 것 1–3]**: 이 계획은 "쿼터" 주기를 골랐을 때 어느 달에 청구되는지만 학사일정에 맞춘다.
- 화면 문구는 한국어, 디자인은 기존 부품 그대로 (`DESIGN.md`). 커밋마다 README 갱신(훅).
- 고정 서식(`components/ReportSheet.tsx`, `components/PosterHeader.tsx`)은 날짜 함수 이름만 바꾸고 모양은 그대로.

## Review Focus

1. **자정 근처 · 서버 시간대**: Vercel 서버(UTC)에서 렌더해도 한국 날짜가 나와야 한다 (UTC 15:00 = KST 다음 날 00:00). → Task 1 테스트.
2. **학사일정이 비어 있는 해**: 쿼터 개학이 없으면 월 기준(1–3월 1쿼터, 기한 3·6·9·12월 말, 청구 1·4·7·10월)으로 돌아간다. → Task 2·3 테스트.
3. **같은 달에 두 쿼터가 시작**(2027: 3쿼터 9/1, 4쿼터 9/20): 청구 id가 `inv-학생-비용-YYYY-MM`이라 9월 쿼터 청구는 한 건만 생긴다. 이것을 테스트로 고정하고 사용자 결정(정할 것 1–3)으로 넘긴다. → Task 3 테스트.
4. **1–2월 거래**: 회계 연도 시작 1월이면 2027-01-15 거래가 2027 예산에 잡힌다. 설정을 3으로 바꾸면 예전처럼 2026. → Task 4 테스트.
5. **4쿼터 기한**: 다음 해 1쿼터 개학이 아직 없으면 4쿼터 끝 = 12/31. → Task 2 테스트.

---

### Task 1: 오늘 날짜와 학년도 함수

**Files:**
- Modify: `lib/rules.ts:4-6, 107-122` (상수 → 함수, 기본 인자)
- Modify: `DEMO_TODAY` · `SCHOOL_YEAR`를 쓰는 37개 파일 (`grep -rln "DEMO_TODAY\|SCHOOL_YEAR" app components lib`)
- Modify: `.env.example` (`NEXT_PUBLIC_DEMO_TODAY=` 한 줄과 설명)
- Test: `lib/today.test.ts` (새 파일)

**Interfaces:**
- Produces: `today(now?: Date): string` — 운영 모드면 `now`(기본 `new Date()`)의 Asia/Seoul 날짜, 시안 모드면 `NEXT_PUBLIC_DEMO_TODAY`가 있을 때 그 값, 없으면 실제 날짜. `schoolYear(now?: Date): number` = `Number(today(now).slice(0, 4))` (학년도 = 1월 시작 달력 해).
- `DEMO_TODAY` · `SCHOOL_YEAR`는 지운다 (남은 사용처가 있으면 typecheck가 잡는다).

- [ ] **Step 1: 실패하는 테스트**

```ts
test('today: 한국 날짜 (서버가 UTC여도)', () => {
  assert.equal(today(new Date('2027-01-06T15:00:00Z')), '2027-01-07');
  assert.equal(today(new Date('2027-01-06T14:59:00Z')), '2027-01-06');
});
test('schoolYear: 1월 시작', () => {
  assert.equal(schoolYear(new Date('2027-01-07T00:00:00+09:00')), 2027);
  assert.equal(schoolYear(new Date('2026-12-31T23:00:00+09:00')), 2026);
});
```
(시안 날짜 분기는 env를 읽으므로 `process.env.NEXT_PUBLIC_DEMO_TODAY`를 테스트 안에서 넣고 지워 확인: 값이 있으면 그 값, 운영 env 두 개가 있으면 무시.)

- [ ] **Step 2:** `npm test` → `today is not a function`으로 실패 확인
- [ ] **Step 3:** `lib/rules.ts`에 `today` · `schoolYear` 구현 (`Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' })`), env는 `process.env.NEXT_PUBLIC_*`를 직접 읽는다 (`lib/supabase.ts`를 import하지 않는다 — 테스트에서 supabase 클라이언트를 만들지 않게). 기본 인자 `year = SCHOOL_YEAR` → `year = schoolYear()`.
- [ ] **Step 4:** 37개 파일에서 `DEMO_TODAY` → `today()`, `SCHOOL_YEAR` → `schoolYear()`. 컴포넌트 밖 모듈 상수로 잡아 둔 곳은 컴포넌트 안으로 옮겨 탭을 열어 둔 채 날이 바뀌어도 새로 계산되게 한다. `components/StudentHome.tsx`의 자체 `today`와 `app/api/me/route.ts`의 `new Date().getFullYear()`도 같은 함수로.
- [ ] **Step 5:** `npm test && npm run typecheck` 통과
- [ ] **Step 6:** 운영 모드 개발 서버에서 출석 화면 기본 날짜 · 홈 할 일 · 수납 날짜가 오늘(2026-12-05)인지 확인
- [ ] **Step 7:** README(실행 → 시연 기준일 설명) 갱신 후 커밋 `오늘 날짜: 운영 모드는 실제 날짜, 시연 날짜는 설정으로`

### Task 2: 정기 업무의 쿼터 기한을 학사일정에서

**Files:**
- Modify: `lib/recurring.ts:13-37` (쿼터 주기)
- Modify: `app/admin/routine/page.tsx:21` (설명 문구)
- Test: `lib/recurring.test.ts`

**Interfaces:**
- Consumes: `quarterEnd(year, q)` (`lib/rules.ts`, 학사일정 기준, 없으면 3·6·9·12월 말)
- Produces: `nextDue(t, today)`의 쿼터 기한 = 각 쿼터의 마지막 날. 쿼터 주기에서는 `dueDay`를 쓰지 않는다. 학기(6·12월)·매월·매주·매년은 그대로.

- [ ] **Step 1: 실패하는 테스트**

```ts
test('쿼터 기한 = 학사일정 쿼터 마지막 날', () => {
  setQuarterStarts([{ start: '2027-01-07', title: '1쿼터 개학' }, { start: '2027-04-19', title: '2쿼터 개학' },
    { start: '2027-09-01', title: '3쿼터 개학' }, { start: '2027-09-20', title: '4쿼터 개학' }]);
  const t = { id: 'x', title: '쿼터 점검', cadence: '쿼터' } as RecurringTask;
  assert.equal(nextDue(t, '2027-01-10'), '2027-04-18');
  assert.equal(nextDue({ ...t, lastDone: '2027-04-18' }, '2027-04-20'), '2027-08-31');
  assert.equal(nextDue({ ...t, lastDone: '2027-08-31' }, '2027-09-02'), '2027-09-19');
  assert.equal(nextDue({ ...t, lastDone: '2027-09-19' }, '2027-09-21'), '2027-12-31');
  setQuarterStarts([]);
  assert.equal(nextDue(t, '2027-01-10'), '2027-03-31'); // 일정 없는 해는 월 기준
});
```
- [ ] **Step 2:** `npm test` → 첫 단언이 `2027-03-31`로 실패
- [ ] **Step 3:** 쿼터 주기는 오늘이 든 해와 다음 해의 `quarterEnd(y, 1..4)` 가운데 `from` 이후 첫 날을 고른다. 화면 문구는 "쿼터 마지막 날 (학사일정)".
- [ ] **Step 4:** `npm test` 통과, 기존 recurring 테스트 중 3·6·9·12월을 가정한 단언은 위 규칙으로 고친다
- [ ] **Step 5:** README(정기 업무 행) 갱신 후 커밋 `정기 업무: 쿼터 기한을 학사일정 쿼터 끝으로`

### Task 3: 쿼터 · 학기 청구 달을 학사일정에서

**Files:**
- Modify: `lib/rules.ts` (쿼터 개학 달 꺼내기)
- Modify: `lib/finance.ts:5-15`
- Test: `lib/finance.test.ts:14-20`, `lib/quarter.test.ts`

**Interfaces:**
- Produces: `quarterStartMonths(year: number): number[]` (`lib/rules.ts`) — 그해 "N쿼터 개학" 달(1–12, 겹치면 한 번), 일정이 없으면 `[1, 4, 7, 10]`.
- `chargesInMonth(fee, ym)`: 쿼터 = `quarterStartMonths(year)`에 든 달, 학기 = 1월 · 7월 (학칙 제16조 제5항 학기).

- [ ] **Step 1: 실패하는 테스트** (`lib/finance.test.ts`)

```ts
test('chargesInMonth: 쿼터는 학사일정 개학 달, 학기는 1 · 7월', () => {
  setQuarterStarts([/* Task 2와 같은 2027 일정 */]);
  const q = { ...tuition, cycle: '쿼터' as const };
  assert.deepEqual(['2027-01','2027-03','2027-04','2027-09','2027-10'].map(m => chargesInMonth(q, m)), [true, false, true, true, false]);
  assert.equal(chargesInMonth(semester, '2027-01'), true);
  assert.equal(chargesInMonth(semester, '2027-07'), true);
  assert.equal(chargesInMonth(semester, '2027-03'), false);
  setQuarterStarts([]);
  assert.equal(chargesInMonth(q, '2027-04'), true); // 일정 없으면 1 · 4 · 7 · 10월
});
test('9월에 3 · 4쿼터가 함께 시작해도 쿼터 청구는 그달 한 건 (결정 대기: 정할 것 1–3)', () => {
  // generateInvoices로 2027-09 청구를 만들면 쿼터 비용 청구가 학생당 1건
});
```
기존 단언 `chargesInMonth(semester, '2027-03') === true`, `쿼터 '2027-06' === true`는 새 규칙으로 바꾼다.
- [ ] **Step 2:** `npm test` → 실패 확인
- [ ] **Step 3:** `quarterStartMonths` 구현, `QUARTER_MONTHS` · `SEMESTER_MONTHS` 상수 삭제
- [ ] **Step 4:** `npm test` 통과
- [ ] **Step 5:** 비용표 화면의 주기 설명 문구가 있으면 "쿼터 개학 달 · 학기 1 · 7월"로. README(수납 행) 갱신 후 커밋 `수납: 쿼터 · 학기 청구 달을 학사일정 기준으로`

### Task 4: 회계 연도 시작월 설정 (기본 1월)

**Files:**
- Modify: `lib/types.ts:141-148` (`SchoolInfo.fiscalStartMonth?: number`) ↔ `supabase/schema.sql` `school_info`(`fiscal_start_month int not null default 1`)
- Modify: `lib/budget.ts:18, 51, 103` (`schoolYearOf`, `budgetReport`, `projectSummary`에 시작월 전달)
- Modify: `components/Finance.tsx:381` (학교 정보의 설정을 넘김), 예산 탭에 "회계 연도 시작 달" `<select>` 1–12 (결정 대기라 기본 1월, 설명 한 줄)
- Test: `lib/budget.test.ts:8-9`

**Interfaces:**
- Produces: `schoolYearOf(date: string, startMonth = 1): number`. 예산 · 지원사업 합계 함수는 마지막 인자로 `startMonth`(기본 1)를 받는다.

- [ ] **Step 1: 실패하는 테스트**

```ts
test('schoolYearOf: 기본 1월 시작, 설정으로 바꿈', () => {
  assert.equal(schoolYearOf('2027-01-15'), 2027);
  assert.equal(schoolYearOf('2026-12-31'), 2026);
  assert.equal(schoolYearOf('2027-02-28', 3), 2026);
  assert.equal(schoolYearOf('2027-03-01', 3), 2027);
});
test('budgetReport: 1월 거래가 그해 예산에 잡힌다', () => { /* 2027-01-20 출금 → budgetReport(…, 2027).spent > 0 */ });
```
- [ ] **Step 2:** `npm test` → `schoolYearOf('2027-01-15')`가 2026으로 실패
- [ ] **Step 3:** 구현. 설정 칸은 학교 정보를 고치는 기존 `hub` 함수로 저장 (`components/StaffHR.tsx`의 `certIssuedBefore`와 같은 방식).
- [ ] **Step 4:** `npm test && npm run typecheck` 통과
- [ ] **Step 5:** README(수납 · Supabase 설정) 갱신 후 커밋 `회계 연도 시작 달 설정 (기본 1월)`. 운영 DB는 `hub_kv` jsonb라 SQL 실행은 필요 없음(정규화 표 `schema.sql`만 맞춤).

### Task 5: 확인과 보고

- [ ] `npm test && npm run typecheck`
- [ ] 운영 모드 개발 서버에서: 홈 "주기별 할 일"의 쿼터가 1쿼터(2027-01-07 이후)·학기 기한, 정기 업무 화면의 쿼터 기한, 수납 예산 탭의 학년도가 맞는지 눈으로 확인
- [ ] `git push`, documents-09 세션에 SendMessage: 한 것 · 커밋 해시 · 남은 결정(회계 연도 시작월, 쿼터 고지 주기와 9월 두 쿼터 청구)
