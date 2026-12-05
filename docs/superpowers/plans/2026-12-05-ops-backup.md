> **보류: 하윤 결정 2026-12-05, 백업 화면 불필요.** 운영 모드 내보내기 화면 · exportLog · 복원 스크립트 · 복원 리허설은 만들지 않는다. 묶음 B는 문서만(README 운영 모드 기준, CLAUDE.md 현재 상태 문장은 manager 반영). 이 계획은 나중에 다시 필요할 때를 위해 그대로 남긴다.

# 묶음 B: 운영 백업 · 문서 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 운영 모드(Supabase)에서 관리자가 hub_kv 전체 · 계정 · 파일을 `hils-hub-export` v1 호환 파일로 받고(빠진 모음 · 받지 못한 파일이 보임), 그 파일로 빈 프로젝트에 되살릴 수 있으며, README가 운영 모드 기준이 된다.

**Architecture:** 순수 함수 `lib/opsExport.ts`(줄 → 내보내기 파일 · 빠진 모음 · 파일 조각, 왕복 보증 테스트)와 브라우저 실행 `lib/exportData.ts` `exportCloud()`(관리자 로그인 세션으로 RLS 그대로 — service role 안 씀). 복원은 빈 프로젝트에만 쓰는 스크립트 `scripts/ops/restore-export.mjs`(`lib/kv.ts` `toStored` 그대로). 마지막 내보내기는 `HubState.exportLog`.

**Tech Stack:** Next.js 15 · React 19 · @supabase/supabase-js · jszip(있음) · node --test

**Spec:** manager 오더 "묶음 B (운영 백업 · 문서)" 2026-12-05 (A–F, 결정 대기, 하지 말 것) + check 계획 검수 R1(반드시 1–6, 권장 7–11). 근거 코드: `lib/exportData.ts`, `lib/cloudSync.ts`, `lib/kv.ts`, `lib/fileStore.ts`, `supabase/hub_phase1*.sql`.

## Global Constraints

- 내보내기는 **관리자(`admin`)만** 보인다(메뉴 숨김 `canExport`, 읽기 범위는 RLS가 정한다).
- 형식: `format: 'hils-hub-export'`, `version: 1`, `exportedAt · origin · hub · accounts · files`는 지금과 같은 이름 · 뜻. 새 필드는 더하기만: `source: 'cloud'`, `missing`, `unknownKeys`, `fileIndex`, `fileParts`.
- `hub`는 화면 상태 모양(`fromStored`). **`toStored(hub)`가 읽은 줄과 키 · 값 모두 같아야 한다**(복원 보증). 계정에 비밀번호 · 해시 없음.
- 로컬 모드 `exportAll` · 저장 키(`hils-hub-demo-v2`, `hils-hub-auth-v1`, IndexedDB `hils-hub-files`) · 저장 데이터 불변.
- 운영 DB에 SQL을 실행하지 않는다(`schema.sql`은 파일만). 운영 DB를 덮는 가져오기 없음. 복원 스크립트는 운영 `.env.local`을 인자로 주지 않고 가짜 서버로만 확인한다.
- 내보낸 파일 · 비밀 값 · 실명은 커밋 · 로그 · 메시지에 넣지 않는다. 디자인(토큰 · 부품 모양) 불변 — 기존 `.page.flat` · `.btn` · `.summary-line` · `Badge`만.
- manager 답(2026-12-05): 화면은 상단 "계정" 탭(관리자) 아래 "데이터 내보내기 · 백업" 한 화면(프로필 메뉴는 "내 계정만" 유지). `exportLog` 저장 허용(관리자만 읽고 씀 · 최근 20개 · 계정 id만 · 실패가 내보내기를 막지 않음 · types ↔ schema). 복원 스크립트는 만들고 가짜 서버 확인까지가 완료 기준, 실제 리허설은 하윤 결정 대기(B 승인은 기다리지 않음).
- 결정 대기: Supabase 자체 백업 주기("확인 필요" 칸), 복원 리허설(하윤). CLAUDE.md는 고치지 않는다 — 전 · 후 문장을 메시지로 manager에.

## 결정 (check R1 반영)

- **빠진 모음**: 내보내기 직전에 내 `profiles` 줄을 DB에서 다시 읽어 권한을 얻는다. `'권한'`은 ① 재무 키가 줄에 없고 **회계 권한(`accounting` 또는 `admin`)이 없을 때** ② `hub_private_index()`에 있는 `private:*` 키를 못 읽었을 때만. 그 밖에 줄이 없는 모음은 `'없음'`(경고 아님, 회색 한 줄). 줄에 있는데 `HUB_KEYS`에 없는 키는 버리지 않고 그대로 내보내고 `unknownKeys`로 보인다.
- **파일**: 합계 ≤ `FILES_INLINE_MAX = 50 MB`면 `files[]`에 base64(v1 그대로), 넘으면 `files: []` + `fileIndex[]` + ZIP 조각(`FILE_PART_MAX = 100 MB`, `compression: 'STORE'`). 받지 못한 파일은 `fileIndex`에 `failed: true`, 결과 · 로그에 수. "그만"이면 JSON을 만들지 않고 "완료되지 않음".
- **내려받기**: 자동으로 연달아 받지 않는다. 조각이 준비될 때마다 "조각 n 받기" 버튼, 모든 조각을 받은 뒤 "데이터 파일 받기" 버튼(사용자 동작마다 하나씩 — Chrome 여러 파일 허용 질문 · Safari 차단을 피함). 큰 문자열 하나 대신 Blob 조각 배열로 JSON을 만든다.
- **exportLog RLS**: 지금 정책(`hub_phase1d.sql`까지)으로는 `exportLog` 키를 승인된 교직원 누구나 읽고 쓴다. 관리자만으로 하려면 정책 변경이 필요하다 → `supabase/changes/2026-12-05-export-log-admin.sql`(무엇 · 왜 · 묶음 B, 적용 SQL: `is_admin_key(k) = k in ('exportLog')`를 만들고 hub_kv 네 정책에 `and (not public.is_admin_key(key) or public.is_admin())`를 더함, **되돌리는 SQL**: 1d 정책 그대로 다시 만듦 + 함수 삭제). 실행은 check 검수 후 manager(하윤 승인)가 한다(dev는 실행하지 않음). 적용 전에도 앱은 동작하고 그 사이 노출은 계정 id · 건수뿐이다.
- **exportLog**: `ExportLogEntry = { at, by: 계정 id(표시 이름은 화면에서 profiles로 찾음), keys, files, failedFiles, parts, missing: string[] }`, 최근 20개. 끝까지 성공한 내보내기만, 기록 쓰기가 실패해도 내보내기는 성공으로 끝난다(토스트로 "기록은 남기지 못함").

## Review Focus

1. **정상 관리자에게 거짓 "권한" 경고**: 재무 줄이 아직 없는 관리자 → `'없음'`. → Task 1 테스트.
2. **왕복**: `rows → fromStored → toStored`가 같다(비공개 줄 · 모르는 키 포함). → Task 1 테스트.
3. **파일 일부 실패 · 중간에 그만**: 실패는 표시되고, 그만이면 JSON 없음. → Task 2 테스트(`runExport` 상태 기계).
4. **복원 대상이 비어 있지 않음 · 다른 프로젝트**: 스크립트가 멈춘다. → Task 4 가짜 서버 확인.
5. **로컬 모드 불변**: 프로필 메뉴 "데이터 내보내기 · 초기화"와 `exportAll` 결과 키가 같다. → Task 2 테스트 + 브라우저.

---

### Task 1: 내보내기 파일 만들기 (순수 함수)

**Files:** Create `lib/opsExport.ts`, `lib/opsExport.test.ts`; Modify `lib/kv.ts` (`HUB_KEYS`)

**Interfaces (Produces):**
- `HUB_KEYS` (`lib/kv.ts`): `HubState` 키 전부. 타입 수준 검사로 어긋나면 typecheck가 깨진다: `const HUB_KEYS = [...] as const satisfies readonly (keyof HubState)[]` + `type _Missing = Exclude<keyof HubState, (typeof HUB_KEYS)[number]>; const _check: [_Missing] extends [never] ? true : never = true;`
- `FINANCE_KEYS = ['feeItems', 'discounts', 'invoices', 'bankTx', 'matchRules', 'budgetLines'] as const` (`hub_phase1d.sql`과 같은 목록)
- `type Missing = { key: string; reason: '권한' | '없음' }`
- `missingKeys(readKeys: string[], privateIndexKeys: string[], perms: string[]): Missing[]`
- `unknownKeys(readKeys: string[]): string[]`
- `type FileMeta = { id: string; type: string; size: number }`
- `splitParts(files: FileMeta[], max = FILE_PART_MAX): FileMeta[][]` — 순서대로 지금 조각에 넣고 넘치면 새 조각, max보다 큰 파일은 혼자 한 조각(다음 파일은 새 조각), 같은 id는 한 번
- `buildCloudExport(input: { rows: { key: string; value: unknown }[]; profiles: ProfileRow[]; files: (FileMeta & { base64?: string; part?: number; failed?: boolean })[]; privateIndexKeys: string[]; perms: string[]; origin: string; now: string; inline: boolean }): ExportFile`
- `canExport(me: { role?: string; status?: string; permissions?: string[] } | null): boolean`

- [ ] **Step 1: 실패하는 테스트** (`lib/opsExport.test.ts`)

```ts
const ROWS = [{ key: 'records', value: [{ id: 'r1' }] }, { key: 'private:r2', value: { id: 'r2', private: true } }, { key: 'students', value: [{ id: 's1' }] }, { key: 'futureThing', value: { a: 1 } }];
const base = { profiles: [], files: [], privateIndexKeys: ['private:r2'], perms: ['admin'], origin: 'x', now: '2027-01-08T00:00:00Z', inline: true };

test('왕복: toStored(내보낸 hub)가 읽은 줄과 같다 (비공개 · 모르는 키 포함)', () => {
  const f = buildCloudExport({ ...base, rows: ROWS });
  assert.deepEqual(toStored(f.hub as any), Object.fromEntries(ROWS.map(r => [r.key, r.value])));
  assert.deepEqual(f.unknownKeys, ['futureThing']);
});
test('빠진 모음: 관리자는 재무 줄이 없어도 없음, 회계 권한이 없으면 권한', () => {
  assert.ok(missingKeys(['students'], [], ['admin']).some(m => m.key === 'bankTx' && m.reason === '없음'));
  assert.ok(missingKeys(['students'], [], ['students']).some(m => m.key === 'bankTx' && m.reason === '권한'));
  assert.deepEqual(missingKeys(['private:r1'], ['private:r1', 'private:r9'], ['admin']).filter(m => m.key.startsWith('private:')), [{ key: 'private:r9', reason: '권한' }]);
});
test('계정: 비밀번호 · 해시 없이', () => {
  const f = buildCloudExport({ ...base, rows: [], profiles: [{ id: 'u1', login_id: 'kim', name: '가상', role: 'staff', status: '승인', permissions: ['admin'], teacher_id: 't1', student_id: null, created_at: '2026-12-02' } as any] });
  assert.deepEqual(Object.keys(f.accounts[0]).sort(), ['createdAt', 'id', 'loginId', 'name', 'permissions', 'role', 'status', 'studentId', 'teacherId']);
});
test('splitParts', () => {
  const MB = 1024 * 1024, F = (id: string, mb: number) => ({ id, type: '', size: mb * MB });
  assert.deepEqual(splitParts([F('a', 70), F('b', 20), F('b', 20), F('c', 150), F('d', 0)]).map(p => p.map(f => f.id)), [['a', 'b'], ['c'], ['d']]);
});
test('inline=false: files 비고 fileIndex에 조각 · 실패 표시', () => {
  const f = buildCloudExport({ ...base, rows: [], inline: false, files: [{ id: 'a', type: 'application/pdf', size: 10, part: 1 }, { id: 'b', type: '', size: 5, failed: true }] });
  assert.deepEqual(f.files, []);
  assert.deepEqual(f.fileIndex, [{ id: 'a', type: 'application/pdf', size: 10, part: 1 }, { id: 'b', type: '', size: 5, failed: true }]);
});
test('canExport: 승인된 관리자만', () => {
  assert.equal(canExport({ role: 'staff', status: '승인', permissions: ['admin'] }), true);
  for (const me of [null, { role: 'staff', status: '승인', permissions: ['accounting'] }, { role: 'student', status: '승인', permissions: ['admin'] }, { role: 'staff', status: '대기', permissions: ['admin'] }]) assert.equal(canExport(me), false);
});
```

- [ ] **Step 2:** `node --test lib/opsExport.test.ts` → 모듈 없음으로 실패
- [ ] **Step 3:** 구현. `hub = fromStored(rows)`(모르는 키도 그대로 실림), 계정은 profiles 칸을 camelCase로.
- [ ] **Step 4:** `npm test && npm run typecheck` 통과
- [ ] **Step 5:** README 구조 줄 갱신 후 커밋 `묶음 B: 운영 내보내기 파일 만들기 (빠진 모음 · 왕복 · 파일 조각)`

### Task 2: 관리자 "데이터 내보내기" 화면 + 마지막 내보내기

**Files:**
- Modify `lib/exportData.ts` (`exportCloud` 실행부 = `runExport` 상태 기계 + Supabase 호출, 로컬 `exportAll`은 모양을 `buildLocalExport`로 빼기만)
- Create `app/admin/backup/page.tsx` ("데이터 내보내기 · 백업", 계정 탭 아래, `page flat`). 운영 모드 = `exportCloud`, 로컬 모드 = 같은 화면에서 기존 `exportAll`(한 벌). 로컬 모드 프로필 메뉴의 "데이터 내보내기 · 초기화"는 자리 · 동작 그대로(같은 `exportAll`을 부른다).
- Create `supabase/changes/2026-12-05-export-log-admin.sql` (위 "exportLog RLS", 실행하지 않음)
- Modify `components/Shell.tsx`(계정 묶음에 메뉴 한 줄, 관리자만 — `admin` 권한 메뉴와 같은 방식), `lib/types.ts` (`ExportLogEntry`, `HubState.exportLog?`) ↔ `supabase/schema.sql` (`export_log` 표, 파일만), `lib/store.tsx` (`addExportLog`), `lib/kv.ts` `HUB_KEYS`에 `exportLog`
- Test: `lib/opsExport.test.ts` (`runExport`, `buildLocalExport`)

**Interfaces:**
- Consumes: Task 1 전부
- Produces:
  - `runExport(deps: { listRows(): Promise<Row[]>; privateIndex(): Promise<string[]>; myPerms(): Promise<string[]>; profiles(): Promise<ProfileRow[]>; listFiles(): Promise<FileMeta[]>; download(id: string): Promise<Blob | null> }, opts: { includeFiles: boolean; signal: AbortSignal; onStep(done: number, total: number): void }): Promise<{ status: '완료'; file: ExportFile; parts: { n: number; files: FileMeta[]; blob: Blob }[]; failed: number } | { status: '완료되지 않음' }>` — 파일은 하나씩 받는다(`download`가 null · throw면 `failed`). `signal`이 멈추면 즉시 `'완료되지 않음'`.
  - `buildLocalExport(hub, accounts, files, origin, now)` — 지금 `exportAll` 페이로드와 같은 키

- [ ] **Step 1: 실패하는 테스트**: `runExport` — 가짜 deps로 ① 파일 3개 중 1개 `download` null → `status '완료'`, `failed 1`, `fileIndex`의 그 파일 `failed: true` ② 두 번째 파일에서 abort → `'완료되지 않음'`(file 없음) ③ 합계 60MB(가짜 크기) → `inline false`, 조각 1개 이상. `buildLocalExport` 키 = `['accounts', 'exportedAt', 'files', 'format', 'hub', 'origin', 'version']`, 계정에 `salt` · `hash` 없음.
- [ ] **Step 2:** 실패 확인
- [ ] **Step 3:** 구현. 화면: 위에 마지막 내보내기(날짜 · 누가 · 모음 수 · 파일 수 · 받지 못한 파일, 없으면 "아직 없음") → 안내 한 줄 **"학생 개인정보 · 비공개 기록 · 통장 내역이 들어 있습니다. 학교 드라이브 보관 폴더에만 두고 메신저 · 메일로 보내지 마세요."** → 파일 수와 합계 · "파일 포함" 체크 → 시작(deep 버튼 하나) → 진행 `n/전체` · 그만 → 조각마다 "조각 n 받기" → "데이터 파일 받기" → 결과 한 줄 + 빠진 모음(권한은 경고 톤, 없음 · 알 수 없는 모음은 회색) + "받지 못한 파일 n개"(경고 톤). 파일 이름 `hils-hub-운영데이터-YYYY-MM-DD.json` · `hils-hub-파일-YYYY-MM-DD-n.zip`(날짜는 `today()`, 학생 이름 없음). 성공하면 `addExportLog`(실패해도 결과는 성공).
- [ ] **Step 4:** `npm test && npm run typecheck`
- [ ] **Step 5:** 브라우저(3100 로컬 모드): 프로필 메뉴 · 로컬 내보내기가 전과 같다. 운영 화면은 `NODE_ENV !== 'production'`일 때만 열리는 가짜 결과 미리보기(`?preview=export`: 결과 · 빠진 모음 여러 줄 · 실패 파일 · 조각 3개)로 폭 1440 · 1024 · 768 · 390, Esc · Tab · 긴 값. Chrome에서 "조각 받기" 연속 누르기가 막히지 않는지. Safari는 manager 경유로 하윤 확인 요청. 실제 운영 내보내기 한 번은 manager가 하윤에게 요청(결과: 모음 수 · 빠진 모음 · 파일 수 · 걸린 시간).
- [ ] **Step 6:** README 갱신 후 커밋 `묶음 B: 관리자 데이터 내보내기 (운영 모드) · 마지막 내보내기 기록`

### Task 3: 정기 업무 예시

**Files:** Modify `app/admin/routine/page.tsx` (`SAMPLES`)

- [ ] **Step 1:** `{ title: '운영 데이터 내보내기', cadence: '매주', dueDay: 5, note: '매주 또는 매월. 계정 → 데이터 내보내기 · 백업, 받은 파일은 학교 드라이브 보관 폴더에만', href: '/admin/backup' }`
- [ ] **Step 2:** 브라우저: 예시를 넣으면 다음 기한 금요일, 확인 뒤 지움
- [ ] **Step 3:** README(정기 업무) 갱신 후 커밋 `묶음 B: 정기 업무 예시에 운영 데이터 내보내기`

### Task 4: 복원 스크립트 · 절차 문서

**Files:** Create `scripts/ops/restore-export.mjs`, `docs/ops/backup-restore.md`

**Interfaces:** 스크립트는 `lib/kv.ts` `toStored`를 import해 쓴다(`node --experimental-strip-types` 또는 lib을 .ts로 import — 묶음 A 테스트와 같은 방식). 다시 구현하지 않는다.

- [ ] **Step 1: 스크립트** `node scripts/ops/restore-export.mjs <export.json> <대상 .env 경로> [--files <조각 폴더> | --no-files] [--apply --project <ref>]`
  - 대상 호스트(프로젝트 ref)만 출력. 대상 `hub_kv` · `profiles` · `hub-files` 버킷 중 하나라도 비어 있지 않으면 멈춤.
  - `fileIndex`가 있으면 `--files` 또는 `--no-files`가 있어야 진행(조각 ZIP을 풀어 id로 올림, `failed: true`는 건너뛰고 수를 보임).
  - 기본은 미리보기: 모음별 줄 수 · 파일 수 · 계정 수만(값 · 이름 · 키 없음). `--apply`이고 `--project`가 대상 ref와 같을 때만 씀.
  - 계정은 만들지 않는다(Auth는 관리자가 다시 만들고, 권한은 `accounts`를 보고 관리자 화면에서) — 미리보기에 "계정 n개는 손으로 다시 만들기" 출력.
- [ ] **Step 2:** 가짜 서버(묶음 A Task 0과 같은 방식)로 ① 빈 대상 미리보기 ② 비어 있지 않은 대상 → 멈춤 ③ `--project` 불일치 → 멈춤 ④ 조각 없이 `fileIndex` → 멈춤 ⑤ 빈 대상 `--apply` → 가짜 서버가 받은 줄이 `toStored(hub)`와 같음. 운영 `.env.local`은 쓰지 않는다.
- [ ] **Step 3: 문서** 첫머리에 민감 파일 안내(Task 2 문구와 같게) / 무엇이 백업되나(모음 · 계정 · 파일, 빠진 모음 · 알 수 없는 모음 · 받지 못한 파일 뜻) / 언제(정기 업무, Supabase 자체 백업 주기 = **확인 필요**) / 어디에(학교 드라이브, 저장소 · 메신저 금지) / 복원(빈 프로젝트 → `hub_phase1.sql`→`1b`→`1c`→`1d` → 미리보기 → `--apply --project` → 계정 다시 만들기 → 확인: 학생 수 · 모음 수 · 파일 수) / 리허설(하윤 결정 대기).
- [ ] **Step 4:** 커밋 `묶음 B: 복원 스크립트(빈 프로젝트 전용) · 백업 · 복원 절차`

### Task 5: README 운영 모드 기준 · CLAUDE.md 바꿀 문장

**Files:** Modify `README.md`

- [ ] **Step 1:** README 소개 · 현재 상태를 운영 모드(Supabase hub_kv, 2026-12-02~) 기준으로, localStorage 설명은 "로컬 모드" 절로.
- [ ] **Step 2:** CLAUDE.md "현재 상태 (2차 시안)" 절의 낡은 문장(제목, "저장소는 localStorage", 목업 로그인 · 관리자 자동 진입, `DEMO_TODAY` → `today()` · `NEXT_PUBLIC_DEMO_TODAY`) 전 · 후 + `docs/sessions.md`를 가리키는 한 줄을 **메시지로** manager에(레포에 파일을 만들지 않는다). "꼭 지킬 것" · SOT · 고정 서식 · 사용자 결정 문장은 뜻을 바꾸지 않는다.
- [ ] **Step 3:** 커밋 `묶음 B: README를 운영 모드 기준으로 (로컬 모드는 따로)`

### Task 6: 확인과 검수 요청

- [ ] `npm test && npm run typecheck`
- [ ] 로컬 모드 불변(저장 키 · `exportAll` · 프로필 메뉴), `git diff main`에 `.env*` · 내보낸 파일 · 실명 없음
- [ ] 바뀐 화면 폭 4가지 · 창 · 키보드 · 긴 값
- [ ] 로그 + check 검수 요청(한 것 / 커밋 / 테스트 / 스스로 확인한 것 / 결정 대기 / 볼 곳). 운영 실행 결과는 manager 경유로 받아 덧붙인다
