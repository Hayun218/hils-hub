-- HILS Hub 운영 1단계 보강 (2026-12-02): 비공개 기록(제38조 제2항)을 권한자만 열게 한다.
-- 지도 사유·지도 면담(records 중 private: true)은 records 줄에서 빼서 한 건마다 `private:<id>` 한 줄로 둔다 (lib/kv.ts).
-- '비공개 기록 열람'(private) 또는 관리자(admin) 권한이 있어야 그 줄을 읽고 고치고 지울 수 있다.
-- 다른 교직원은 새 지도 사유를 넣을 수만 있고(벌점 누적 자동 생성), 내용 없이 건수·단계만 hub_private_index()로 본다.
-- 실행: hub_phase1.sql 다음에 SQL Editor에서 이 파일 전체를 Run (여러 번 실행해도 안전).

create or replace function public.can_private() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'staff' and status = '승인'
    and ('private' = any (permissions) or 'admin' = any (permissions)))
$$;

-- ── hub_kv 정책: 비공개 줄은 권한자만 ──
drop policy if exists hub_kv_staff on public.hub_kv;
drop policy if exists hub_kv_read on public.hub_kv;
drop policy if exists hub_kv_insert on public.hub_kv;
drop policy if exists hub_kv_update on public.hub_kv;
drop policy if exists hub_kv_delete on public.hub_kv;
create policy hub_kv_read on public.hub_kv for select
  using (public.is_staff() and (key not like 'private:%' or public.can_private()));
create policy hub_kv_insert on public.hub_kv for insert
  with check (public.is_staff());
create policy hub_kv_update on public.hub_kv for update
  using (public.is_staff() and (key not like 'private:%' or public.can_private()))
  with check (public.is_staff() and (key not like 'private:%' or public.can_private()));
create policy hub_kv_delete on public.hub_kv for delete
  using (public.is_staff() and (key not like 'private:%' or public.can_private()));

-- ── 권한 없는 교직원용: 내용 없이 건수·단계만 (지도 단계 계산, 제33조) ──
create or replace function public.hub_private_index()
returns table (key text, student_id text, type text, date text, kind text, step int)
language sql stable security definer set search_path = public as $$
  select k.key, k.value->>'studentId', k.value->>'type', k.value->>'date', k.value->'data'->>'kind',
    case when (k.value->'data'->>'step') ~ '^\d+$' then (k.value->'data'->>'step')::int end
  from hub_kv k
  where k.key like 'private:%' and public.is_staff()
$$;

-- ── 이미 records에 섞여 있는 비공개 기록 옮기기 ──
insert into public.hub_kv (key, value, updated_at)
select 'private:' || (e->>'id'), e, now()
from public.hub_kv r, jsonb_array_elements(r.value) e
where r.key = 'records' and jsonb_typeof(r.value) = 'array' and coalesce((e->>'private')::boolean, false)
on conflict (key) do nothing;

update public.hub_kv
set value = (select coalesce(jsonb_agg(e), '[]'::jsonb) from jsonb_array_elements(value) e where not coalesce((e->>'private')::boolean, false)),
    updated_at = now()
where key = 'records' and jsonb_typeof(value) = 'array'
  and exists (select 1 from jsonb_array_elements(value) e where coalesce((e->>'private')::boolean, false));
