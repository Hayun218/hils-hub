-- B-64 되돌리기 (2026-12-10-tuition-certs.sql 되돌리는 SQL): 재무 키 목록을 hub_phase1d.sql 때로 되돌린다.
-- 실행 뒤에는 hub_kv 'tuitionCerts' 줄이 다시 일반 교직원 모음이 된다(금액 포함) — 코드도 함께 되돌린 뒤에만 실행.

create or replace function public.is_finance_key(k text) returns boolean
language sql immutable as $$
  select k in ('feeItems', 'discounts', 'invoices', 'bankTx', 'matchRules', 'budgetLines')
$$;
