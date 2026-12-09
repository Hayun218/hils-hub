-- B-05 1차 (2026-12-09 개발자): 어니스트반은 기숙사에 살지 않는다(전원 통학) → 운영 학생 명단의 어니스트반 기숙 여부를 통학(false)으로.
-- 12/2 이관 때 roster.csv 「기숙」 열이 비어 전원 기숙(true)으로 들어갔다. 기숙사비(기숙만 항목)가 어니스트반에 청구되지 않게 한다.
--
-- 표 구조 변경 없음. hub_kv 'students' 줄(jsonb 배열)에서 classGroup = '어니스트반'인 학생의 boarding만 false로 바꾼다.
-- 실행함: 2026-12-09 매니저(개발자 확인 "커밋 sql 하고 합치자"), 바뀐 학생 5명 · 백업 표 RLS 잠금.
-- 이 파일에는 이름 · id가 없다. 실행은 개발자 확인 뒤 SQL Editor에서 1 → 2 → 3 순서.
--
-- 1) 미리 보기 (쓰지 않음): 바뀔 학생 수
--    select count(*) from public.hub_kv, jsonb_array_elements(value) s
--     where key = 'students' and s->>'classGroup' = '어니스트반' and (s->>'boarding')::boolean is distinct from false;
--
-- 2) 백업 (되돌리기용, 같은 날 두 번 실행하면 덮지 않고 실패한다)
create table public.hub_kv_backup_20261209_honest as
  select key, value, updated_at from public.hub_kv where key = 'students';
-- public 표는 API로 열리므로 바로 잠근다(RLS 켜고 정책 없음 = service role만)
alter table public.hub_kv_backup_20261209_honest enable row level security;
revoke all on public.hub_kv_backup_20261209_honest from anon, authenticated;

-- 3) 적용
update public.hub_kv
   set value = (
         select jsonb_agg(
                  case when s->>'classGroup' = '어니스트반' then jsonb_set(s, '{boarding}', 'false'::jsonb) else s end
                  order by ord)
           from jsonb_array_elements(value) with ordinality as t(s, ord)
       ),
       updated_at = now()
 where key = 'students';

-- 4) 확인: 0이면 끝
--    select count(*) from public.hub_kv, jsonb_array_elements(value) s
--     where key = 'students' and s->>'classGroup' = '어니스트반' and (s->>'boarding')::boolean;
--
-- 되돌리기:
--    update public.hub_kv h set value = b.value, updated_at = now()
--      from public.hub_kv_backup_20261209_honest b where h.key = b.key;
--    (확인이 끝나면 백업 표는 개발자가 정할 때 drop table public.hub_kv_backup_20261209_honest;)
--
-- 주의: 이미 기록된 청구(invoices)는 바꾸지 않는다. 운영에는 아직 자동 청구가 없어(B-05 배포 전) 기숙사비 청구가 없어야 한다 — 배포 전에 실행.
