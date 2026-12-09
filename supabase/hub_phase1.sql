-- HILS Hub 운영 1단계 (2026-12): 지금 화면이 쓰는 데이터(HubState)를 모음별 한 줄씩 jsonb로 Supabase에 둔다.
-- 학생 20명·교사 5명 규모라 모음 단위 저장으로 충분하다. 모음마다 따로 저장하므로 두 교사가 서로 다른 화면을 고쳐도 덮어쓰지 않는다.
-- 정규화한 표(supabase/schema.sql)는 2단계에서 이 데이터를 옮겨 채운다.
-- 실행: Supabase 대시보드 > SQL Editor에 이 파일 전체를 붙여 넣고 Run (여러 번 실행해도 안전).

-- ── 계정 (Supabase Auth 사용자 1명 = 프로필 1줄) ──
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  login_id text not null unique,                 -- 로그인 아이디 (예: hils1103) 또는 이메일
  name text not null,
  role text not null default 'staff' check (role in ('staff', 'student')),
  status text not null default '대기' check (status in ('대기', '승인', '거절')),
  permissions text[] not null default '{}',      -- lib/permissions.ts (admin, hakchik, students, private, accounting, schedule)
  teacher_id text,                               -- HubState.teachers[].id
  -- staff_role text (교직원 역할, 2026-12-09): supabase/changes/2026-12-09-staff-role.sql로 따로 더한다
  student_id text,                               -- HubState.students[].id (학생 계정)
  must_change_password boolean not null default false,
  approved_by uuid references auth.users (id),
  created_at timestamptz not null default now()
);

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'staff' and status = '승인')
$$;
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'staff' and status = '승인' and 'admin' = any (permissions))
$$;

alter table public.profiles enable row level security;
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select using (id = auth.uid() or public.is_staff());
drop policy if exists profiles_admin on public.profiles;
create policy profiles_admin on public.profiles for all using (public.is_admin()) with check (public.is_admin());
-- 교직원 가입 신청: 본인 줄만, 대기·권한 없음으로만 만들 수 있다
drop policy if exists profiles_signup on public.profiles;
create policy profiles_signup on public.profiles for insert
  with check (id = auth.uid() and role = 'staff' and status = '대기' and permissions = '{}');
-- 본인 비밀번호를 바꾼 뒤 must_change_password만 끌 수 있게 (다른 칸은 관리자만)
create or replace function public.password_changed() returns void
language sql security definer set search_path = public as $$
  update profiles set must_change_password = false where id = auth.uid()
$$;

-- ── 학교 데이터: 모음(key)마다 한 줄 ──
create table if not exists public.hub_kv (
  key text primary key,                          -- HubState 키 (students, records, attendance, …)
  value jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id)
);
alter table public.hub_kv enable row level security;
drop policy if exists hub_kv_staff on public.hub_kv;
create policy hub_kv_staff on public.hub_kv for all using (public.is_staff()) with check (public.is_staff());
-- 학생 계정은 hub_kv를 직접 읽지 못한다. 학생 화면은 서버(/api/me)가 본인 것만 골라 준다.

-- 다른 교사가 고친 내용이 바로 보이도록 (Realtime)
do $$ begin
  alter publication supabase_realtime add table public.hub_kv;
exception when duplicate_object then null; end $$;

-- ── 파일 (독서록·포트폴리오·성적표 등): 비공개 버킷 ──
insert into storage.buckets (id, name, public) values ('hub-files', 'hub-files', false) on conflict (id) do nothing;
drop policy if exists hub_files_staff on storage.objects;
create policy hub_files_staff on storage.objects for all
  using (bucket_id = 'hub-files' and public.is_staff())
  with check (bucket_id = 'hub-files' and public.is_staff());
