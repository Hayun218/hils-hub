# 재무 1단계 + 로그인 정리 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 등록금 · 입학금 등 비용표를 정하면 학생별 청구가 자동으로 생기고, 매달 은행 거래내역 파일을 올리면 입금이 청구에 자동 매칭되어 미납이 보인다.

**Architecture:** 계산은 전부 `lib/finance.ts`(순수 함수, React · Supabase 없음, `node --test`로 검사). 파일 읽기는 `lib/bankFile.ts`(CSV · XLSX → 행 → 거래). 저장은 기존 hub_kv 모음 방식(`lib/store.tsx`의 `updateFinance`). 화면은 `/admin/finance` 한 화면에 밑줄 탭 4개. 재무 모음은 RLS로 회계 권한자만(`supabase/hub_phase1c.sql`).

**Tech Stack:** Next.js 15 · React 19 · TypeScript, jszip(XLSX 읽기), Node 24 `node --test`(타입 제거 실행).

**Spec:** `docs/plan/system-spec.md` 4장 · 7장 1–2

## Global Constraints

- 화면 문구 한국어, 토큰만(`DESIGN.md`), 새 화면 `className="page flat"`, 고르기 규칙(기간 = Select, 상태 = ListTabs).
- `lib/types.ts` ↔ `supabase/schema.sql` 1:1 (새 표 같이 추가).
- 통장 원본 파일을 저장소에 커밋하지 않는다. 시연 데이터는 가상 이름만.
- 재무 모음(feeItems · discounts · invoices · bankTx · matchRules)은 `accounting` 또는 `admin` 권한만 읽고 쓴다.
- 금액은 원 단위 정수.

## Review Focus

1. 같은 파일을 두 번 올림 → 거래가 두 번 생기면 안 된다 (txId로 중복 제거). — Task 2 테스트
2. 은행 파일이 EUC-KR CSV · 머리 줄 위에 안내 줄이 있음 · 금액에 쉼표 → 읽혀야 한다. — Task 2 테스트
3. 부모 이름으로 입금(학생 이름 없음) → 자동 매칭하지 않고 "확인할 거래"로, 한 번 고르면 규칙이 생겨 다음 달 자동. — Task 3 테스트
4. 동명이인 · 이름이 다른 이름에 포함(예: "김하" ⊂ "김하윤") → 자동 매칭하지 않는다. — Task 3 테스트
5. 청구 생성을 두 번 눌러도 같은 달 청구가 겹치지 않는다, 휴학 · 퇴교 학생은 청구하지 않는다. — Task 1 테스트

---

### Task 1: 재무 타입 · 청구 생성

**Files:** Modify `lib/types.ts`, `supabase/schema.sql`, `package.json`(test 스크립트) · Create `lib/finance.ts`, `lib/finance.test.ts`

**Interfaces — Produces:**
- types: `FeeCycle = '한 번' | '매월' | '쿼터' | '학기'`, `FeeItem {id,name,amount,cycle,dueDay,classAmounts?,active}`, `Discount {id,studentId,feeId?,percent?,amount?,from,to?,reason}`, `InvoiceStatus = '청구'|'일부'|'납부'|'면제'|'취소'`, `Invoice {id,studentId,feeId,feeName,period,amount,paid,due,status,txIds,note?}`, `BankTx {id,account,date,inAmount,outAmount,memo,balance?,category?,link?:{kind:'invoice'|'purchase'|'other';ids:string[]},confirmedBy?,uploadedAt}`, `MatchRule {id,pattern,studentId?,category?}`; HubState에 모두 optional 배열.
- `chargesInMonth(fee: FeeItem, ym: string): boolean` — 매월 = 매달, 쿼터 = 3 · 6 · 9 · 12월, 학기 = 3 · 9월, 한 번 = false.
- `generateInvoices(s: {students; feeItems; discounts; invoices}, ym: string): Invoice[]` — 새로 만들 청구만. id `inv-${studentId}-${feeId}-${ym}`, 재학 학생만, 금액 = classAmounts[classGroup] ?? amount − 감면, 기한 = ym-dueDay.
- `unpaidInvoices(invoices, today): Invoice[]`

- [ ] 테스트: `generateInvoices` — 재학 2명 · 휴학 1명 × 매월 300000 → 2건; 다시 부르면(기존 포함) 0건; 형제 감면 50% → 150000; 학기 비용은 4월에 0건.
- [ ] `npm test` 실패 확인 → 구현 → 통과 → typecheck.

### Task 2: 은행 파일 읽기

**Files:** Create `lib/bankFile.ts`, `lib/bankFile.test.ts`

**Interfaces — Produces:**
- `parseCsv(text: string): string[][]` (따옴표 · 쉼표 · 줄바꿈)
- `decodeBankBytes(buf: ArrayBuffer): string` — UTF-8, 깨지면(�) EUC-KR
- `readXlsxRows(buf: ArrayBuffer): Promise<string[][]>` — jszip, 첫 시트, sharedStrings
- `rowsToTx(rows: string[][], account: string, uploadedAt: string): BankTx[]` — 머리 줄 찾기(날짜: 거래일시 · 거래일자 · 일자 · 날짜, 입금: 입금 · 맡기신 · 입금액, 출금: 출금 · 찾으신 · 출금액, 적요: 적요 · 내용 · 입금자 · 보낸분 · 받는분 · 기재내용 · 메모 — 여러 열은 이어 붙임, 잔액: 잔액). 날짜는 `YYYY-MM-DD`. 금액 쉼표 제거. 둘 다 0인 줄은 버림.
- `txId(t): string` — `account|date|in|out|memo|balance`의 간단 해시(같은 줄 = 같은 id)
- `mergeTx(existing: BankTx[], incoming: BankTx[]): { all: BankTx[]; added: number }`

- [ ] 테스트: 안내 줄 2줄 + 머리 줄 + "1,200,000" → inAmount 1200000; "2027.03.05 10:21:33" → "2027-03-05"; 같은 파일 두 번 mergeTx → added 0.

### Task 3: 매칭

**Files:** Modify `lib/finance.ts`, `lib/finance.test.ts`

**Interfaces — Produces:**
- `suggestMatch(tx: BankTx, ctx: {students; invoices; rules}): { studentId?: string; invoiceIds: string[]; auto: boolean; reason: string }`
  - 입금만. ① 규칙(pattern ⊂ memo) ② 재학 학생 이름이 memo에 정확히 한 명만 들어 있음(긴 이름 우선, 다른 학생 이름의 일부면 제외) → 그 학생의 미납 청구에서 기한 오래된 것부터 합이 금액과 같으면 auto. 금액이 안 맞으면 auto false(학생만 제안).
- `applyPayment(invoices: Invoice[], tx: BankTx, invoiceIds: string[]): Invoice[]` — 오래된 것부터 배분, paid ≥ amount면 납부 else 일부, txIds에 추가.
- `autoMatch(state, txs): { invoices; bankTx }` — 아직 link 없는 입금 중 auto만 적용, tx.link 기록.
- `learnRule(rules, memo, target): MatchRule[]` — memo(공백 제거)로 규칙 추가(이미 있으면 그대로).

- [ ] 테스트: "김하윤3월" 300000 → 김하윤 3월 청구 납부; "박영희"(부모) → auto false; 규칙 학습 뒤 같은 memo → auto; "김하" 학생 + "김하윤" 학생, memo "김하윤" → 김하윤; 동명 2명 → auto false.

### Task 4: 저장 · 권한

**Files:** Modify `lib/store.tsx`(withDefaults에 빈 배열, `updateFinance(fn)`), `lib/seed.ts`(시연 비용표 1개 · 가상 청구 없음) · Create `supabase/hub_phase1c.sql` · Run it on Supabase

- `updateFinance(fn: (f: FinanceState) => Partial<FinanceState>): void`, `FinanceState = Pick<HubState, 'feeItems'|'discounts'|'invoices'|'bankTx'|'matchRules'>`
- SQL: `can_accounting()`; hub_kv 정책 read · insert · update · delete에 `(key not in (재무 모음) or can_accounting())` 추가.
- [ ] `supabase db query --linked -f supabase/hub_phase1c.sql` → 정책 4개 확인.

### Task 5: 화면 `/admin/finance`

**Files:** Create `app/admin/finance/page.tsx`, `components/finance/*.tsx` · Modify `components/Shell.tsx`(회계 → 재무 묶음, 맨 위 "재무 · 이번 달"), `app/page.tsx`(할 일에 "미납 N명" · "확인할 거래 N건", 회계 권한자만)

탭(ListTabs): **이번 달**(월 Select · "청구 만들기 N건" · 미납 목록 · 확인할 거래 → 학생/청구 고르기 → 규칙 학습) · **거래 내역**(파일 올리기 · 계좌 이름 · 올린 결과 "새 거래 N · 겹침 M · 자동 매칭 K" · 표) · **청구**(학생별 · 상태 칩) · **설정**(비용표 · 감면 · 규칙 목록).
- [ ] 375 · 1280 스크린샷, typecheck.

### Task 6: 로그인 정리

**Files:** Modify `components/AuthScreen.tsx`

- 운영 모드가 아니면(시안) 학생 탭에 "학생 로그인은 운영 서버에서만 됩니다" 안내 (자동 관리자 진입 때문에 test_1234가 관리자로 보이는 혼동 방지).
- [ ] 시안 · 운영 둘 다 화면 확인.

### Task 7: 문서 · 커밋

- CLAUDE.md 현재 상태에 재무 한 줄, system-spec 백로그 갱신. 커밋은 사용자 확인 뒤.
