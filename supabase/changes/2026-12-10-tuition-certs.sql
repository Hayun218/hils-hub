-- B-64 (2026-12-10): 교육비 납입 증명서 발급 기록(hub_kv 키 'tuitionCerts')도 재무 모음으로 묶어 회계 권한자만 읽고 쓴다.
--
-- 0) 실행 순서: hub_phase1d.sql 다음. 운영 반영(main push) 전에 하윤 확인 뒤 매니저가 SQL Editor에서 Run.
--    여러 번 실행해도 안전(create or replace). 정책은 그대로, 재무 키 목록만 늘린다. hub_phase1*.sql은 고치지 않는다.
--    먼저 실행하지 않으면 발급 기록이 승인된 교직원 누구에게나 읽힌다(금액 포함) — 반드시 push 전에.
--
-- 1) 적용: 아래 SQL.
--
-- 2) 되돌리기: supabase/changes/2026-12-10-tuition-certs-revert.sql (예전 목록으로 되돌림).

create or replace function public.is_finance_key(k text) returns boolean
language sql immutable as $$
  select k in ('feeItems', 'discounts', 'invoices', 'bankTx', 'matchRules', 'budgetLines', 'tuitionCerts')
$$;
