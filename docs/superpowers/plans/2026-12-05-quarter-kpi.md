# 쿼터 KPI (묶음 K) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 학생이 쿼터마다 KPI 3개까지 정하고 담임이 승인 · 발표 평가하는 한 바퀴를 학생 화면 · 담임 화면 · 졸업 지표 · 홈 할 일에 넣는다 (2027-01-07 1쿼터부터).

**Architecture:** 규칙은 전부 `lib/quarterKpi.ts`의 순수 함수(상태 전이 · 검사 · 달성률 · 시기)에 두고, 학생 쓰기(`/api/me` POST `kpi`)와 담임 화면(store)이 같은 함수를 부른다. 저장은 hub_kv 새 키 `quarterKpis`(학생 × 쿼터 한 장, id 고정)이고 운영 SQL은 없다.

**Tech Stack:** Next.js 15 App Router, React 19, TypeScript, `node --test`(lib/*.test.ts, lib 사이 import는 `.ts` 확장자).

**Spec:** `docs/superpowers/specs/2026-12-05-quarter-kpi-design.md` + 하윤 결정(아래 Global Constraints). spec 7절 ④는 결정으로 바뀌었다 — 이 계획이 우선.

## Global Constraints

- 발표 평가 단계 = `['우수', '충족', '보완']`, 점수 없음.
- 졸업 · 수료 지표표의 충족 판정에 KPI를 넣지 않는다(2027 1학기는 "학생 기록" 줄에 기록만).
- 달성률 = (지금 − 출발) ÷ (목표 − 출발), 지금 = `log`의 가장 늦은 주 값.
- **전 반(어니스트 · 드림 · 콜링) 학생이 항목과 숫자를 쓴다.** 담임은 검토 · 승인(고쳐서 승인 포함) · 돌려보내기 · 발표 평가. 반별 담임 지정 규칙 없음. **콜링반은 ③ 성장·진로 필수.** 담임 도구: "반 전체에 기본 틀 넣기"(미작성 학생에게 작성 중 초안, 문구는 "예시"로 보임, 학생이 고쳐 보냄) · 개별 학생 초안 넣기. 초1 · 2 보조: "이대로 할게요"(= 보내기) · 실적 "+1".
- 주간 계획 연결 = KPI 띠의 "이번 주 계획으로 가기" 링크 한 줄만.
- 어니스트반 전원이 쓴다.
- 학습 진도 보고서(`components/ReportSheet.tsx` 등 고정 서식) · 학부모 월간 일지(`lib/monthlyLog.ts`)는 바꾸지 않고 KPI를 읽지 않는다. AI(`lib/ai.ts`)에 보내지 않는다.
- 화면 문구 한국어, BI 색 · `tokens.css` 컴포넌트 토큰만, `.page.flat`, 고르기 규칙(DESIGN.md · CLAUDE.md "고르기 규칙"), 상태 색은 `--tone-*` 네 가지, 막대 없음.
- `lib/types.ts` ↔ `supabase/schema.sql` 1:1. 저장 키 · 기존 데이터 불변. hub_kv 새 키 `quarterKpis`(운영 SQL 불필요, `supabase/hub_phase1c.sql` 확인함).
- 브랜치 `feat/k-quarter-kpi`, 작은 커밋, 커밋마다 README 갱신(또는 `# readme:ok`). 검수 요청 첫 줄에 바뀌는 운영 화면.

## Review Focus

1. 쿼터가 바뀐 첫날(지난 쿼터 장이 "진행 중"인 채로 새 쿼터) — 학생은 새 쿼터 장을 쓰고, 지난 장은 읽기만, 담임 할 일 "발표 평가"에는 지난 장이 남는다 → Task 1 `shownStatus` · Task 5 할 일 테스트.
2. 학생이 승인 뒤 `items`를 통째로 보내 목표를 바꾸려는 요청 → 서버는 `log` 외 무시 → Task 1 `studentKpi` 테스트.
3. 학사일정에 쿼터 개학 · 방학 일정이 없는 해 → `quarterRange`가 null이어도 첫 주 · 마감 창 계산이 터지지 않고 월 기준(`quarterEnd`)으로 → Task 1 `kpiWindow` 테스트.
4. 같은 주에 실적을 두 번 적음(덮어씀) · 미래 주 · 쿼터 밖 주 → Task 1 테스트.
5. 담임이 승인하는 동안 학생이 실적을 넣음(동시 쓰기) → `merge3` 결과에 둘 다 → Task 2 테스트.

---

### Task 1: 규칙 — `lib/quarterKpi.ts` (TDD)

**Files:**
- Modify: `lib/types.ts` (KpiKind · KpiStatus · ShownStatus · KpiItem · QuarterKpi, `HubState.quarterKpis?: QuarterKpi[]`)
- Modify: `supabase/schema.sql` (`create table if not exists quarter_kpis` — id text pk, student_id, period text, status text check(6값), items jsonb, return_note, drafted_by, approved_by, approved_at timestamptz, closed_by, presentation jsonb, history jsonb, updated_at; unique(student_id, period))
- Create: `lib/quarterKpi.ts`, `lib/quarterKpi.test.ts`

**Interfaces — Produces:**
- 타입: spec 3절 그대로, 단 `KpiStatus = '작성 중' | '검토 대기' | '돌려받음' | '승인' | '마감 제출' | '확정'`, `ShownStatus = KpiStatus | '미작성' | '작성 안 함'`, `KpiItem.log: Record<string, number>`.
- `export const KPI_KINDS: KpiKind[] = ['학업 결과', '학업 과정', '성장·진로']`
- `export const PRESENT_GRADES = ['우수', '충족', '보완'] as const`
- `export const kpiId = (sid: string, period: string) => \`kpi-${sid}-${period}\``
- `export function currentOf(item: KpiItem): number | null` — 가장 늦은 주 키의 값.
- `export function achievement(item: KpiItem): number | null` — 1 = 100%, 위쪽 안 자름, 아래 0에서 자름, log 없으면 null, target = start면 1 또는 0.
- `export function quarterRate(s: QuarterKpi): number | null` — 항목별 `Math.min(1, achievement)` 평균(null 항목 제외, 모두 null이면 null).
- `export function validateItems(items: KpiItem[], calling: boolean): string | null` — 오류 문구 또는 null. 이름이 "예시 · "로 시작하면 "예시를 내 목표로 고쳐 주세요".
- `export function sameStartTarget(items: KpiItem[]): string[]` — target === start인 항목 이름들. 학생 보내기에서는 오류("출발과 목표가 같아요"), 담임 승인에서는 화면 경고만(유지형 KPI 허용).
- `export function kpiWindow(cal: CalendarEvent[], period: string, today: string): { start: string; end: string; firstWeek: boolean; lastWeek: boolean; finalOpen: boolean; ended: boolean }` — 범위는 `quarterRange`, 없으면 `quarterEnd`/월 기준. firstWeek = 시작부터 수업일 5일(`isNoClassDay`), lastWeek = 끝에서 수업일 5일, finalOpen = today ≥ end − 14일, ended = today > end.
- `export function shownStatus(s: QuarterKpi | undefined, ended: boolean): ShownStatus` — 저장하지 않는 계산 값.
- `export type StudentKpiOp = { op: 'save'; items: KpiItem[] } | { op: 'send'; items?: KpiItem[] } | { op: 'recall' } | { op: 'log'; itemId: string; week: string; value: number } | { op: 'close' }`
- `export function studentKpi(list: QuarterKpi[], req: StudentKpiOp, ctx: { sid: string; period: string; calling: boolean; now: string; week: string; finalOpen: boolean; range: { start: string; end: string } }): QuarterKpi[] | { error: string }` — 학생 것 한 장만 바꾼 전체 목록. 학생이 보낸 status · approvedBy · presentation · history · period · id · draftedBy · returnNote는 쓰지 않는다(요청 타입에 없음 + 런타임에도 items만 정리: `cleanItems` 내부 함수가 id · kind · name · measure · unit · start · target만 남기고 log는 기존 값 유지).
- `export type StaffKpiOp = { op: 'draft'; items: KpiItem[] } | { op: 'approve'; items?: KpiItem[] } | { op: 'return'; note: string } | { op: 'editTarget'; itemId: string; target: number; reason: string } | { op: 'closeFor' } | { op: 'evaluate'; grade: typeof PRESENT_GRADES[number]; note?: string } | { op: 'reopen'; reason: string }` — reopen: 확정 → 마감 제출, presentation 지움, 이력 "확정 풀기: (사유)", 사유 필수("확정을 풀 때는 사유를 적어 주세요").
- `export function staffKpi(s: QuarterKpi | undefined, op: StaffKpiOp, ctx: { sid: string; period: string; by: string; byName: string; now: string; calling: boolean }): QuarterKpi | { error: string }`
- 주 경계: `log`의 주(월요일 키)는 **그 주(월~일)가 쿼터 기간과 하루라도 겹치면 허용**, 그리고 ctx.week(이번 주) 이하. `export function weekInQuarter(week: string, range: { start: string; end: string }): boolean`.
- `QuarterKpi.draftedBy` + 항목 숫자가 0이 아니면(담임이 숫자까지 넣은 개별 초안) 학생 화면에 "이대로 할게요"를 보인다: `export const canAcceptDraft = (s: QuarterKpi) => !!s.draftedBy && s.status === '작성 중' && validateItems(s.items, false) === null && sameStartTarget(s.items).length === 0`.
- `export const KPI_EXAMPLES: Record<GradTrack, Omit<KpiItem, 'id' | 'log' | 'start' | 'target'>[]>` — 이름 앞에 "예시 · "(초등: 독서 권수 · 수학 단원 · 영어 낭독 / 중등 · 고등: 수학 단원 · 영단어 정답률 · 진로 독서). start · target은 0으로 넣고 학생이 정한다.

- [ ] **Step 1: 실패하는 테스트 쓰기** (`lib/quarterKpi.test.ts`, 값은 그대로)

```ts
const it = (o: Partial<KpiItem>): KpiItem => ({ id: 'a', kind: '학업 결과', name: '수학 단원', measure: '지금까지 통과한 단원 수', unit: '단원', start: 2, target: 6, log: {}, ...o });
test('달성률: 출발점부터', () => {
  assert.equal(achievement(it({ log: { '2027-01-11': 4 } })), 0.5);
  assert.equal(achievement(it({ start: 0, target: 10, log: { '2027-01-11': 13 } })), 1.3);   // 초과 안 자름
  assert.equal(achievement(it({ start: 40, target: 20, log: { '2027-01-11': 30 } })), 0.5); // 감소형
  assert.equal(achievement(it({ log: { '2027-01-11': 1 } })), 0);                           // 뒤로 감 → 0
  assert.equal(achievement(it({ start: 5, target: 5, log: { '2027-01-11': 5 } })), 1);      // 0 나누기 없음
  assert.equal(achievement(it({ start: 5, target: 5, log: { '2027-01-11': 4 } })), 0);
  assert.equal(achievement(it({})), null);
  assert.equal(currentOf(it({ log: { '2027-01-18': 5, '2027-01-11': 3 } })), 5);            // 가장 늦은 주
});
test('쿼터 달성률은 항목마다 100%에서 자른 평균', () => { /* 1.3 · 0.5 → 0.75 */ });
test('예시 틀 그대로는 못 보낸다 · 출발 = 목표면 학생 보내기는 막고 담임 승인은 통과', () => {
  assert.equal(validateItems([it({ name: '예시 · 독서 권수' })], false), '예시를 내 목표로 고쳐 주세요');
  assert.deepEqual(sameStartTarget([it({ start: 0, target: 0 })]), ['수학 단원']);
  // studentKpi send → { error: '출발과 목표가 같아요' }, staffKpi approve 같은 장 → 승인됨
});
test('canAcceptDraft: 담임이 숫자까지 넣은 개별 초안만', () => {});
test('확정 풀기: 사유 필수, 확정 → 마감 제출, 발표 평가 지움, 이력 한 줄', () => {});
test('주 경계: 개학 주 월요일(1/4)은 허용, 12/28 거절, 방학 주 거절, 미래 주 거절', () => {
  const range = { start: '2027-01-07', end: '2027-04-14' };
  assert.equal(weekInQuarter('2027-01-04', range), true);
  assert.equal(weekInQuarter('2026-12-28', range), false);
  assert.equal(weekInQuarter('2027-04-12', range), true);  // 4/12~4/18 주는 4/14와 겹침
  assert.equal(weekInQuarter('2027-04-19', range), false); // 방학 주
});
test('검사: 1~3개 · 종류 중복 · 필수 칸 · 콜링 ③', () => {
  assert.match(validateItems([], false)!, /하나 이상/);
  assert.match(validateItems([it({}), it({ id: 'b' })], false)!, /종류/);
  assert.match(validateItems([it({ name: '' })], false)!, /이름/);
  assert.equal(validateItems([it({})], true), '콜링반은 성장·진로 KPI가 꼭 있어야 해요');
  assert.equal(validateItems([it({}), it({ id: 'c', kind: '성장·진로' })], true), null);
});
test('학생 전이: 보내기 → 회수 → 다시 보내기, 승인 뒤엔 log만', () => { /* save → send(status 검토 대기) → recall(작성 중) → send; staff approve 후 save는 { error }, log는 그 주 값만 바뀌고 target 그대로 */ });
test('학생이 보낸 status · presentation · history · period는 버린다', () => { /* items에 섞어 보내도 결과 장에 없음, period는 ctx 값 */ });
test('log: 미래 주 · 같은 주 덮어씀 · 지난 쿼터 장 불가', () => { /* week > ctx.week → error, 같은 주 두 번 → 마지막 값, ctx에 range를 넘겨 weekInQuarter 검사 */ });
test('마감 제출은 finalOpen일 때만, 그 뒤엔 아무것도 못 고침', () => {});
test('담임: 고쳐서 승인은 이력 한 줄(toStudent), 돌려보내기는 한마디 필수, 콜링 ③ 없으면 승인 불가', () => {
  // approve with items target 8→6: history 마지막 = { text: '담임이 수학 단원 목표 8 → 6 단원으로 고쳐 승인', toStudent: true }
});
test('담임: 대신 마감 · 발표 평가 → 확정, 확정 뒤 reopen 외 모든 op 거절', () => {});
test('담임 초안: 없음 · 작성 중 · 돌려받음에만, draftedBy', () => {});
test('shownStatus: 장 없음 → 미작성, 쿼터 끝난 뒤 작성 중 · 돌려받음 · 검토 대기 · 없음 → 작성 안 함, 승인 · 마감 제출 · 확정은 그대로', () => {});
test('kpiWindow: 2027 1쿼터 첫 주는 1/7~1/13, 마감 창은 3/31부터 (개학 1/7, 방학 4/15 일정 → 끝 4/14)', () => {
  const cal = [{ start: '2027-01-07', title: '1쿼터 개학' }, { start: '2027-04-15', title: '1쿼터 방학' }] as CalendarEvent[];
  assert.equal(kpiWindow(cal, '2027-Q1', '2027-01-13').firstWeek, true);
  assert.equal(kpiWindow(cal, '2027-Q1', '2027-01-14').firstWeek, false);
  assert.equal(kpiWindow(cal, '2027-Q1', '2027-03-31').finalOpen, true);
  assert.equal(kpiWindow(cal, '2027-Q1', '2027-03-30').finalOpen, false);
  assert.equal(kpiWindow([], '2027-Q1', '2027-03-31').end, '2027-03-31'); // 일정 없는 해: 월 기준
});
```
(방학 일정이 4/15면 쿼터 끝은 4/14 — `quarterRange`가 방학 전날을 끝으로 둔다.)

- [ ] **Step 2: 실패 확인** — Run: `node --test lib/quarterKpi.test.ts` → Expected: FAIL (`Cannot find module './quarterKpi.ts'`).
- [ ] **Step 3: 타입 · 스키마 · `lib/quarterKpi.ts` 구현** — 위 Interfaces 그대로. 이력 문구는 테스트 문구 그대로. 오류 문구: 빈 목록 "KPI를 하나 이상 적어 주세요", 4개 이상 "KPI는 3개까지예요", 종류 중복 "종류마다 하나씩 적어요", 이름 · 측정 방법 · 단위 "이름 · 측정 방법 · 단위를 적어 주세요", 숫자 "출발 · 목표는 숫자로 적어요", 돌려보내기 "돌려보낼 때는 한마디를 적어 주세요", 상태 불일치 "지금은 고칠 수 없어요".
- [ ] **Step 4: 통과 확인** — Run: `npm test` → Expected: 새 테스트 포함 모두 pass. `npm run typecheck` → 0.
- [ ] **Step 5: 커밋** — `git add lib/types.ts supabase/schema.sql lib/quarterKpi.ts lib/quarterKpi.test.ts README.md` · "K1 쿼터 KPI 규칙(전이 · 검사 · 달성률 · 시기) + 타입 · 스키마"

### Task 2: 저장 경로 — 학생 `/api/me` · `studentView` · 동시 쓰기

**Files:**
- Modify: `app/api/me/route.ts` (POST `action: 'kpi'`), `lib/studentView.ts` (`kpi` 필드), `lib/store.tsx` (`saveQuarterKpi(s: QuarterKpi)` + 명단에서 지운 학생 정리 `gone` 블록에 `quarterKpis`도 `keep`)
- 등록이 필요 없는 곳(확인함): 저장 · 받기는 `lib/kv.ts` `toStored`가 HubState 항목을 모두 돈다(SKIP 목록에 없으면 자동), 데이터 내보내기 `lib/exportData.ts`는 `hils-hub-demo-v2` 전체, 가져오기 `app/api/dev-import`는 `toStored` 사용. `quarterKpis?`는 선택 항목이라 seed 기본값 없이 읽는 곳마다 `|| []`.
- Test: `lib/quarterKpi.test.ts`(merge3 3경우), `lib/kv.ts`는 바꾸지 않음

**Interfaces:**
- Consumes: Task 1 `studentKpi`, `kpiWindow`, `kpiId`, `shownStatus`.
- Produces: `studentView(...).kpi: { current: QuarterKpi | null; shown: ShownStatus; window: ReturnType<typeof kpiWindow>; past: QuarterKpi[]; calling: boolean }` (past = 확정 · 마감 제출 · 승인인 지난 쿼터 장, 최근 순). store `saveQuarterKpi(s: QuarterKpi): void`(`upsert`).
- POST body `{ action: 'kpi'; req: StudentKpiOp }` → 서버가 `setQuarterStarts(calendar)` 후 `period = periodOf(today())`, `week = mondayOf(today())`, `calling = student.classGroup === '콜링반'`, `finalOpen = kpiWindow(...).finalOpen`로 ctx를 만들고 `mutateKey<QuarterKpi[]>('quarterKpis', cur => studentKpi(cur || [], req, ctx))`, `{error}`면 `Refuse`(400). 학생이 보낸 sid · period는 쓰지 않는다.

- [ ] **Step 1: 실패하는 테스트** — `merge3`(lib/kv.ts)로: (base 승인 전 장) 학생 log 추가 ‖ 담임 status 승인 → 둘 다 남음; 학생 log '2027-01-11' ‖ 담임 target 8→6 → 둘 다; 같은 주 log 둘 다 → local 값.
- [ ] **Step 2: 실패 확인** — `node --test lib/quarterKpi.test.ts` (테스트가 merge3를 부르면 바로 통과할 수 있다 — 통과하면 저장 모양(log 객체 · id 고정)이 맞다는 확인으로 남긴다).
- [ ] **Step 3: route · studentView · store 구현**.
- [ ] **Step 4:** `npm test`, `npm run typecheck` → 0. 로컬 모드에서 장 하나를 store로 넣고 "데이터 내보내기" JSON의 `hub.quarterKpis`에 그 장이 있는지 확인(그리고 지움). `/api/me`는 운영 전용이라 화면 확인은 Task 4 미리보기로.
- [ ] **Step 5: 커밋** "K2 학생 KPI 저장 경로(/api/me kpi) · studentView · 동시 쓰기 테스트"

### Task 3: 담임 화면 `/students/kpi`

**Files:**
- Create: `app/students/kpi/page.tsx`, `components/KpiReview.tsx`(검토 창)
- Modify: `components/Shell.tsx:32` 다음 줄에 `{ href: '/students/kpi', label: '쿼터 KPI' }`, `app/system.css`(필요한 것만, 토큰 변수만)

**Interfaces:** Consumes Task 1 전부 + store `saveQuarterKpi`, `hub.calendar`, `KPI_EXAMPLES`, `trackOf`(lib/graduation.ts).

화면(spec 5절 담임 + 결정 ④; 검토 창의 동작은 늘 그 순간 store의 장을 다시 읽어 `staffKpi`에 넘긴다):
- 머리 아래 `.period-bar`에 쿼터 `Select`(이번 쿼터 기본, 장이 있는 지난 쿼터들). `CountStrip`(검토 대기 · 돌려보냄 · 진행 중 · 발표 평가 대기 · 확정 · 미작성 · 작성 안 함 — `shownStatus` 기준). `ListTabs`(검토 대기 기본 | 미작성 | 진행 중 | 발표 평가 대기 | 전체) + 반 `ClassFilter`. 담임 계정이면 내 담임 학생 기본(홈 할 일과 같은 규칙).
- "반 전체에 기본 틀 넣기": 고른 반의 미작성 학생에게 `staffKpi(undefined, { op: 'draft', items: 예시 })`, 결과 토스트 "N명 넣음 · M명 건너뜀". 버튼 옆 작은 글 "예시 틀이에요. 학생이 고쳐서 보냅니다".
- 표: 학생 · 상태 · KPI 이름들 · 쿼터 달성률(`quarterRate`, 소수 없이 %) · 열기.
- `KpiReview`(공통 `.modal`): 칸 편집 가능(검토 대기일 때), 버튼 승인(고친 곳 있으면 "고쳐서 승인") · 돌려보내기(한마디 칸 열림, 필수) · 닫기. 승인 옆 한 줄 "셀 수 있나 · 내 힘으로 · 출발점 · 주 단위". 승인 · 돌려보내기 · 확인 후 같은 탭의 다음 학생으로, 머리에 "3 / 7". 진행 중이면 목표 고치기(사유) · 대신 마감. 마감 제출이면 KPI 최종 값 · 달성률 · 그 쿼터 자기 평가(읽기) + 발표 평가 `.seg`(우수 · 충족 · 보완, 3값이라 세그먼트) + 한마디 + 확인(잠금). 미작성 · 작성 중이면 "초안 넣기"(예시로 채운 편집 칸).

- [ ] **Step 1:** 화면 구현(규칙은 전부 Task 1 함수 호출, 화면에서 상태를 직접 바꾸지 않는다).
- 누가 승인하나: 학생 권한(`students`)이 있는 교직원 모두(교사 2~3명이라 담임만으로 막지 않는다). 담임 계정은 기본 목록이 내 담임 학생일 뿐.
- [ ] **Step 2: 확인** — 동시에 고친 경우: 검토 창을 연 채 다른 탭(학생 미리보기 대신 store로)에서 그 장을 "작성 중"(회수)으로 바꾼 뒤 승인 → `staffKpi`가 지금 저장 값 기준으로 다시 검사해 "지금은 고칠 수 없어요"를 띄우는지(담임이 옛 화면으로 덮지 않음). 그다음 3100(로컬 모드, 시연 날짜)에서 시드 학생으로: 기본 틀 넣기 → 학생 대신 보내기는 화면에 없으므로 store로 검토 대기 장 2개를 임시로 넣고(백업 · 복원) 승인 → "2 / 2" 넘어감, 돌려보내기 한마디 없으면 막힘, 콜링 ③ 없는 장 승인 막힘. 1210 · 1024 · 768 · 390 넘침 0 · 주요 버튼 하나.
- [ ] **Step 3:** `npm test` · typecheck, 커밋 "K3 담임 쿼터 KPI 화면(검토 · 고쳐서 승인 · 다음 학생 · 기본 틀 · 발표 평가)" + README 화면 목록 한 줄.

### Task 4: 학생 KPI 띠 (시안 → check → 구현)

**Files:**
- Modify: `components/StudentHome.tsx`(계획 탭 맨 위 띠 + 홈 요약 한 줄, `Me` 타입에 `kpi`), `app/system.css`(`.stu-kpi*`), `lib/previewFixtures.ts`(반마다 채운 학생: 진행 중 · 돌려받음 · 발표 준비 각 한 장, 초2 학생 하나는 담임 초안 "이대로 할게요" 상태)

**Interfaces:** Consumes Task 2 `me.kpi`, POST `{ action: 'kpi', req }`(미리보기에서는 기존처럼 저장 안 함 토스트).

- [ ] **Step 1: 시안** — frontend-design 스킬로 띠의 접힘 · 펼침 · 빈 상태 · 돌려받음 · 발표 준비 · 끝 다섯 상태 + "KPI 1개만 쓴 학생" + "이름 40자 KPI"를 1240 · 390으로 보인 시안(정적 HTML, 스크래치 폴더) → check에 먼저 보내고 승인 뒤 Step 2.
- [ ] **Step 2: 구현** — spec 5절 학생: 접힌 띠(KPI당 한 줄 "지금 4 / 목표 6 단원"), 펼친 채 나오는 때(미작성 · 쓰는 중 · 다시 고쳐 주세요 · `finalOpen`), 학생 문구 표(spec 4절), 종류별 안내 한 줄, 담임 초안이면 "예시" 표시 + "이대로 할게요", 초1 · 2(`gradeLabel` '초1' · '초2')는 실적 "+1", "이번 주 계획으로 가기" 링크(계획 탭 주간 계획으로 스크롤), history `toStudent` 줄, 마감 제출 화면에 그 쿼터 자기 평가(면담 완료면 읽기만), 지난 쿼터 `Select`. 막대 없음.
- [ ] **Step 3: 확인** — `/preview/student` 1240 · 1024 · 768 · 390: 주간 계획 제목이 첫 화면(820px) 안, 넘침 0, 다섯 상태 학생 전환.
- [ ] **Step 4:** 커밋 "K4 학생 KPI 띠(계획 탭) · 홈 요약 · 미리보기 가상 KPI".

### Task 5: 졸업 지표 한 줄 · 홈 할 일 · 기록 ZIP · 새지 않음

**Files:**
- Modify: `components/GradRecords.tsx`(학생 줄 "쿼터 KPI" 한 줄), `app/page.tsx`(할 일 4종), `lib/archive.ts`(+ `lib/archiveDocs.ts`: `NNNN학년도/교과/쿼터 KPI.docx`)
- Create: `lib/kpiTodos.ts` (`export function kpiTodos(list: QuarterKpi[], students: Student[], cal: CalendarEvent[], today: string): { review: number; missing: number; evaluate: number; notClosed: number }`), 테스트는 `lib/quarterKpi.test.ts`에 더함
- Test: 새지 않음 — (1) `buildMonthly`(lib/monthlyLog.ts)에 KPI 이름 "KPI표식XYZ"가 든 hub 조각을 섞어 넣어도 결과 JSON에 없음 (2) 진도 보고서는 순수 생성 함수 없이 `components/ReportSheet.tsx`가 store를 읽으므로 정적 검사: `components/ReportSheet.tsx` · `components/Roadmap.tsx` · `lib/reports.ts` · `lib/monthlyLog.ts` · `lib/ai.ts` 소스에 `quarterKpis` 문자열이 없다(`fs.readFileSync`).

규칙: review = 검토 대기 수(늘), missing = `firstWeek`일 때 미작성 수, evaluate = 마감 제출 수(지난 쿼터 장 포함), notClosed = `lastWeek`일 때 승인(진행 중) 수. 담임 범위는 홈의 `planStudents`와 같은 규칙. 졸업 줄: 확정 장만 "1쿼터 달성 78% · 발표 충족", 없으면 "—".

- [ ] **Step 1: 실패하는 테스트** — kpiTodos: 2027-01-12(첫 주) 미작성 2 → missing 2, 2027-01-14 → 0; 지난 쿼터 마감 제출 1 → 다음 쿼터에도 evaluate 1; 새지 않음 2건.
- [ ] **Step 2:** 실패 확인 → **Step 3:** 구현 → **Step 4:** `npm test` · typecheck, 홈 · 졸업 지표 1210 · 390 확인 → **Step 5:** 커밋 "K5 졸업 지표 KPI 줄 · 홈 할 일 · 기록 ZIP" + README.

### 끝: check 검수 → manager 반영
- 검수 요청 첫 줄: "운영 화면 변경: 학생 > 쿼터 KPI(새), 학생 화면 계획 탭 · 홈, 홈 할 일, 졸업 · 수료 지표 학생 기록, 기록 ZIP". CLAUDE.md 현재 상태 문장은 manager에게 보낸다(직접 고치지 않음).
