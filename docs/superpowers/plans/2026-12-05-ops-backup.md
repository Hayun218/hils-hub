# 묶음 B: 운영 백업 · 문서 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 운영 모드(Supabase)에서 관리자가 "데이터 내보내기"로 hub_kv 전체 · 계정 · 파일을 `hils-hub-export` v1 호환 파일로 받고, 권한 때문에 못 읽은 모음은 "빠진 모음"으로 보이며, 복원 절차와 README가 운영 모드 기준이 된다.

**Architecture:** 순수 함수 `lib/opsExport.ts`(줄 → 내보내기 파일 · 빠진 모음 · 파일 나누기, 테스트)와 브라우저 실행 `lib/exportData.ts` `exportCloud()`(관리자 로그인 세션으로 RLS 그대로 읽기 — service role을 쓰지 않는다). 화면은 프로필 메뉴의 기존 "데이터 내보내기" 자리 + 기존 `.modal` 창 하나. 마지막 내보내기는 `HubState.exportLog`(hub_kv 한 줄)에 남긴다.

**Tech Stack:** Next.js 15 · React 19 · @supabase/supabase-js · jszip(이미 있음, `lib/xlsx.ts`) · node --test

**Spec:** manager 오더 "묶음 B (운영 백업 · 문서)" 2026-12-05 (A–F, 결정 대기, 하지 말 것). 근거 코드: `lib/exportData.ts`, `lib/cloudSync.ts`, `lib/kv.ts`, `lib/fileStore.ts`, `supabase/hub_phase1*.sql`.

## Global Constraints

- 내보내기는 **관리자(`admin` 권한)만** 보인다. 관리자가 아니면 메뉴 자체가 없다.
- 형식: `format: 'hils-hub-export'`, `version: 1`, 필드 `exportedAt · origin · hub · accounts · files`는 지금(`lib/exportData.ts`)과 같은 이름 · 같은 뜻. 새 필드는 더하기만 한다(`source: 'cloud'`, `missing`, `fileIndex`, `fileParts`).
- `hub`는 화면 상태 모양(`fromStored` — 비공개 기록은 `records` 안). 계정에는 비밀번호 · 해시가 없다(profiles에 원래 없다).
- 로컬 모드 내보내기(`exportAll`)의 동작 · 저장 키(`hils-hub-demo-v2`, `hils-hub-auth-v1`, IndexedDB `hils-hub-files`) · 저장된 데이터는 바꾸지 않는다.
- 운영 DB에 SQL을 실행하지 않는다. `supabase/schema.sql`은 파일만(types ↔ schema 1:1). 운영 DB를 덮어쓰는 가져오기를 만들지 않는다.
- 내보낸 파일 · 비밀 값 · 실명은 커밋하지 않는다. 디자인(토큰 · 부품 모양)은 바꾸지 않는다 — 창은 기존 `.modal` · `.btn` · `CountStrip`/`.summary-line`만.
- 결정 대기: Supabase 자체 백업 주기는 문서에 "확인 필요" 칸으로만. CLAUDE.md는 고치지 않는다 — 바꿀 문장(전 · 후)을 manager에 보낸다.

## 결정 (이 계획에서 정함, check와 맞출 것)

- **큰 파일 저장소 (C)**: 파일 합계가 `FILES_INLINE_MAX = 50 MB` 이하면 지금처럼 JSON `files[]`에 base64로 넣는다(v1 그대로). 넘으면 JSON `files: []` + `fileIndex[]`(id · type · size · part)를 넣고, 파일은 ZIP 조각(`FILE_PART_MAX = 200 MB`, `hils-hub-파일-YYYY-MM-DD-N.zip`)으로 따로 받는다. 창에서 "파일 포함"을 끌 수 있다(끄면 `fileIndex`만). 파일은 하나씩 순서대로 받아 진행 막대(`n/전체`)를 보이고 "그만"으로 멈출 수 있다.
- **빠진 모음 (B)**: 기대 모음 = `HUB_KEYS`(HubState 키 목록, `lib/kv.ts`). 읽은 줄에 없는 키 + 비공개 기록은 `hub_private_index()`의 키 중 읽지 못한 것 → `missing: { key, reason: '권한' | '없음' }[]`. 처음부터 비어 있던 모음(줄 없음, 권한 문제 아님)은 `'없음'`으로 따로 표시해 경고하지 않는다: 재무 키(`feeItems … budgetLines`)와 `private:*`만 `'권한'`이 될 수 있다.
- **복원 (D)**: 운영 DB를 덮는 가져오기는 만들지 않는다. 문서 `docs/ops/backup-restore.md`: ① 새(빈) Supabase 프로젝트 + `hub_phase1*.sql` 실행 ② 내보낸 파일을 그 프로젝트로 올리는 절차(`scripts/ops/restore-export.mjs`, **대상 hub_kv가 비어 있지 않으면 멈춤**, 기본은 미리보기만, `--apply`일 때만 씀) ③ 확인. 스크립트를 만들지는 check · manager와 합의(아래 Task 4 Step 0).

## Review Focus

1. **관리자가 아닌 교사**: 메뉴가 없어야 하고, 주소로 기능을 불러도 `exportCloud`가 관리자 확인 후 멈춘다. → Task 2 테스트(`canExport`).
2. **회계 권한이 없는 관리자**는 없다(admin ⊃ accounting)지만, 권한이 바뀐 계정이 내보내면 재무 모음이 "빠진 모음(권한)"으로 떠야 하고 파일은 그래도 만들어진다. → Task 1 테스트.
3. **파일 수백 개 · 합계 수백 MB**: 브라우저가 멈추지 않고(한 번에 하나), 조각마다 200 MB를 넘지 않는다. 0바이트 파일 · 같은 id 두 번도 한 번만. → Task 1 `splitParts` 테스트.
4. **비공개 기록**: `hub.records` 안에 들어가고(내보내기는 관리자 백업이라 포함), 월간 일지 · 보고서 쪽 코드는 건드리지 않는다. 내보낸 파일 이름 · 화면 문구에 학생 이름이 나오지 않는다. → Task 1 테스트(비공개 줄 → records).
5. **로컬 모드**: 프로필 메뉴의 "데이터 내보내기 · 초기화"가 전과 같고 `exportAll` 결과 필드가 같다. → Task 2 테스트(로컬 `buildLocalExport` 모양 고정) + 브라우저 확인.

---

### Task 1: 내보내기 파일 만들기 (순수 함수)

**Files:**
- Create: `lib/opsExport.ts`, `lib/opsExport.test.ts`
- Modify: `lib/kv.ts` (`HUB_KEYS` 추가)

**Interfaces:**
- Produces:
  - `HUB_KEYS: readonly (keyof HubState)[]` (`lib/kv.ts`, `lib/types.ts` HubState 키 전부, `exportLog` 포함)
  - `FINANCE_KEYS = ['feeItems', 'discounts', 'invoices', 'bankTx', 'matchRules', 'budgetLines']` (`hub_phase1d.sql`과 같은 목록)
  - `type Missing = { key: string; reason: '권한' | '없음' }`
  - `missingKeys(readKeys: string[], privateIndexKeys: string[]): Missing[]`
  - `type FileMeta = { id: string; type: string; size: number }`
  - `splitParts(files: FileMeta[], max = FILE_PART_MAX): FileMeta[][]` (id 중복 제거, 순서 유지, 한 파일이 max보다 크면 혼자 한 조각)
  - `buildCloudExport(input: { rows: { key: string; value: unknown }[]; profiles: ProfileRow[]; files: (FileMeta & { base64?: string; part?: number })[]; privateIndexKeys: string[]; origin: string; now: string; inline: boolean }): ExportFile`
  - `ExportFile` = `{ format, version: 1, source: 'cloud', exportedAt, origin, hub, accounts, files, missing, fileIndex?, fileParts? }`
  - `FILES_INLINE_MAX = 50 * 1024 * 1024`, `FILE_PART_MAX = 200 * 1024 * 1024`

- [ ] **Step 1: 실패하는 테스트** (`lib/opsExport.test.ts`)

```ts
test('hub는 화면 모양: 비공개 줄은 records 안으로', () => {
  const f = buildCloudExport({ rows: [{ key: 'records', value: [{ id: 'r1' }] }, { key: 'private:r2', value: { id: 'r2', private: true } }, { key: 'students', value: [] }], profiles: [], files: [], privateIndexKeys: ['private:r2'], origin: 'x', now: '2027-01-08T00:00:00Z', inline: true });
  assert.equal(f.format, 'hils-hub-export'); assert.equal(f.version, 1); assert.equal(f.source, 'cloud');
  assert.deepEqual((f.hub as any).records.map((r: any) => r.id), ['r1', 'r2']);
});
test('빠진 모음: 재무 · 비공개는 권한, 다른 빈 모음은 없음', () => {
  const m = missingKeys(['students', 'records'], ['private:r9']);
  assert.ok(m.some(x => x.key === 'bankTx' && x.reason === '권한'));
  assert.ok(m.some(x => x.key === 'private:r9' && x.reason === '권한'));
  assert.ok(m.some(x => x.key === 'duties' && x.reason === '없음'));
  assert.ok(!m.some(x => x.key === 'students'));
});
test('계정: 비밀번호 · 해시 없이, 로그인 아이디 · 권한 · 연결', () => {
  const f = buildCloudExport({ rows: [], profiles: [{ id: 'u1', login_id: 'kim', name: '가상', role: 'staff', status: '승인', permissions: ['admin'], teacher_id: 't1', student_id: null, created_at: '2026-12-02' } as any], files: [], privateIndexKeys: [], origin: 'x', now: 'n', inline: true });
  assert.deepEqual(Object.keys(f.accounts[0]).sort(), ['createdAt', 'id', 'loginId', 'name', 'permissions', 'role', 'status', 'studentId', 'teacherId']);
});
test('splitParts: 200MB 넘지 않게, 큰 파일은 혼자, 같은 id는 한 번', () => {
  const MB = 1024 * 1024;
  const p = splitParts([{ id: 'a', type: '', size: 150 * MB }, { id: 'b', type: '', size: 60 * MB }, { id: 'b', type: '', size: 60 * MB }, { id: 'c', type: '', size: 300 * MB }, { id: 'd', type: '', size: 0 }]);
  // 규칙: 순서대로 지금 조각에 넣고, 넣으면 200MB를 넘을 때 새 조각. 200MB보다 큰 파일은 혼자 한 조각.
  assert.deepEqual(p.map(x => x.map(f => f.id)), [['a'], ['b'], ['c'], ['d']]);
  assert.deepEqual(splitParts([{ id: 'x', type: '', size: 90 * MB }, { id: 'y', type: '', size: 90 * MB }]).map(x => x.length), [2]);
});
test('inline=false면 files는 비고 fileIndex에 조각 번호', () => {
  const f = buildCloudExport({ rows: [], profiles: [], files: [{ id: 'a', type: 'application/pdf', size: 10, part: 1 }], privateIndexKeys: [], origin: 'x', now: 'n', inline: false });
  assert.deepEqual(f.files, []); assert.deepEqual(f.fileIndex, [{ id: 'a', type: 'application/pdf', size: 10, part: 1 }]);
});
```

- [ ] **Step 2:** `node --test lib/opsExport.test.ts` → 모듈 없음으로 실패
- [ ] **Step 3:** 구현. `hub = fromStored(rows)`, 계정은 profiles 칸 이름을 camelCase로. `missing = missingKeys(rows의 키, privateIndexKeys)`.
- [ ] **Step 4:** `npm test` 통과
- [ ] **Step 5:** 커밋 `묶음 B: 운영 내보내기 파일 만들기 (빠진 모음 · 파일 조각, 순수 함수)` (README 구조 줄)

### Task 2: 관리자 "데이터 내보내기" (운영 모드) + 마지막 내보내기

**Files:**
- Modify: `lib/exportData.ts` (`exportCloud`, 로컬 `exportAll`은 그대로 — 모양을 `buildLocalExport`로 빼서 테스트만 추가)
- Create: `components/CloudExport.tsx` (창)
- Modify: `components/Shell.tsx` (프로필 메뉴: `CLOUD && isAdmin`이면 "데이터 내보내기" → 창)
- Modify: `lib/types.ts` (`ExportLogEntry`, `HubState.exportLog?: ExportLogEntry[]`) ↔ `supabase/schema.sql` (`export_log` 표, 파일만), `lib/store.tsx` (`addExportLog`, 최근 20개)
- Test: `lib/opsExport.test.ts` (`canExport`, `buildLocalExport` 모양)

**Interfaces:**
- Consumes: Task 1 전부.
- Produces:
  - `canExport(me: { role?: string; status?: string; permissions?: string[] } | null): boolean` (`lib/opsExport.ts`)
  - `exportCloud(opts: { includeFiles: boolean; onStep: (msg: string, done: number, total: number) => void; signal: AbortSignal }): Promise<{ name: string; parts: number; files: number; bytes: number; missing: Missing[] }>`
  - `ExportLogEntry = { at: string; by: string; keys: number; files: number; parts: number; missing: string[] }`

- [ ] **Step 1: 실패하는 테스트**: `canExport`(관리자 승인 → true, 교사 · 학생 · 대기 · null → false), `buildLocalExport(hub, accounts, files, origin, now)`의 키 목록이 `['accounts', 'exportedAt', 'files', 'format', 'hub', 'origin', 'version']`이고 계정에 `salt` · `hash`가 없다.
- [ ] **Step 2:** 실패 확인
- [ ] **Step 3:** 구현. `exportCloud`: `canExport(auth.me)` 아니면 throw → `hub_kv` select(key, value) → `rpc('hub_private_index')` 키 → `profiles` select → Storage `list('', { limit: 1000, offset })`로 파일 목록 · 합계 → 합계 ≤ `FILES_INLINE_MAX`면 base64 넣기, 아니면 `splitParts`로 ZIP 조각을 하나씩 만들어 내려받기 → JSON 내려받기(`hils-hub-운영데이터-YYYY-MM-DD.json`, 날짜는 `today()`) → `addExportLog`. 파일은 한 번에 하나씩 받고 `signal`로 멈춘다.
  - 창(`CloudExport`): 마지막 내보내기(날짜 · 누가 · 모음 수 · 파일 수, 없으면 "아직 없음") · 파일 수와 합계 · "파일 포함" 체크 · 시작(deep 버튼 하나) · 진행 `n/전체` · 그만 · 끝나면 결과 한 줄과 빠진 모음 목록(권한만 경고 톤, 없음은 회색 한 줄). 문구 한국어.
- [ ] **Step 4:** `npm test && npm run typecheck`
- [ ] **Step 5:** 브라우저: 로컬 모드(3100)에서 프로필 메뉴가 전과 같고 "데이터 내보내기"(로컬)가 파일을 만든다. 운영 모드 화면은 운영 DB를 쓰지 않기 위해 **실행하지 않는다** — 창은 `CloudExport`에 가짜 결과를 넣은 개발용 미리보기(`?preview=export`, 개발 서버에서만)로 폭 1440 · 1024 · 768 · 390 확인. 실제 운영 내보내기는 manager가 하윤에게 요청해 한 번 실행(읽기 + `exportLog` 한 줄 쓰기)하고 결과(모음 수 · 빠진 모음 · 파일 수 · 걸린 시간)를 받는다.
- [ ] **Step 6:** README(운영 모드 · 내보내기) 갱신 후 커밋 `묶음 B: 관리자 데이터 내보내기 (운영 모드) · 마지막 내보내기 기록`

### Task 3: 정기 업무 예시 "운영 데이터 내보내기"

**Files:** Modify `app/admin/routine/page.tsx` (`SAMPLES`)

- [ ] **Step 1:** `SAMPLES`에 `{ title: '운영 데이터 내보내기 (매주 또는 매월)', cadence: '매주', dueDay: 5, note: '프로필 메뉴 → 데이터 내보내기. 받은 파일은 학교 드라이브 보관 폴더에' }` 추가(주기는 학교가 넣은 뒤 바꾼다).
- [ ] **Step 2:** 브라우저(3100): 예시를 눌러 넣으면 다음 기한이 금요일, 확인 뒤 지움.
- [ ] **Step 3:** README(정기 업무) 갱신 후 커밋 `묶음 B: 정기 업무 예시에 운영 데이터 내보내기`

### Task 4: 복원 절차 문서 (+ 빈 프로젝트 전용 복원 스크립트, 합의 시)

**Files:**
- Create: `docs/ops/backup-restore.md`
- Create(합의 시): `scripts/ops/restore-export.mjs`

- [ ] **Step 0:** check · manager에 스크립트 여부 확인(이 계획 검수 때). 합의가 없으면 문서만.
- [ ] **Step 1:** 문서: 무엇이 백업되나(모음 · 계정 · 파일, 빠진 모음 뜻) / 언제(정기 업무, Supabase 자체 백업 주기 = **확인 필요** 칸) / 어디에 두나(학교 드라이브, 저장소 금지) / 복원: 빈 프로젝트 → `hub_phase1.sql`→`1b`→`1c`→`1d` → 스크립트 미리보기 → `--apply` → 계정은 Supabase Auth로 다시 만들고 profiles 권한을 내보낸 `accounts`대로(관리자 화면) → 확인 목록(학생 수 · 모음 수 · 파일 수). 운영 DB 덮어쓰기는 하지 않는다.
- [ ] **Step 2(합의 시):** 스크립트 — 인자 `<export.json> <대상 .env 경로> [--apply]`, 대상 `hub_kv`에 줄이 있으면 멈춤, 미리보기는 모음별 건수 · 파일 수만 출력(값 · 이름 없음). 가짜 서버로 동작 확인(묶음 A Task 0과 같은 방식).
- [ ] **Step 3:** 커밋 `묶음 B: 백업 · 복원 절차 문서`

### Task 5: README 운영 모드 기준 · CLAUDE.md 바꿀 문장

**Files:** Modify `README.md` (소개 · 현재 상태 · 실행), Create `docs/ops/claude-md-change.md`(manager 반영용 전 · 후, 반영 후 지움)

- [ ] **Step 1:** README 소개 · 상태를 운영 모드(Supabase hub_kv, 2026-12-02~) 기준으로. localStorage 설명은 "로컬 모드" 절로 남긴다.
- [ ] **Step 2:** CLAUDE.md "현재 상태 (2차 시안)" 절의 낡은 문장(제목, "저장소는 localStorage", 목업 로그인 · 관리자 자동 진입, `DEMO_TODAY` 설명 → `today()` · `NEXT_PUBLIC_DEMO_TODAY`)의 전 · 후 문장 + `docs/sessions.md`를 가리키는 한 줄. "꼭 지킬 것" · SOT · 고정 서식 · 사용자 결정 문장은 뜻을 바꾸지 않는다. manager에 SendMessage로 보낸다(파일을 레포에 남기지 않아도 되면 Step 생략).
- [ ] **Step 3:** 커밋 `묶음 B: README를 운영 모드 기준으로 (로컬 모드는 따로)`

### Task 6: 확인과 검수 요청

- [ ] `npm test && npm run typecheck`
- [ ] 로컬 모드 확인: 저장 키 · `exportAll` · 프로필 메뉴 그대로, `git diff main`에 `.env*` · 내보낸 파일 없음
- [ ] 바뀐 화면 폭 4가지(1440 · 1024 · 768 · 390): 창 열고 닫기 · 긴 값(모음 40개 · 빠진 모음 여러 줄) · 키보드(Esc · Tab)
- [ ] 로그 + check 검수 요청(한 것 / 커밋 / 테스트 / 스스로 확인한 것 / 결정 대기 / 볼 곳), 운영 실행 결과는 manager 경유로 받은 뒤 덧붙인다
