-- 확인 SQL: 물그릇 미리보기 값 표 farm_bowl_lookup (데이터 계약 v2.7, 이슈 #234, 결정 0082)
--
-- 언제: 마이그레이션 20261130000000_data_contract_v2_7_bowl_lookup.sql 을 Run 한 뒤.
-- 방법: SQL Editor 에 이 파일 내용을 모두 붙여 넣고 Run. 읽기만 한다 (아무것도 바꾸지 않는다).
-- 결과: 한 줄. all_ok = true 면 통과. false 이면 false 인 칸 이름을 알려 주세요.
-- 값(줄 수)은 보지 않는다. 값은 croplib-dp 가 나중에 쓴다.

with c as (
  select
    (select count(*) = 6 from information_schema.columns
      where table_schema = 'public' and table_name = 'farm_bowl_lookup'
        and column_name in ('crop_id', 'soil_code', 'zr_m', 'taw_mm', 'raw_mm', 'updated_at')) as columns_ok,
    (select array_agg(a.attname::text order by a.attname) = array['crop_id', 'soil_code', 'zr_m']
       from pg_catalog.pg_constraint k
       join pg_catalog.pg_attribute a on a.attrelid = k.conrelid and a.attnum = any (k.conkey)
      where k.conrelid = to_regclass('public.farm_bowl_lookup') and k.contype = 'p') as primary_key_ok,
    (select count(*) = 2 from pg_catalog.pg_constraint
      where conrelid = to_regclass('public.farm_bowl_lookup') and contype = 'f') as foreign_keys_ok,
    (select count(*) = 4 from pg_catalog.pg_constraint
      where conrelid = to_regclass('public.farm_bowl_lookup') and contype = 'c') as checks_ok,
    (select relrowsecurity from pg_catalog.pg_class where oid = to_regclass('public.farm_bowl_lookup'))
      and exists (select 1 from pg_catalog.pg_policies
                   where schemaname = 'public' and tablename = 'farm_bowl_lookup' and cmd = 'SELECT')
      and not exists (select 1 from pg_catalog.pg_policies
                   where schemaname = 'public' and tablename = 'farm_bowl_lookup' and cmd <> 'SELECT') as rls_ok,
    has_table_privilege('anon', 'public.farm_bowl_lookup', 'select')
      and has_table_privilege('authenticated', 'public.farm_bowl_lookup', 'select')
      and not has_table_privilege('anon', 'public.farm_bowl_lookup', 'insert, update, delete, truncate')
      and not has_table_privilege('authenticated', 'public.farm_bowl_lookup', 'insert, update, delete, truncate') as read_only_ok,
    exists (select 1 from pg_catalog.pg_trigger
             where tgrelid = to_regclass('public.farm_bowl_lookup')
               and tgname = 'farm_bowl_lookup_set_updated_at' and not tgisinternal) as trigger_ok
)
select
  columns_ok, primary_key_ok, foreign_keys_ok, checks_ok, rls_ok, read_only_ok, trigger_ok,
  coalesce(columns_ok and primary_key_ok and foreign_keys_ok and checks_ok and rls_ok and read_only_ok and trigger_ok, false) as all_ok
from c;
