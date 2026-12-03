-- HILS Hub 운영 1단계 보강 3 (2026-12-03): 예산(budgetLines)도 재무 모음으로 묶어 회계 권한자만 읽고 쓴다.
-- 실행: hub_phase1c.sql 다음에 SQL Editor에서 Run (여러 번 실행해도 안전). 정책은 그대로, 재무 키 목록만 늘린다.
create or replace function public.is_finance_key(k text) returns boolean
language sql immutable as $$
  select k in ('feeItems', 'discounts', 'invoices', 'bankTx', 'matchRules', 'budgetLines')
$$;
