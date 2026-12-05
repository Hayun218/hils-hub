# 묶음 A: 오늘 날짜 · 학사일정 경계 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 운영 모드의 모든 교직원 화면이 실제 오늘(한국 시간)을 쓰고, 쿼터 · 학년도 · 회계 연도 경계가 3월 시작 가정이 아니라 학사일정(2027: 1Q 1/7 · 2Q 4/19 · 3Q 9/1 · 4Q 9/20)과 설정 한 곳에서 나오게 한다.

**Architecture:** 시안용으로 남은 상수 `DEMO_TODAY` · `SCHOOL_YEAR`(`lib/rules.ts`)를 정리해 함수 `today()` · `schoolYear()`로 바꾼다(학년도 = 달력 해). 준비 화면(시간표 · 당번표 · 로드맵 보관 · 과목 운영안)만 다음 쿼터 · 다음 해를 **고를 수 있게** 한다(전역 전환 · 새 설정 없음). 쿼터 기한은 학사일정의 쿼터 기간(개학 ~ 방학 시작 전날)을 함수 하나(`quarterDeadline`)로 정기 업무와 홈이 같이 쓴다. 아직 결정 대기인 값은 `lib/rules.ts` "결정 대기" 블록 한 곳에 기존 동작으로 둔다.

**Tech Stack:** Next.js 15 · React 19 · TypeScript · `node --test`(lib/*.test.ts)

**Spec:** manager 묶음 A 오더서(완료 기준 A–E), 위키 `wiki/hub/2026-12 hub 기능 점검표.md` 🟡 1·2번, check 계획 검수 R1, manager 하윤 결정 전달(2026-12-05 15:25), manager 안전 장치(15:40), check 계획 R2 승인(조건 3개 · 권장 5개).

## Global Constraints

- 운영 모드 판별 = `NEXT_PUBLIC_SUPABASE_URL`과 `NEXT_PUBLIC_SUPABASE_ANON_KEY`가 둘 다 비어 있지 않을 때 (`lib/supabase.ts` `CLOUD`와 같은 조건). 운영 모드는 항상 실제 날짜.
- env는 **글자 그대로** 읽는다: `process.env.NEXT_PUBLIC_SUPABASE_URL`, `process.env.NEXT_PUBLIC_DEMO_TODAY` (브라우저 번들은 이렇게 적힌 것만 값이 들어간다. `process.env[name]` 금지).
- 날짜는 Asia/Seoul 기준 `YYYY-MM-DD` (`Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' })`).
- **운영 DB 보호**: 읽기 전용 조회는 허용(Task 0). 바꾸는 SQL은 `supabase/changes/` 절차(적용 + 되돌리는 SQL · 백업 · check 검수 · 로그) — 묶음 A에는 없다. 개발 · 확인은 로컬 모드로만 — `NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_ANON_KEY= SUPABASE_SERVICE_ROLE_KEY= npx next dev -p 3100` (빈 값이 `.env.local`보다 앞선다, `.env*` 파일은 건드리지 않는다). 첫 화면에서 시안 모드(시안 안내 띠)인지 먼저 확인하고, 아니면 바로 멈춘다. 운영 DB에는 붙지 않는다. 운영 화면 확인이 필요하면 manager에 올린다.
- 결정 대기 값은 추측해서 굳히지 않는다 → 기본값 = 기존 동작, 그 값을 고정하는 새 테스트를 쓰지 않는다.
- 고정 서식(`components/ReportSheet.tsx`, `components/PosterHeader.tsx`, `.poster`)은 모양 그대로, 날짜 · 학년도 글자만.
- 저장 키(`hils-hub-demo-v2` 등)와 저장된 데이터는 바꾸지 않는다.
- `lib/types.ts` ↔ `supabase/schema.sql` 1:1.
- 작업 폴더 `~/GitHub/hils-hub`, 브랜치 `feat/today-calendar`, **로컬 커밋만** (push · main checkout · main 반영 없음). 되돌리기는 manager 결정 → `git revert` (reset · force 금지).
- 한 커밋 = 한 변경. 메시지에 무엇 · 왜 · "묶음 A". 커밋마다 README 갱신(훅, 반영할 것이 없으면 `# readme:ok`).
- 세션 로그 `docs/log/YYYY-MM-DD.md`는 dev가 쓴다: 오더 · 검수 요청 · 피드백 · 판정을 시각 · 커밋 해시와 한 줄씩. 실명 · 개인정보 · 금액 금지. 진행 상태는 이 문서의 체크박스와 로그에 계속 남긴다(세션이 다시 시작돼도 이어받게).
- 디자인 변경 없음(기존 부품만), 범위 밖(묶음 B–G) 수정 없음, CLAUDE.md 수정 없음, 비밀 값 출력 · 커밋 금지.

## 결정 (하윤, 2026-12-05)

- **학년도 = 달력 해.** `schoolYear()` = 오늘의 해. 방학 · 개학일로 바꾸지 않는다. 준비 화면만 다음 쿼터 · 다음 해를 고를 수 있게(아래 표). "입학 시점 2차례"는 이번 범위 밖.
- **쿼터 기한 = 학사일정의 쿼터 기간.** 개학 ~ "N쿼터 방학" 시작 전날. 그 쿼터에 방학 일정이 없으면 다음 개학 전날(`quarterEnd`), 그해 일정이 아예 없으면 3 · 6 · 9 · 12월 말. 정기 업무와 홈이 같은 함수.
  - `lib/calendar.ts` CALENDAR_2027 기준 기한: **1Q 4/13 · 2Q 8/10 · 3Q 9/12 · 4Q 12/16** (방학 시작 4/14 · 8/11 · 9/13 · 12/17의 전날). 점검표의 "~4/16 · ~9/17"은 방학 끝날, check의 "9/10"은 데이터와 다르다 → 학사일정 데이터가 기준.
- **시안 모드 기본 날짜:** env가 없으면 실제 날짜. 시연 날짜는 Vercel 시안 배포에만 `NEXT_PUBLIC_DEMO_TODAY`.

## 아직 결정 대기 (기존 동작 유지)

| 무엇 | 자리 | 기본값(= 기존 동작) |
| --- | --- | --- |
| 학기 청구 달 · 쿼터 고지 주기 · 9월 3 · 4쿼터 청구 | `lib/rules.ts` `SEMESTER_CHARGE_MONTHS` | `[3, 9]` 그대로. 쿼터 청구 달은 오더서 C대로 학사일정 개학 달. 9월에 두 쿼터가 시작하면 청구 id(`inv-학생-비용-YYYY-MM`) 때문에 학생당 한 건 — 지금 동작을 테스트로 보여 주고 결정에 올린다 |
| 회계 연도 시작 달 | `SchoolInfo.fiscalStartMonth` | 1 (오더서 기본), **화면 칸 없음** |
| 운영 DB의 2027-03-16 기록 | Task 0 | 읽기 전용으로 건수만 세어 manager에 보고(하윤 승인 15:55). 처리 방법은 그다음 결정, 고치지 않는다 |

## 준비 화면에서 다음 학년도 고르기 (완료 기준 B)

전역 학년도는 달력 해 그대로이고, 아래 화면만 고를 수 있게 한다. 고르기 규칙 ①(기간 · 대상은 펼침 목록 `Select`/`YearSelect`)을 따른다.

| 화면 | 지금 | 바꾸는 것 | 12/5 기본 | 12/5에 고를 수 있는 것 | 1/7 기본 |
| --- | --- | --- | --- | --- | --- |
| 시간표 (`app/admin/timetable/page.tsx:167`, 인쇄 머리 `PosterHeader.tsx:20`) | 상수 2027 · 1쿼터 | 머리 오른쪽 "대상 쿼터" `Select`: 이번 쿼터 · 다음 쿼터. 보관 이름 · 해와 인쇄 머리가 고른 값 | 2026학년도 4쿼터 | 2027학년도 1쿼터 | 2027학년도 1쿼터 |
| 당번표 (`app/admin/duty/page.tsx:113`, 인쇄 머리) | 상수 | 같은 "대상 쿼터" `Select` | 2026 4쿼터 | 2027 1쿼터 | 2027 1쿼터 |
| 교과 로드맵 보관 (`app/subjects/roadmap/page.tsx:126`) | 상수 2027 | `ArchiveBar`에 선택 인자 `years`: 주면 "보관" 앞에 해 `Select`(올해 · 다음 해), 이름이 그 해 | 2026 | 2027 | 2027 |
| 로드맵 "채택 전 현행" 자동 보관 (`:116`) | 상수 | `schoolYear()` (자동 기록이라 오늘의 해) | 2026 | — | 2027 |
| 과목 운영안 (`app/subjects/plans/page.tsx:60-61, 68`) | 상수 | 학년도 목록에 `schoolYear() + 1` 추가, "새 과목 운영안"은 고른 학년도 `yf` | 2026 | 2027 | 2027 |
| 명단 학년 · 보고서 · 생기부 · 성적 · 수납 등 나머지 | 상수 2027 | `schoolYear()` | 2026 | (각 화면의 기존 학년도 목록) | 2027 |

`nextQuarter(year, q)` = q < 4면 (year, q + 1), 아니면 (year + 1, 1). `PosterHeader`는 선택 인자 `year` · `quarter`(없으면 오늘)를 받고 모양은 그대로. "대상 쿼터"는 화면 상태만(저장하지 않음).
1/1–1/6은 `quarterOf`가 월 기준으로 "1쿼터"를 준다(2027 1쿼터 개학 전). 학년도 = 달력 해 결정과 맞으므로 그대로 둔다.

## 그대로 두는 것 (완료 기준 D)

- `lib/graduation.ts` `semesterOf` · `semesterEnd`: 1–6월 / 7–12월, 학칙 제16조 제5항 "학기 말(6월, 12월)" 점검 기준과 같다. 3월 가정이 아니라 바꾸지 않는다.
- `components/TuitionCert.tsx:21`: "1–2월이면 지난해" — 연말정산(지난해 납입분을 1월에 냄)용이라 유지, `DEMO_TODAY`만 `today()`로.
- `components/CadenceTodos.tsx`: 바꾼다 (Task 3).

## Review Focus

1. **서버 시간대**: Vercel(UTC) 렌더에서도 한국 날짜 (UTC 15:00 = KST 다음 날). → Task 1 테스트.
2. **기한보다 일찍 "했음"**: 1쿼터 일을 4/10에 끝내면 다음 기한은 2쿼터 기한이어야 한다 (지금은 4/11부터 찾아 1쿼터 기한이 다시 뜸). → Task 3 테스트.
3. **학사일정이 비어 있는 해**: 쿼터 기한 · 청구 달은 월 기준(3 · 6 · 9 · 12월 말, 1 · 4 · 7 · 10월). `quarterRange`가 다른 해 일정을 집지 않는다. → Task 3 · 4 테스트.
4. **1월 거래**: 회계 연도 시작 1월이면 2027-01-15 거래가 2027 예산 · 수납 달 목록에. → Task 5 테스트.
5. **4쿼터 기한**: 4쿼터 방학이 있으면 그 전날(2027: 12/16). 방학이 없으면 `quarterEnd(y, 4)` = 12/31(다음 해 일정은 보지 않음). → Task 3 테스트.

---

### Task 0: 운영 DB의 시연 날짜 건수 세기 (읽기만)

12/2 이후 운영 DB에 `DEMO_TODAY`(2027-03-16)로 저장됐을 수 있는 값: 학적 이력(`lib/store.tsx:274,278`), 입학일 · 상태 날짜, 정기 업무 `lastDone`, 졸업 점검 날짜, 구입 신청일. 실제 날짜로 바뀌면 `lastDone`이 미래라 정기 업무가 계속 "했음"으로 남는다.

- [x] (스크립트는 `scripts/ops/count-demo-date.mjs` dbedddf, manager가 하윤 승인으로 실행) 세션 임시 폴더의 읽기 전용 스크립트로 `hub_kv`를 select만 해서 모음(key)별 `"2027-03-16"` 건수와 필드 이름만 센다. 값 · 이름 · 비밀 값은 출력하지 않는다.
- [x] 같은 스크립트로 "2027 연도 도장"(상수 `SCHOOL_YEAR`가 찍은 값)도 센다(check R2 조건 3): 보관함 `archives`의 `year` · 이름의 "2027학년도", 과목 운영안 `syllabi.year`, 교재 `checkedYear`(`app/subjects/books/page.tsx:42,51,65,68` — 2027로 저장돼 있으면 지금은 "확인 0건", 2027년 1월엔 확인 없이 "확인됨"), 보고서 `period`. 모음별 건수만.
- 상태(12-05 14:53): 이 세션의 권한 검사가 운영 DB 조회를 막음 → manager에 보고, 하윤이 직접 실행하거나 권한을 허락할 때까지 대기. 구현은 Task 0과 무관하게 진행.
- [x] 결과를 manager에 보고하고 로그에 한 줄. 수정 · 삭제하지 않는다. → 결과(2026-12-05): hub_kv 23줄, 2027-03-16 날짜 0건 · 2027 연도 도장 0건. 고칠 데이터 없음.

### Task 1: 오늘 날짜 · 학년도 함수와 결정 대기 블록 — 완료 a84d6ee · 27decee

**Files:**
- Modify: `lib/rules.ts:4-6` (새 함수 + 결정 대기 블록, 옛 상수는 Task 2에서 삭제)
- Modify: `.env.example` (`NEXT_PUBLIC_DEMO_TODAY=` 설명: 시안 모드에서만, 운영 모드는 무시, Vercel 시안 배포에만 넣는다, 비우면 실제 날짜). `.env.local`은 건드리지 않는다.
- Test: `lib/today.test.ts` (새 파일)

**Interfaces:**
- Produces (`lib/rules.ts`):
  - `isCloud(): boolean` — 두 env가 모두 비어 있지 않으면 true. `lib/supabase.ts`의 `CLOUD`도 `isCloud()`를 쓰게 해서 규칙을 한 곳에(check R2 권장 5, `lib/rules.ts`는 `lib/supabase.ts`를 import하지 않는다).
  - `today(now = new Date()): string` — 운영 모드면 `now`의 KST 날짜. 시안 모드면 `NEXT_PUBLIC_DEMO_TODAY`가 있을 때 그 값, 없으면 KST 날짜.
  - `schoolYear(now?: Date): number` = `today(now)`의 해 (달력 해).
  - `nextQuarter(year: number, q: number): { year: number; q: number }`.
  - 결정 대기 상수 `SEMESTER_CHARGE_MONTHS = [3, 9]`.

- [x] **Step 1: 실패하는 테스트**

```ts
// withEnv: 테스트 파일 안의 작은 도우미 — 세 env를 넣고, 끝나면 원래 값으로
test('isCloud: 두 값이 다 있어야 운영 모드, 빈 값은 시안', () => {
  withEnv({ NEXT_PUBLIC_SUPABASE_URL: 'x', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'y' }, () => assert.equal(isCloud(), true));
  withEnv({ NEXT_PUBLIC_SUPABASE_URL: '', NEXT_PUBLIC_SUPABASE_ANON_KEY: '' }, () => assert.equal(isCloud(), false));
  withEnv({ NEXT_PUBLIC_SUPABASE_URL: 'x' }, () => assert.equal(isCloud(), false));
});
test('today: 운영 모드는 한국 날짜 (서버가 UTC여도), 시연 날짜 무시', () => {
  withEnv({ NEXT_PUBLIC_SUPABASE_URL: 'x', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'y', NEXT_PUBLIC_DEMO_TODAY: '2027-03-16' }, () => {
    assert.equal(today(new Date('2027-01-06T15:00:00Z')), '2027-01-07');
    assert.equal(today(new Date('2027-01-06T14:59:00Z')), '2027-01-06');
  });
});
test('today: 시안 모드는 NEXT_PUBLIC_DEMO_TODAY, 없으면 실제 날짜', () => {
  withEnv({ NEXT_PUBLIC_DEMO_TODAY: '2027-02-01' }, () => assert.equal(today(new Date('2026-12-05T03:00:00Z')), '2027-02-01'));
  withEnv({}, () => assert.equal(today(new Date('2026-12-05T03:00:00Z')), '2026-12-05'));
});
test('schoolYear: 달력 해 (12/5 · 1/3 · 1/7)', () => {
  withEnv({ NEXT_PUBLIC_SUPABASE_URL: 'x', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'y' }, () => {
    assert.equal(schoolYear(new Date('2026-12-05T03:00:00Z')), 2026);
    assert.equal(schoolYear(new Date('2027-01-03T03:00:00Z')), 2027);
    assert.equal(schoolYear(new Date('2027-01-07T03:00:00Z')), 2027);
  });
});
test('nextQuarter', () => {
  assert.deepEqual(nextQuarter(2026, 4), { year: 2027, q: 1 });
  assert.deepEqual(nextQuarter(2027, 1), { year: 2027, q: 2 });
});
```
- [x] **Step 2:** `npm test` → `isCloud is not a function`으로 실패
- [x] **Step 3:** 구현 (env 글자 그대로)
- [x] **Step 4:** `npm test && npm run typecheck` 통과
- [x] **Step 5:** 커밋 `묶음 A: today() · schoolYear() · nextQuarter()와 결정 대기 블록` (README: 실행 · 두 가지 모드의 시연 날짜 설명)

### Task 2: 사용처 38개 파일을 함수로 — 완료 f98bae5 · c753459

> 확인 메모: 같은 폴더에서 dev 서버 두 개(3100 · 3101)를 띄우면 `.next`를 같이 써서 env가 섞인다. 날짜 없는 확인은 3100을 잠시 env 없이 다시 띄우거나 check 워크트리(3200)에서.

**Files:** `grep -rln "DEMO_TODAY\|SCHOOL_YEAR" app components lib` (38개) + 아래 UTC 날짜 자리

**커밋 둘 (check R2 조건 2):** ① Step 1 · 3 상수 → 함수 + 상수 삭제 ② Step 2 UTC 날짜 자리. ②만 되돌려도 ①이 선다.

- [x] **Step 1:** `DEMO_TODAY` → `today()`, `SCHOOL_YEAR` → `schoolYear()`. 컴포넌트 밖 모듈 상수로 잡은 곳은 컴포넌트 안으로(탭을 열어 둔 채 날이 바뀌어도 새로 계산). 준비 화면의 다음 해 고르기는 Task 2b.
- [x] **Step 2: UTC · 자체 날짜를 같은 함수로**
  - 반드시: `lib/certificates.ts:40` `certBody` 기본 인자 `today()` (지금 `toISOString` → 오전 9시 전엔 어제), `lib/store.tsx:370` 증명서 번호 연도 `Number(today().slice(0, 4))` (번호는 달력 해마다 새로).
  - 같이: `components/StudentHome.tsx:29,324`, `app/api/me/route.ts:51`, `components/StaffHR.tsx:20,57`, `components/CertIssue.tsx:25,53`, `lib/archive.ts:41,168`, `lib/archiveDocs.ts:29,108`. (`updatedAt` 같은 시각 기록 `toISOString()`은 그대로 — 날짜가 아니라 시각.)
- [x] **Step 3:** `lib/rules.ts`에서 `DEMO_TODAY` · `SCHOOL_YEAR` 삭제 → `npm run typecheck`가 남은 사용처 0을 확인
- [x] **Step 4:** `npm test && npm run typecheck` 통과
- [x] **Step 5: 로컬 모드 브라우저 확인** (Global Constraints의 명령, 포트 3100, 시안 띠 먼저 확인)
  - env 없음: 출석 기본 날짜 · 홈 · 수납 · 정기 업무가 실제 오늘(12/5), 학년도 2026.
  - `NEXT_PUBLIC_DEMO_TODAY=2027-03-16`을 명령 앞에 더해 다시 실행: 같은 화면이 2027-03-16.
  - 운영 모드의 날짜 판별은 Task 1 단위 테스트로 갈음한다(운영 화면 확인이 필요하면 manager에 올림).
- [x] **Step 6:** README(시연 기준일) 갱신 후 커밋 ① `묶음 A: 오늘 날짜 상수를 today() · schoolYear()로 — 운영 모드는 실제 날짜`, 커밋 ② `묶음 A: UTC로 셈하던 날짜 자리를 today()로 — 증명서 날짜 · 번호 연도 등`

### Task 2b: 준비 화면에서 다음 쿼터 · 다음 해 고르기 — 완료 5743bdb

**Files:**
- Modify: `components/PosterHeader.tsx:20` (선택 인자 `year` · `quarter`, 모양 그대로)
- Modify: `app/admin/timetable/page.tsx:167, 212`, `app/admin/duty/page.tsx:113` ("대상 쿼터" `Select`: 이번 쿼터 · `nextQuarter`)
- Modify: `components/ArchiveBar.tsx:7-18` (선택 인자 `years?: number[]`, `label`을 `string | ((year: number) => string)`로), `app/subjects/roadmap/page.tsx:126` (`years={[schoolYear(), schoolYear() + 1]}`)
- Modify: `app/subjects/plans/page.tsx:60-61, 68`

**Interfaces:**
- Consumes: `schoolYear()`, `nextQuarter()`, `quarterOf(today())` (Task 1)
- `PosterHeader({ name, sub, year?, quarter? })`

- [x] **Step 1:** 구현 (`Select`는 `components/ui.tsx` 부품, 새 스타일 없음). 시간표 자동 생성 창의 쿼터 기본값(`app/admin/timetable/page.tsx:343` `useState(1)`)을 "대상 쿼터"로 맞춘다(check R2 권장 4).
- [x] **Step 2:** `npm run typecheck` 통과
- [x] **Step 3:** 로컬 모드 브라우저(오늘 12/5): 시간표에서 "2027학년도 1쿼터"를 고르면 인쇄 미리보기 머리 · 보관 이름이 2027 1쿼터, 당번표 같음, 로드맵 보관에서 2027을 고를 수 있음, 과목 운영안 학년도 목록에 2027이 있고 새로 만들면 2027. 인쇄 머리 모양(글꼴 · 크기 · 위치)은 그대로.
- [x] **Step 4:** README(시간표 · 로드맵 · 과목 운영안) 갱신 후 커밋 `묶음 A: 준비 화면에서 다음 쿼터 · 다음 해 고르기`

### Task 3: 쿼터 기한 함수 하나 (정기 업무 · 홈) — 완료 407461f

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
- `weeksOf(cal, q, year: number)` (`lib/weeks.ts:21-22`, check R2 조건 1): 안에서 `quarterRange(cal, q, year)`. `app/subjects/plans/page.tsx:23, 112, 113`은 오늘의 해가 아니라 **그 운영안의 학년도 `p.year`**를 넘긴다(12월에 2027 운영안을 열면 2027 주차).
- `quarterDeadline(year: number, q: number, cal: CalendarEvent[]): string` (`lib/rules.ts`) — 그해 학사일정에 "q쿼터 방학"이 있으면 그 시작 전날(`quarterRange(cal, q, year).end`), 없으면 `quarterEnd(year, q)`(다음 개학 전날, 그해 일정이 아예 없으면 3 · 6 · 9 · 12월 말).
- `nextDue(t, today, cal)` — **세 번째 인자 `cal` 추가**(홈 · 정기 업무 화면은 `hub.calendar`). 쿼터 주기의 기한 = `quarterDeadline`. `lastDone`이 든 쿼터는 처리된 것으로 보고 그다음 쿼터 기한을 준다. 학기 주기도 같은 원리(`lastDone`이 든 학기 다음). 매주 · 매월 · 매년은 그대로.
- 쿼터 주기의 `dueDay`: 저장된 값은 두되 쓰지 않는다. 정기 업무 입력 창에서 쿼터를 고르면 날짜 칸 대신 "쿼터 기한(학사일정)" 한 줄 안내, 예시 "소방 시설 자체 점검"의 `dueDay: 25`를 뺀다. 21줄 설명은 "쿼터 기한(학사일정)".

- [x] **Step 1: 실패하는 테스트** (`CAL_2027`은 `lib/calendar.ts`의 `CALENDAR_2027`을 그대로 import)

```ts
test('quarterDeadline: 학사일정 쿼터 기간 (개학 ~ 방학 시작 전날)', () => {
  assert.deepEqual([1, 2, 3, 4].map(q => quarterDeadline(2027, q, CAL_2027)), ['2027-04-13', '2027-08-10', '2027-09-12', '2027-12-16']);
  setQuarterStarts(CAL_2027);
  const noBreak = CAL_2027.filter(e => !/1쿼터 방학/.test(e.title));
  assert.equal(quarterDeadline(2027, 1, noBreak), '2027-04-18'); // 방학이 없는 쿼터는 다음 개학 전날
  setQuarterStarts([]);
  assert.equal(quarterDeadline(2028, 1, CAL_2027), '2028-03-31'); // 그해 일정이 없으면 월 기준
});
test('정기 업무 쿼터: 기한 = quarterDeadline, 일찍 끝내면 다음 쿼터', () => {
  const t = { id: 'x', title: '점검', cadence: '쿼터' } as RecurringTask;
  assert.equal(nextDue(t, '2027-01-10', CAL_2027), '2027-04-13');
  assert.equal(nextDue({ ...t, lastDone: '2027-04-10' }, '2027-04-11', CAL_2027), '2027-08-10');
  assert.equal(nextDue(t, '2027-01-10', []), '2027-03-31');
});
test('weeksOf: 운영안 학년도의 주차', () => {
  assert.ok(weeksOf(CAL_2027, 1, 2027)[0].mon.startsWith('2027-01'));
  assert.equal(weeksOf(CAL_2027, 1, 2026).length, 0); // 다른 해 일정은 쓰지 않는다
});
test('정기 업무 쿼터: 개학 전(1/3)에 했음 → 지금 동작을 적어 둔다 (결정 대기)', () => {
  // lastDone 2027-01-03 (quarterOf = 1, 월 기준) → 1쿼터는 처리된 것으로 보고 2쿼터 기한 2027-08-10
});
test('정기 업무 학기: 6월에 끝내면 다음 기한은 12월', () => {
  const t = { id: 'y', title: '학기 점검', cadence: '학기', dueDay: 20 } as RecurringTask;
  assert.equal(nextDue({ ...t, lastDone: '2027-06-05' }, '2027-06-06', CAL_2027), '2027-12-20');
});
```
- [x] **Step 2:** `npm test` → 실패 확인
- [x] **Step 3:** 구현. 기존 recurring 테스트 중 3 · 6 · 9 · 12월을 가정한 쿼터 단언은 새 규칙으로.
- [x] **Step 4:** `npm test && npm run typecheck` 통과
- [x] **Step 5:** 로컬 모드 브라우저(`NEXT_PUBLIC_DEMO_TODAY=2027-03-16`): 홈 "주기별 할 일"의 1쿼터 기한과 정기 업무 화면의 쿼터 기한이 둘 다 4/13
- [x] **Step 6:** README(정기 업무) 갱신 후 커밋 둘(check R2 권장 8): ① `묶음 A: 쿼터 기한을 학사일정 쿼터 기간 함수 하나로 — 정기 업무 · 홈 · 운영안 주차` ② `묶음 A: 쿼터 · 학기 업무를 기한 전에 끝내면 다음 기한으로`
- 범위 밖(고치지 않고 완료 보고에 적음, check R2 권장 7): 매월 주기도 기한 전에 끝내면 같은 기한이 다시 뜬다.

### Task 4: 쿼터 청구 달을 학사일정에서 (학기 청구 달은 결정 대기) — 완료 7211003

**Files:**
- Modify: `lib/rules.ts` (`quarterStartMonths`)
- Modify: `lib/finance.ts:5-15`
- Test: `lib/finance.test.ts:14-20`

**Interfaces:**
- `quarterStartMonths(year: number): number[]` — 그해 "N쿼터 개학" 달(1–12, 겹치면 한 번), 일정이 없으면 `[1, 4, 7, 10]`.
- `chargesInMonth(fee, ym)`: 쿼터 = `quarterStartMonths(해)`, 학기 = `SEMESTER_CHARGE_MONTHS`(기본 `[3, 9]` 그대로).

- [x] **Step 1: 실패하는 테스트**

```ts
test('chargesInMonth 쿼터: 학사일정 개학 달', () => {
  setQuarterStarts(CAL_2027);
  const q = { ...tuition, cycle: '쿼터' as const };
  assert.deepEqual(['2027-01', '2027-03', '2027-04', '2027-09', '2027-10'].map(m => chargesInMonth(q, m)), [true, false, true, true, false]);
  setQuarterStarts([]);
  assert.equal(chargesInMonth(q, '2027-04'), true);
});
test('9월에 3 · 4쿼터가 함께 시작하면 쿼터 청구는 학생당 한 건 (지금 동작, 결정 대기)', () => {
  setQuarterStarts(CAL_2027);
  const inv = generateInvoices([student], [{ ...tuition, cycle: '쿼터' }], [], '2027-09', []);
  assert.equal(inv.filter(i => i.studentId === student.id).length, 1);
  setQuarterStarts([]);
});
```
기존 `chargesInMonth({ …쿼터 }, '2027-06') === true` 단언은 새 규칙으로 바꾸고, 학기 단언(`'2027-03' → true`)은 그대로 둔다. (`generateInvoices` 인자 순서는 `lib/finance.ts`의 실제 시그니처에 맞춘다.)
- [x] **Step 2:** `npm test` → 실패 확인
- [x] **Step 3:** 구현, `QUARTER_MONTHS` 삭제, `SEMESTER_MONTHS` → `SEMESTER_CHARGE_MONTHS`
- [x] **Step 4:** `npm test` 통과
- [x] **Step 5:** README(수납) 갱신 후 커밋 `묶음 A: 쿼터 청구 달을 학사일정 개학 달로 (학기는 결정 대기)`

### Task 5: 회계 연도 시작 달 (기본 1월, 화면 칸 없음) — 완료 5f8e0c3

**Files:**
- Modify: `lib/types.ts:141-148` (`SchoolInfo.fiscalStartMonth?: number`) ↔ `supabase/schema.sql:451-456` (`fiscal_start_month int not null default 1`, 파일만 — 운영 DB에 실행하지 않는다)
- Modify: `lib/budget.ts:18, 51, 103` (`schoolYearOf`, `budgetReport`, `projectSummary`)
- Modify: `components/Finance.tsx:20-28` (`monthsOf` → `fiscalMonths`), `:381`
- Test: `lib/budget.test.ts:8-9`

**Interfaces:**
- `schoolYearOf(date: string, startMonth = 1): number`
- `fiscalMonths(today: string, startMonth = 1): string[]` (`lib/budget.ts`로 옮김) — 그 회계 연도 열두 달 `YYYY-MM`.
- `budgetReport(…, startMonth = 1)`, `projectSummary(…, startMonth = 1)`. `Finance.tsx`는 `hub.schoolInfo?.fiscalStartMonth ?? 1`을 넘긴다.

- [x] **Step 1: 실패하는 테스트**

```ts
test('schoolYearOf: 기본 1월, 설정으로 바꿈', () => {
  assert.equal(schoolYearOf('2027-01-15'), 2027);
  assert.equal(schoolYearOf('2026-12-31'), 2026);
  assert.equal(schoolYearOf('2027-02-28', 3), 2026);
  assert.equal(schoolYearOf('2027-03-01', 3), 2027);
});
test('fiscalMonths: 1월 시작이면 1–12월', () => {
  const m = fiscalMonths('2027-01-15');
  assert.equal(m[0], '2027-01'); assert.equal(m[11], '2027-12');
  assert.equal(fiscalMonths('2027-01-15', 3)[0], '2026-03');
});
test('budgetReport: 1월 거래가 그해 예산에', () => {
  // 2027-01-20 분류된 출금 한 건 + 2027 예산 줄 → budgetReport(…, 2027)의 그 항목 실제 지출 > 0
});
```
(`budgetReport`의 실제 시그니처 · 반환 필드에 맞춰 단언을 적는다.)
- [x] **Step 2:** `npm test` → `schoolYearOf('2027-01-15') === 2026`으로 실패
- [x] **Step 3:** 구현 (화면 칸은 만들지 않는다)
- [x] **Step 4:** `npm test && npm run typecheck` 통과
- [x] **Step 5:** README(수납) 갱신 후 커밋 `묶음 A: 회계 연도 시작 달 설정값 (기본 1월) — 수납 달 목록 · 예산`

### Task 6: 확인과 검수 요청

- [x] `npm test && npm run typecheck` 결과 저장 (57/57, 타입 오류 0)
- [x] 고정 서식 확인(로컬 모드): 시간표 · 당번표 인쇄 미리보기, 학습 진도 보고서 — 모양 그대로, 글자만(학년도 · 쿼터)
- [x] `git diff main --stat`으로 저장 키 · `lib/seed.ts` · 저장 형식 변경 없음 확인
- [x] 로그 한 줄 + check에 검수 요청(SendMessage): 한 것 / 브랜치 `feat/today-calendar` · 커밋 해시 / 테스트 결과 / 스스로 확인한 것(테스트, DESIGN.md · 토큰 · 부품, 고정 서식) / 남은 결정 대기(학기 청구 달 · 쿼터 고지 · 9월 두 쿼터, 회계 연도 시작 달, Task 0 보류). push · main 반영은 하지 않는다.
