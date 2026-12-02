-- HILS Hub 운영 1단계 보강 2 (2026-12-02): 재무 모음은 회계 권한자만.
-- 비용표 · 감면 · 청구 · 은행 거래 · 매칭 규칙(feeItems · discounts · invoices · bankTx · matchRules)은
-- '회계 승인'(accounting) 또는 관리자(admin) 권한이 있어야 읽고 쓴다. 통장 내역이 담기므로 다른 교직원에게 열지 않는다.
-- 실행: hub_phase1b.sql 다음에 SQL Editor에서 이 파일 전체를 Run (여러 번 실행해도 안전).

create or replace function public.can_accounting() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'staff' and status = '승인'
    and ('accounting' = any (permissions) or 'admin' = any (permissions)))
$$;

create or replace function public.is_finance_key(k text) returns boolean
language sql immutable as $$
  select k in ('feeItems', 'discounts', 'invoices', 'bankTx', 'matchRules')
$$;

drop policy if exists hub_kv_read on public.hub_kv;
drop policy if exists hub_kv_insert on public.hub_kv;
drop policy if exists hub_kv_update on public.hub_kv;
drop policy if exists hub_kv_delete on public.hub_kv;
create policy hub_kv_read on public.hub_kv for select
  using (public.is_staff() and (key not like 'private:%' or public.can_private())
    and (not public.is_finance_key(key) or public.can_accounting()));
create policy hub_kv_insert on public.hub_kv for insert
  with check (public.is_staff() and (not public.is_finance_key(key) or public.can_accounting()));
create policy hub_kv_update on public.hub_kv for update
  using (public.is_staff() and (key not like 'private:%' or public.can_private())
    and (not public.is_finance_key(key) or public.can_accounting()))
  with check (public.is_staff() and (key not like 'private:%' or public.can_private())
    and (not public.is_finance_key(key) or public.can_accounting()));
create policy hub_kv_delete on public.hub_kv for delete
  using (public.is_staff() and (key not like 'private:%' or public.can_private())
    and (not public.is_finance_key(key) or public.can_accounting()));
