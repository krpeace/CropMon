-- 목적: 물그릇 미리보기 값 표 farm_bowl_lookup (데이터 계약 v2.7, 이슈 #234, 결정 0082).
--       「내 농장 설정」에서 흙의 종류 · 뿌리 깊이를 바꾸면 저장 전에 물그릇(최대 저장량 TAW · 관수 시작점 RAW)이
--       바로 움직이도록, croplib-dp 가 농장 계산과 같은 함수로 만든 값을 올리고 화면은 읽기만 한다.
--       이 저장소는 계산하지 않는다(CLAUDE.md 규칙 1). 값은 넣지 않는다. 화면 변경은 없다.
--
-- 만드는 것:
--   public.farm_bowl_lookup   작물 × 흙 × 뿌리 깊이 → TAW · RAW (누구나 읽기, 서버 키만 쓰기)
--
-- 실행 방법:
--   1. SQL Editor 에 이 파일 내용을 모두 붙여 넣고 Run. 여러 번 실행해도 오류가 나지 않는다.
--   2. supabase/checks/v2_7_bowl_lookup_check.sql 을 Run → all_ok = true (읽기만).
--   되돌리기: supabase/checks/v2_7_bowl_lookup_rollback.sql (표를 지운다).
--
-- 데이터 계약: docs/DATA_CONTRACT.md (v2.7)

create table if not exists public.farm_bowl_lookup (
  crop_id    text not null references public.crops (crop_id),
  soil_code  text not null references public.soil_types (soil_code),
  zr_m       numeric not null check (zr_m in (0.3, 0.5, 0.8, 1.0, 1.2, 1.5)),
  taw_mm     numeric not null check (taw_mm > 0),
  raw_mm     numeric not null check (raw_mm > 0 and raw_mm <= taw_mm),
  updated_at timestamptz not null default now(),
  -- 작물 공통 농장은 농장 계산을 하지 않고 공개 고정 조건(Zr 0.5 m, p 0.40)을 따른다
  check (crop_id <> 'common' or zr_m = 0.5),
  primary key (crop_id, soil_code, zr_m)
);

-- 줄을 고쳐 쓸 때(upsert 포함) updated_at 을 지금으로 (v1.8 의 set_updated_at)
drop trigger if exists farm_bowl_lookup_set_updated_at on public.farm_bowl_lookup;
create trigger farm_bowl_lookup_set_updated_at
  before update on public.farm_bowl_lookup
  for each row execute function public.set_updated_at();

alter table public.farm_bowl_lookup enable row level security;
revoke all on public.farm_bowl_lookup from anon, authenticated;
grant select on public.farm_bowl_lookup to anon, authenticated;
drop policy if exists "farm_bowl_lookup 누구나 읽기" on public.farm_bowl_lookup;
create policy "farm_bowl_lookup 누구나 읽기"
  on public.farm_bowl_lookup
  for select
  to anon, authenticated
  using (true);
