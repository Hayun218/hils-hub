-- B-05 범위 추가 (2026-12-09 하윤): 교직원 계정 역할 칸 profiles.staff_role
-- 실행함: 2026-12-09 매니저(개발자 확인 "커밋 sql 하고 합치자", 앞서 백업 ~/hils-hub-backups/2026-12-09-b05-before-sql)
--
-- 1) 적용 (SQL Editor, 하윤 확인 뒤 manager가 실행):
--    alter table public.profiles add column if not exists staff_role text
--      check (staff_role in ('관리자', '학교장', '교사', '파트 교사', '보조 직원'));
--    - 값은 lib/types.ts STAFF_ROLES와 같다('관리자' = 관리자 표시 admin, 관리자만 줄 수 있음). null = 역할 미정(학생 계정 · 예전 계정).
--    - RLS는 바꾸지 않는다: 관리자만 profiles를 고치는 기존 정책(profiles_admin)이 이 칸에도 그대로 적용된다.
--
-- 2) 되돌리기:
--    (먼저 아래 2-1의 가입 정책 되돌리기를 실행한다: 그 정책이 staff_role 칸을 쓴다)
--    alter table public.profiles drop column if exists staff_role;
--    - 코드는 칸이 없어도 읽기는 "역할 미정", 역할 저장만 실패 알림으로 돈다(권한 저장은 따로).
--
-- 2-1) 가입 신청(profiles_signup)에서 스스로 역할을 넣지 못하게 다시 만든다 (reviewer P2: 스스로 넣은 '관리자' 역할이 승인 때 권한이 되지 않게).
--    되돌리기 = 예전 정의로 다시 만들기:
--    drop policy if exists profiles_signup on public.profiles;
--    create policy profiles_signup on public.profiles for insert
--      with check (id = auth.uid() and role = 'staff' and status = '대기' and permissions = '{}');
--
-- 3) 기존 계정 값은 채우지 않는다. 관리자가 계정 · 권한 화면에서 사람마다 고른다. 기존 권한도 자동으로 바꾸지 않는다.

alter table public.profiles add column if not exists staff_role text
  check (staff_role in ('관리자', '학교장', '교사', '파트 교사', '보조 직원'));

-- 가입 신청: 본인 줄만, 대기 · 권한 없음 · 역할 없음으로만 만들 수 있다 (supabase/hub_phase1.sql 정의 + staff_role is null)
drop policy if exists profiles_signup on public.profiles;
create policy profiles_signup on public.profiles for insert
  with check (id = auth.uid() and role = 'staff' and status = '대기' and permissions = '{}' and staff_role is null);
