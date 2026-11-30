-- 확인 SQL: 알림 센터 (데이터 계약 v2.8, 이슈 #240, 결정 0085)
--
-- 언제: 마이그레이션 20261201000000_data_contract_v2_8_notifications.sql 을 Run 한 뒤.
-- 방법: SQL Editor 에 이 파일 내용을 모두 붙여 넣고 Run.
-- 결과: 항목마다 true/false 한 줄, 맨 끝 줄 all_ok = true 면 통과. false 가 있으면 그 항목 이름을 알려 주세요.
--
-- 아무것도 남기지 않는다. 가짜 회원(@example.invalid, 번호는 gen_random_uuid())과 농장을 만들어 시험하고,
-- 끝에서 일부러 오류를 내 그 안의 변경을 모두 되돌린다 (결과는 되돌려지지 않는 변수로 꺼내 보여 준다).
-- 30일 정리 시험에서 부르는 ops.cleanup_notifications() 의 삭제도 같이 되돌려진다.
--
-- ⚠ 진짜 계산 작업을 깨우지 않는다: 맨 앞에서 cropmon.skip_wake 를 이 트랜잭션에서만 켠다
--   (net.http_request_queue 의 요청도 일부러 낸 오류로 같이 취소된다).
--
-- "croplib-dp 모양의 upsert" = 서버 키가 farm_id · done_at · result · error · calc_version 다섯 열로 INSERT … ON CONFLICT 하는 것.
-- 대기 농장을 끝낼 때 done_at 은 croplib-dp 처럼 읽어 둔 requested_at 값 그대로 쓴다.

drop table if exists pg_temp.v2_8_results;
create temp table v2_8_results (seq int, item text, ok boolean);

create or replace function pg_temp.item(p_res jsonb, p_name text, p_ok boolean)
returns jsonb language sql as $f$
  select p_res || jsonb_build_array(jsonb_build_object(
    'seq', jsonb_array_length(p_res) + 1, 'item', p_name, 'ok', coalesce(p_ok, false)));
$f$;

-- 회원(authenticated)으로 실행해 영향받은 줄 수를 돌려준다. RLS · 열 권한이 실제로 걸린다. 오류면 -1.
create or replace function pg_temp.member_rows(p_uid uuid, p_sql text)
returns int language plpgsql as $f$
declare n int;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  begin
    execute p_sql;
    get diagnostics n = row_count;
  exception when others then
    n := -1;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return n;
end;
$f$;

-- 회원으로 실행해 'ok' 또는 오류 코드
create or replace function pg_temp.as_member(p_uid uuid, p_sql text)
returns text language plpgsql as $f$
declare v text;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  begin
    execute p_sql;
    v := 'ok';
  exception when others then
    v := sqlstate;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return v;
end;
$f$;

create or replace function pg_temp.as_anon(p_sql text)
returns text language plpgsql as $f$
declare v text;
begin
  perform set_config('request.jwt.claims', '', true);
  perform set_config('role', 'anon', true);
  begin
    execute p_sql;
    v := 'ok';
  exception when others then
    v := sqlstate;
  end;
  execute 'reset role';
  return v;
end;
$f$;

create or replace function pg_temp.member_count(p_uid uuid, p_sql text)
returns bigint language plpgsql as $f$
declare n bigint;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  execute 'select count(*) from (' || p_sql || ') q' into n;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return n;
end;
$f$;

-- 동의한 가짜 회원
create or replace function pg_temp.new_user()
returns uuid language plpgsql as $f$
declare u uuid := gen_random_uuid();
begin
  insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
  values (u, u::text || '@example.invalid', '{"provider":"kakao"}', '{"name":"가짜"}');
  insert into public.members (user_id, terms_version, terms_agreed_at, privacy_version, privacy_confirmed_at, age14_confirmed_at)
  values (u, 'terms-test', now(), 'privacy-test', now(), now())
  on conflict (user_id) do update
    set terms_version = excluded.terms_version, terms_agreed_at = excluded.terms_agreed_at,
        privacy_version = excluded.privacy_version, privacy_confirmed_at = excluded.privacy_confirmed_at,
        age14_confirmed_at = excluded.age14_confirmed_at;
  return u;
end;
$f$;

-- 사과 농장 하나 (관리자 권한 = 회원이 아닌 요청)
create or replace function pg_temp.new_farm(p_uid uuid)
returns uuid language plpgsql as $f$
declare f uuid;
begin
  perform set_config('request.jwt.claims', '', true);
  insert into public.farms (user_id, name, address, stn_id, irrigated_area_m2, crop_id, season_type_id, kc_set_id,
                            season_start_mmdd, season_start_source)
  values (p_uid, '가짜농장', '가짜 주소', '101', 1000, 'apple', 'apple-main', 'apple-k3', '04-01', 'user')
  returning farm_id into f;
  return f;
end;
$f$;

-- 회원의 저장: 흙을 바꾼다 (DB 트리거가 다시 계산을 요청한다)
create or replace function pg_temp.member_saves(p_uid uuid, p_farm uuid)
returns int language plpgsql as $f$
declare n int;
begin
  perform pg_sleep(0.003);
  n := pg_temp.member_rows(p_uid, format(
    'update public.farms set soil_code = case when soil_code = ''loam'' then ''sandy_loam'' else ''loam'' end where farm_id = %L', p_farm));
  return n;
end;
$f$;

-- 지금 requested_at (croplib-dp 가 읽어 두는 값)
create or replace function pg_temp.requested(p_farm uuid)
returns timestamptz language sql as $f$
  select requested_at from public.farm_calc_status where farm_id = p_farm;
$f$;

-- croplib-dp 모양의 upsert (서버 키, 열 다섯 개, 충돌하면 그 열만 고침)
create or replace function pg_temp.croplib_done(p_farm uuid, p_done timestamptz, p_result text)
returns text language plpgsql as $f$
declare v text;
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  perform set_config('role', 'service_role', true);
  begin
    insert into public.farm_calc_status (farm_id, done_at, result, error, calc_version)
    values (p_farm, p_done, p_result, null, 'check')
    on conflict (farm_id) do update
      set done_at = excluded.done_at, result = excluded.result, error = excluded.error, calc_version = excluded.calc_version;
    v := 'ok';
  exception when others then
    v := sqlstate;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return v;
end;
$f$;

create or replace function pg_temp.notices(p_farm uuid)
returns bigint language sql as $f$
  select count(*) from public.notifications where farm_id = p_farm;
$f$;

do $check$
declare
  res jsonb := '[]'::jsonb;
  d date := public.kst_today();
  u_a uuid; u_b uuid; f_a uuid; f_b uuid;
  n int; n2 bigint; v text; v2 text;
  r1 timestamptz; r2 timestamptz;
  flag boolean; flag2 boolean;
begin
  begin
    perform set_config('cropmon.skip_wake', 'on', true);

    -- 1. 구조 · 권한
    res := pg_temp.item(res, '1a notifications 표는 RLS 가 켜져 있고 anon 은 아무 권한이 없다',
      (select relrowsecurity from pg_catalog.pg_class where oid = to_regclass('public.notifications'))
      and not has_table_privilege('anon', 'public.notifications', 'select, insert, update, delete'));
    res := pg_temp.item(res, '1b 회원: 읽기 · 지우기, 고치기는 read_at 열만, 넣기 없음',
      has_table_privilege('authenticated', 'public.notifications', 'select')
      and has_table_privilege('authenticated', 'public.notifications', 'delete')
      and not has_table_privilege('authenticated', 'public.notifications', 'insert')
      and has_column_privilege('authenticated', 'public.notifications', 'read_at', 'update')
      and not has_column_privilege('authenticated', 'public.notifications', 'kind', 'update')
      and not has_column_privilege('authenticated', 'public.notifications', 'user_id', 'update'));
    res := pg_temp.item(res, '1c 문구를 담는 칸이 없다 (열은 정해진 여덟 개)',
      (select count(*) = 8 and bool_and(column_name::text in
                ('notification_id', 'user_id', 'farm_id', 'kind', 'requested_at', 'event_at', 'read_at', 'created_at'))
         from information_schema.columns where table_schema = 'public' and table_name = 'notifications'));
    res := pg_temp.item(res, '1d 트리거 함수는 회원 · 서버 키가 직접 부를 수 없고 search_path 가 비어 있다',
      (select count(*) = 2 and bool_and('search_path=""' = any (proconfig)
                and not has_function_privilege('anon', oid, 'execute')
                and not has_function_privilege('authenticated', oid, 'execute')
                and not has_function_privilege('service_role', oid, 'execute'))
         from pg_catalog.pg_proc
        where oid in (to_regprocedure('public.farm_calc_notify()'), to_regprocedure('public.farm_calc_mark_requester()')))
      and (select prosecdef from pg_catalog.pg_proc where oid = to_regprocedure('public.farm_calc_notify()')));
    res := pg_temp.item(res, '1e 두 트리거가 켜져 있다',
      (select count(*) = 2 from pg_catalog.pg_trigger
        where tgrelid = to_regclass('public.farm_calc_status') and tgenabled <> 'D'
          and tgname in ('farm_calc_status_notify', 'farm_calc_status_mark_requester')));
    res := pg_temp.item(res, '1f 30일 정리 예약이 하루 한 번 돌고, 함수는 회원 · 서버 키가 못 부른다',
      exists (select 1 from cron.job where jobname = 'ops-cleanup-notifications' and schedule = '17 18 * * *'
                and command = 'select ops.cleanup_notifications()' and active)
      and not has_function_privilege('authenticated', 'ops.cleanup_notifications()', 'execute')
      and not has_function_privilege('service_role', 'ops.cleanup_notifications()', 'execute'));

    u_a := pg_temp.new_user();
    u_b := pg_temp.new_user();
    f_a := pg_temp.new_farm(u_a);
    f_b := pg_temp.new_farm(u_b);

    -- 2. 시스템 요청 · 정기 계산은 쌓이지 않는다
    r1 := pg_temp.requested(f_a);
    flag := (select not user_requested from public.farm_calc_status where farm_id = f_a);
    v := pg_temp.croplib_done(f_a, r1, 'ok');
    n2 := pg_temp.notices(f_a);
    res := pg_temp.item(res, '2a 시스템 요청(회원이 아닌 쪽이 만든 작기 줄)은 끝나도 0줄',
      r1 is not null and flag and v = 'ok' and n2 = 0);
    v := pg_temp.croplib_done(f_a, clock_timestamp(), 'ok');
    v2 := pg_temp.croplib_done(f_a, clock_timestamp(), 'failed');
    n2 := pg_temp.notices(f_a);
    res := pg_temp.item(res, '2b 정기 계산(이미 끝난 농장을 다시 계산)은 성공 · 실패 모두 0줄',
      v = 'ok' and v2 = 'ok' and n2 = 0);

    -- 3. 회원 요청 → 끝 · 실패
    n := pg_temp.member_saves(u_a, f_a);
    r1 := pg_temp.requested(f_a);
    flag := (select user_requested and requested_at > done_at from public.farm_calc_status where farm_id = f_a);
    res := pg_temp.item(res, '3a 회원의 저장은 user_requested 로 남고 대기가 된다', n = 1 and flag);
    v := pg_temp.croplib_done(f_a, r1, 'ok');
    flag := (select user_requested from public.farm_calc_status where farm_id = f_a);
    res := pg_temp.item(res, '3b croplib-dp 모양의 upsert 는 user_requested 를 덮지 않고, 회원 요청 → 끝 = 알림 1줄(calc_done)',
      v = 'ok' and flag and pg_temp.notices(f_a) = 1
      and exists (select 1 from public.notifications where farm_id = f_a and user_id = u_a and kind = 'calc_done'
                    and requested_at = r1 and event_at = r1 and read_at is null));
    v := pg_temp.croplib_done(f_a, clock_timestamp(), 'ok');
    n2 := pg_temp.notices(f_a);
    res := pg_temp.item(res, '3c 그 뒤 정기 계산은 줄을 늘리지 않는다', v = 'ok' and n2 = 1);

    n := pg_temp.member_saves(u_a, f_a);
    r1 := pg_temp.requested(f_a);
    v := pg_temp.croplib_done(f_a, r1, 'failed');
    n2 := pg_temp.notices(f_a);
    res := pg_temp.item(res, '3d 회원 요청 → 실패 = calc_failed 1줄',
      n = 1 and v = 'ok' and n2 = 2
      and exists (select 1 from public.notifications where farm_id = f_a and kind = 'calc_failed' and requested_at = r1));
    v := pg_temp.croplib_done(f_a, clock_timestamp(), 'ok');
    n2 := pg_temp.notices(f_a);
    res := pg_temp.item(res, '3e 실패 뒤 정기 계산이 성공해도 줄은 늘지 않는다', v = 'ok' and n2 = 2);

    -- 4. 회원 요청 → 끝 → 시스템 요청 → 끝 = 첫 번째만
    n := pg_temp.member_saves(u_a, f_a);
    v := pg_temp.croplib_done(f_a, pg_temp.requested(f_a), 'ok');
    perform pg_sleep(0.003);
    perform public.touch_farm_calc(f_a, d);
    flag := (select not user_requested and requested_at > done_at from public.farm_calc_status where farm_id = f_a);
    v2 := pg_temp.croplib_done(f_a, pg_temp.requested(f_a), 'ok');
    n2 := pg_temp.notices(f_a);
    res := pg_temp.item(res, '4a 회원 요청 → 끝 → 시스템 요청 → 끝 = 알림 1줄(첫 번째만)',
      n = 1 and v = 'ok' and flag and v2 = 'ok' and n2 = 3);

    -- 5. 계산 중 다시 요청 · 대기 중 시스템 요청
    n := pg_temp.member_saves(u_a, f_a);
    r1 := pg_temp.requested(f_a);
    n := n + pg_temp.member_saves(u_a, f_a);
    r2 := pg_temp.requested(f_a);
    v := pg_temp.croplib_done(f_a, r1, 'ok');
    n2 := pg_temp.notices(f_a);
    res := pg_temp.item(res, '5a 계산 중 다시 요청: 앞 요청의 결과만 오면 아직 대기라 0줄',
      n = 2 and r2 > r1 and v = 'ok' and n2 = 3);
    v := pg_temp.croplib_done(f_a, r2, 'ok');
    n2 := pg_temp.notices(f_a);
    res := pg_temp.item(res, '5b 마지막 요청까지 끝나면 1줄', v = 'ok' and n2 = 4);
    n := pg_temp.member_saves(u_a, f_a);
    perform pg_sleep(0.003);
    perform public.touch_farm_calc(f_a, d);
    flag := (select user_requested from public.farm_calc_status where farm_id = f_a);
    v := pg_temp.croplib_done(f_a, pg_temp.requested(f_a), 'ok');
    n2 := pg_temp.notices(f_a);
    res := pg_temp.item(res, '5c 대기 중인 회원 요청에 시스템 요청이 겹쳐도 끝나면 1줄',
      n = 1 and flag and v = 'ok' and n2 = 5);

    -- 6. 설정 끔 · 허용 키만
    n := pg_temp.member_rows(u_a, format(
      'update public.members set notify_settings = ''{"farmCalc":false,"todo":true,"tips":true}''::jsonb where user_id = %L', u_a));
    n := n + pg_temp.member_saves(u_a, f_a);
    v := pg_temp.croplib_done(f_a, pg_temp.requested(f_a), 'ok');
    n2 := pg_temp.notices(f_a);
    res := pg_temp.item(res, '6a 설정 끔(내 농장 계산 결과)이면 0줄 (계산 결과 저장은 그대로)', n = 2 and v = 'ok' and n2 = 5);
    n := pg_temp.member_rows(u_a, format(
      'update public.members set notify_settings = ''{"farmCalc":true}''::jsonb where user_id = %L', u_a));
    n := n + pg_temp.member_saves(u_a, f_a);
    v := pg_temp.croplib_done(f_a, pg_temp.requested(f_a), 'ok');
    n2 := pg_temp.notices(f_a);
    res := pg_temp.item(res, '6b 다시 켜면 1줄', n = 2 and v = 'ok' and n2 = 6);
    res := pg_temp.item(res, '6c 알림 설정은 허용한 이름 · 참거짓만',
      pg_temp.as_member(u_a, format('update public.members set notify_settings = ''{"push":true}''::jsonb where user_id = %L', u_a)) = '23514'
      and pg_temp.as_member(u_a, format('update public.members set notify_settings = ''{"farmCalc":"no"}''::jsonb where user_id = %L', u_a)) = '23514'
      and pg_temp.as_member(u_a, format('update public.members set notify_settings = ''[true]''::jsonb where user_id = %L', u_a)) = '23514');
    v := pg_temp.as_member(u_a, format(
      'update public.members set notice_state = ''{"v":1,"guides":{"fontSize":{"since":"2026-12-01T00:00:00Z","read":true}},"startRead":{"11111111-2222-3333-4444-555555555555":"2026-12-01T00:00:00Z"}}''::jsonb where user_id = %L', u_a));
    res := pg_temp.item(res, '6d 읽음 상태는 정해진 모양이면 저장된다', v = 'ok');
    res := pg_temp.item(res, '6e 읽음 상태의 다른 키 · 모양 · 너무 큰 값은 거절',
      pg_temp.as_member(u_a, format('update public.members set notice_state = ''{"v":1,"address":"x"}''::jsonb where user_id = %L', u_a)) = '23514'
      and pg_temp.as_member(u_a, format('update public.members set notice_state = ''{"v":2}''::jsonb where user_id = %L', u_a)) = '23514'
      and pg_temp.as_member(u_a, format('update public.members set notice_state = ''{"v":1,"guides":{"other":{"since":"x","read":true}}}''::jsonb where user_id = %L', u_a)) = '23514'
      and pg_temp.as_member(u_a, format('update public.members set notice_state = ''{"v":1,"guides":{"fontSize":{"since":"x","read":true,"memo":"x"}}}''::jsonb where user_id = %L', u_a)) = '23514'
      and pg_temp.as_member(u_a, format('update public.members set notice_state = jsonb_build_object(''v'', 1, ''guides'', jsonb_build_object(''fontSize'', jsonb_build_object(''since'', (select string_agg(md5(i::text), '''') from generate_series(1, 400) i), ''read'', true))) where user_id = %L', u_a)) = '23514');
    n := pg_temp.member_rows(u_b, format('update public.members set notice_state = ''{"v":1}''::jsonb where user_id = %L', u_a));
    res := pg_temp.item(res, '6f 남의 줄의 알림 설정 · 읽음 상태는 못 고친다', n = 0);

    -- 7. 남의 줄 · read_at · 지우기
    res := pg_temp.item(res, '7a 본인은 자기 알림을 읽고, 남의 줄은 안 보인다',
      pg_temp.member_count(u_a, format('select 1 from public.notifications where farm_id = %L', f_a)) = 6
      and pg_temp.member_count(u_b, format('select 1 from public.notifications where farm_id = %L', f_a)) = 0);
    n := pg_temp.member_rows(u_b, format('update public.notifications set read_at = now() where farm_id = %L', f_a));
    n2 := pg_temp.member_rows(u_b, format('delete from public.notifications where farm_id = %L', f_a));
    res := pg_temp.item(res, '7b 남의 줄은 읽음 표시도 지우기도 못 한다',
      n = 0 and n2 = 0 and pg_temp.notices(f_a) = 6
      and not exists (select 1 from public.notifications where farm_id = f_a and read_at is not null));
    res := pg_temp.item(res, '7c 비회원은 읽지도 못한다', pg_temp.as_anon('select * from public.notifications') = '42501');
    res := pg_temp.item(res, '7d 회원은 read_at 밖의 열을 못 고치고, 넣지도 못한다',
      pg_temp.as_member(u_a, 'update public.notifications set kind = ''calc_failed''') = '42501'
      and pg_temp.as_member(u_a, 'update public.notifications set event_at = now()') = '42501'
      and pg_temp.as_member(u_a, format('insert into public.notifications (user_id, farm_id, kind, requested_at, event_at) values (%L, %L, ''calc_done'', now(), now())', u_a, f_a)) = '42501');
    n := pg_temp.member_rows(u_a, format('update public.notifications set read_at = now() where farm_id = %L', f_a));
    n2 := (select count(*) from public.notifications where farm_id = f_a and read_at is not null);
    res := pg_temp.item(res, '7e 본인은 read_at 으로 읽음 표시를 한다', n = 6 and n2 = 6);
    n := pg_temp.member_rows(u_a, format(
      'delete from public.notifications where notification_id = (select notification_id from public.notifications where farm_id = %L limit 1)', f_a));
    n2 := pg_temp.notices(f_a);
    res := pg_temp.item(res, '7f 본인은 자기 알림을 지울 수 있다', n = 1 and n2 = 5);

    -- 8. 30일 정리
    update public.notifications set event_at = now() - interval '31 days'
     where notification_id = (select notification_id from public.notifications where farm_id = f_a limit 1);
    update public.notifications set event_at = now() - interval '29 days'
     where notification_id = (select notification_id from public.notifications
                               where farm_id = f_a and event_at > now() - interval '1 day' limit 1);
    perform ops.cleanup_notifications();
    n2 := pg_temp.notices(f_a);
    flag := not exists (select 1 from public.notifications where farm_id = f_a and event_at < now() - interval '30 days');
    res := pg_temp.item(res, '8a 30일 정리는 30일 지난 줄만 지운다', n2 = 4 and flag);

    -- 9. 탈퇴 연쇄
    n := pg_temp.member_saves(u_b, f_b);
    v := pg_temp.croplib_done(f_b, pg_temp.requested(f_b), 'ok');
    flag := pg_temp.notices(f_b) = 1;
    v2 := pg_temp.as_member(u_a, 'select public.delete_my_account()');
    n2 := pg_temp.notices(f_a);
    flag2 := pg_temp.notices(f_b) = 1;
    res := pg_temp.item(res, '9a 탈퇴하면 그 사람의 알림이 함께 지워지고 남의 알림은 남는다',
      n = 1 and v = 'ok' and flag and v2 = 'ok' and n2 = 0 and flag2
      and not exists (select 1 from public.notifications where user_id = u_a));

    raise exception 'v2_8_check_rollback';
  exception
    when raise_exception then
      if sqlerrm <> 'v2_8_check_rollback' then
        raise;
      end if;
  end;

  insert into v2_8_results (seq, item, ok)
  select (r ->> 'seq')::int, r ->> 'item', (r ->> 'ok')::boolean
  from jsonb_array_elements(res) r;
end
$check$;

-- 마지막 줄 all_ok 가 true 면 통과. 위 DO 의 변경은 모두 되돌려졌다 (가짜 회원 · 농장 · 알림이 남지 않음).
select seq, item, ok from v2_8_results
union all
select 999, 'all_ok', coalesce(bool_and(coalesce(ok, false)), false) and count(*) = 31 from v2_8_results
order by seq;
