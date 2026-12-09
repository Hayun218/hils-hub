-- B-05 범위 추가 7 (2026-12-09 개발자 지시): 계정 관리 권한 'accounts' (학교장 기본) — 계정 만들기 · 승인 · 역할 · 권한
-- 실행함: 2026-12-09 매니저(개발자 확인 "커밋 sql 하고 합치자", 앞서 백업 ~/hils-hub-backups/2026-12-09-b05-before-sql)
--
-- 0) 적용 순서: 2026-12-09-staff-role.sql(profiles.staff_role 칸) 다음. 하윤 확인 뒤 manager가 SQL Editor에서 실행한다.
--
-- 1) 적용: 아래 SQL 전체.
--    - can_manage_accounts(): 승인된 교직원이고 permissions에 'accounts' 또는 'admin'.
--    - profiles_accounts_update: 계정 관리 권한자는 관리자 계정이 아닌 줄만 고친다(using),
--      고친 결과에 관리자 표시('admin')나 관리자 역할(staff_role = '관리자')을 붙이지 못한다(with check, 관리자는 예외).
--    - 읽기는 기존 profiles_read(승인된 교직원은 모두 읽음)로 충분해 새 select 정책은 두지 않는다.
--    - 기존 profiles_admin(관리자는 모두) · profiles_signup 정책은 그대로. 계정 지우기는 서버(app/api/accounts DELETE)에서 관리자만.
--    - 계정 만들기 · 비밀번호 초기화는 서버(service role)가 호출자 권한을 확인한다(app/api/accounts POST · PATCH).
--
-- 2) 되돌리기 (SQL Editor):
--    drop policy if exists profiles_accounts_update on public.profiles;
--    drop function if exists public.can_manage_accounts();
--
-- 3) 기존 계정 권한은 바꾸지 않는다. 학교장에게 계정 관리를 주려면 관리자가 계정 · 권한 화면에서 칸을 켠다.

create or replace function public.can_manage_accounts() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from profiles
     where id = auth.uid() and role = 'staff' and status = '승인'
       and ('accounts' = any (permissions) or 'admin' = any (permissions))
  )
$$;

drop policy if exists profiles_accounts_update on public.profiles;
create policy profiles_accounts_update on public.profiles for update
  using (
    public.can_manage_accounts()
    and not ('admin' = any (permissions))
    and coalesce(staff_role, '') <> '관리자'
  )
  with check (
    public.can_manage_accounts()
    and (public.is_admin() or (not ('admin' = any (permissions)) and coalesce(staff_role, '') <> '관리자'))
  );
