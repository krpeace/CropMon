-- 목적: 알림 센터 — 계산 끝 · 실패 알림 표, 알림 설정 · 읽음 상태, 30일 정리 (데이터 계약 v2.8, 이슈 #240, 결정 0085).
--
-- 만드는 것:
--   public.notifications                 계산 끝 · 실패 알림. 회원 본인만 읽기 · 읽음 표시 · 지우기. 넣기는 아래 트리거만.
--                                        **문구는 저장하지 않는다**(종류만 저장, 말은 화면이 만든다).
--   public.farm_calc_status.user_requested   지금 요청이 회원의 저장에서 온 것인가 (시스템이 만든 요청은 알림을 쌓지 않는다)
--   public.farm_calc_mark_requester()    requested_at 이 바뀔 때 위 칸을 정한다. touch_farm_calc 는 고치지 않는다.
--   public.farm_calc_notify()            "회원 요청이 대기 → 끝(ok · failed)" 순간에 알림 한 줄.
--   public.members.notify_settings · notice_state   알림 스위치 · 안내와 시작일 확인의 읽음 상태 (본인 줄만, 허용 키만)
--   ops.cleanup_notifications() + 예약 ops-cleanup-notifications   30일 지난 알림 지우기 (매일 한국 03:17)
--
-- croplib-dp 가 할 일: 없다. farm_calc_status 에 쓰는 열(done_at · result · error · calc_version · 곡선 칸)은 그대로다.
--
-- 실행 방법 (순서):
--   1. SQL Editor 에 이 파일 내용을 모두 붙여 넣고 Run. 여러 번 실행해도 오류가 나지 않는다.
--   2. supabase/checks/v2_8_notifications_check.sql 을 Run → 맨 끝 줄 all_ok = true (아무것도 남기지 않는다).
--   되돌리기(필요할 때만): supabase/checks/v2_8_notifications_rollback.sql
--
-- 데이터 계약: docs/DATA_CONTRACT.md (v2.8)

create extension if not exists pg_cron;
create schema if not exists ops;
revoke all on schema ops from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 1. public.notifications — 같은 사건(농장 + 요청 시각)은 한 줄
-- ---------------------------------------------------------------------------
create table if not exists public.notifications (
  notification_id uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.members (user_id) on delete cascade,
  farm_id         uuid not null references public.farms (farm_id) on delete cascade,
  kind            text not null check (kind in ('calc_done', 'calc_failed')),
  requested_at    timestamptz not null,
  event_at        timestamptz not null,
  read_at         timestamptz,
  created_at      timestamptz not null default now(),
  unique (farm_id, requested_at)
);

create index if not exists notifications_user_event_idx on public.notifications (user_id, event_at desc);
create index if not exists notifications_event_idx on public.notifications (event_at);

alter table public.notifications enable row level security;
revoke all on public.notifications from anon, authenticated;

drop policy if exists "회원은 자기 알림을 읽는다" on public.notifications;
create policy "회원은 자기 알림을 읽는다"
  on public.notifications for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "회원은 자기 알림의 읽음을 고친다" on public.notifications;
create policy "회원은 자기 알림의 읽음을 고친다"
  on public.notifications for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "회원은 자기 알림을 지운다" on public.notifications;
create policy "회원은 자기 알림을 지운다"
  on public.notifications for delete to authenticated
  using (auth.uid() = user_id);

-- 넣기는 아래 트리거만 한다 (회원에게 insert 권한 · 정책 없음). 고칠 수 있는 열은 read_at 하나.
grant select, delete on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

-- ---------------------------------------------------------------------------
-- 2. members 두 열 — 알림 스위치 · 읽음 상태. 허용한 키와 모양만 받는다.
--    check 가 부르는 함수라 회원도 실행할 수 있어야 한다(아무것도 읽지 않는 순수 함수라 권한을 거두지 않는다).
-- ---------------------------------------------------------------------------
create or replace function public.is_valid_notify_settings(p jsonb)
returns boolean
language sql
immutable
strict
set search_path = ''
as $$
  select case
    when jsonb_typeof(p) <> 'object' then false
    else (p - array['farmCalc', 'todo', 'service', 'tips']) = '{}'::jsonb
      and not exists (select 1 from jsonb_each(p) e where jsonb_typeof(e.value) <> 'boolean')
  end;
$$;

-- {"v":1, "guides":{"fontSize"|"farmRegister":{"since":글, "read":참거짓}}, "startRead":{작기 줄 번호: 글}}
create or replace function public.is_valid_notice_state(p jsonb)
returns boolean
language sql
immutable
strict
set search_path = ''
as $$
  select case
    when jsonb_typeof(p) <> 'object' then false
    when (p - array['v', 'guides', 'startRead']) <> '{}'::jsonb then false
    when (p -> 'v') is distinct from '1'::jsonb then false
    when jsonb_typeof(coalesce(p -> 'guides', '{}'::jsonb)) <> 'object' then false
    when jsonb_typeof(coalesce(p -> 'startRead', '{}'::jsonb)) <> 'object' then false
    else
      (coalesce(p -> 'guides', '{}'::jsonb) - array['fontSize', 'farmRegister']) = '{}'::jsonb
      and not exists (
        select 1 from jsonb_each(coalesce(p -> 'guides', '{}'::jsonb)) g
        where case
          when jsonb_typeof(g.value) <> 'object' then true
          else (g.value - array['since', 'read']) <> '{}'::jsonb
            or jsonb_typeof(g.value -> 'since') is distinct from 'string'
            or jsonb_typeof(g.value -> 'read') is distinct from 'boolean'
        end
      )
      and not exists (
        select 1 from jsonb_each(coalesce(p -> 'startRead', '{}'::jsonb)) s
        where jsonb_typeof(s.value) <> 'string' or s.key !~ '^[0-9a-f-]{36}$'
      )
  end;
$$;

alter table public.members add column if not exists notify_settings jsonb;
alter table public.members add column if not exists notice_state jsonb;

alter table public.members drop constraint if exists members_notify_settings_shape;
alter table public.members
  add constraint members_notify_settings_shape
  check (public.is_valid_notify_settings(notify_settings));

alter table public.members drop constraint if exists members_notice_state_shape;
alter table public.members
  add constraint members_notice_state_shape
  check (public.is_valid_notice_state(notice_state) and pg_column_size(notice_state) <= 4096);

grant update (notify_settings, notice_state) on public.members to authenticated;

-- ---------------------------------------------------------------------------
-- 3. farm_calc_status.user_requested — 지금 요청이 회원의 저장에서 온 것인가
--    규칙: requested_at 이 바뀔 때 = (회원의 요청) 또는 (아직 대기 중인 회원 요청 위에 겹친 요청).
--    끝난 회원 요청 뒤에 온 시스템 요청(작기 줄 새로 만들기 등)은 false 로 돌아간다.
--    ⚠ touch_farm_calc 는 오류를 삼키므로 이 함수는 오류를 낼 곳이 없게 쓴다.
--    croplib-dp 의 upsert(INSERT … ON CONFLICT)는 requested_at 을 보내지 않아 아무것도 바꾸지 않는다.
-- ---------------------------------------------------------------------------
alter table public.farm_calc_status add column if not exists user_requested boolean not null default false;

create or replace function public.farm_calc_mark_requester()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.requested_at is not null then
      new.user_requested := auth.uid() is not null;
    end if;
  elsif new.requested_at is distinct from old.requested_at then
    new.user_requested := (auth.uid() is not null)
      or (old.requested_at is not null and (old.done_at is null or old.requested_at > old.done_at) and old.user_requested);
  end if;
  return new;
end;
$$;

revoke all on function public.farm_calc_mark_requester() from public, anon, authenticated, service_role;

drop trigger if exists farm_calc_status_mark_requester on public.farm_calc_status;
create trigger farm_calc_status_mark_requester
  before insert or update of requested_at on public.farm_calc_status
  for each row execute function public.farm_calc_mark_requester();

-- ---------------------------------------------------------------------------
-- 4. 알림 트리거 — 회원 요청이 대기 → 끝(done_at >= requested_at, ok · failed) 으로 바뀌는 순간 한 줄.
--    정기 계산만으로는 이 전환이 생기지 않는다(정기 계산 전후 모두 done_at >= requested_at).
--    알림을 만들지 못해도 croplib-dp 의 결과 저장은 막지 않는다 — 예외는 알림 insert 한 문장만 감싼다.
-- ---------------------------------------------------------------------------
create or replace function public.farm_calc_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    insert into public.notifications (user_id, farm_id, kind, requested_at, event_at)
    select f.user_id, new.farm_id,
           case new.result when 'ok' then 'calc_done' else 'calc_failed' end,
           new.requested_at, new.done_at
      from public.farms f
      join public.members m on m.user_id = f.user_id
     where f.farm_id = new.farm_id
       and coalesce(m.notify_settings -> 'farmCalc', 'true'::jsonb) <> 'false'::jsonb
    on conflict (farm_id, requested_at) do nothing;
  exception
    when others then
      raise warning 'public.farm_calc_notify: 알림을 만들지 못함 (sqlstate %)', sqlstate;
  end;
  return null;
end;
$$;

revoke all on function public.farm_calc_notify() from public, anon, authenticated, service_role;

drop trigger if exists farm_calc_status_notify on public.farm_calc_status;
create trigger farm_calc_status_notify
  after update on public.farm_calc_status
  for each row
  when (
    new.user_requested
    and new.result in ('ok', 'failed')
    and old.requested_at is not null
    and (old.done_at is null or old.requested_at > old.done_at)
    and new.done_at >= new.requested_at
  )
  execute function public.farm_calc_notify();

-- ---------------------------------------------------------------------------
-- 5. 30일 정리 — 매일 한국 03:17 (UTC 18:17). 계정을 지우는 ops.cleanup_accounts() 는 그대로 둔다.
-- ---------------------------------------------------------------------------
create or replace function ops.cleanup_notifications()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rows bigint;
begin
  delete from public.notifications
  where event_at < now() - interval '30 days';
  get diagnostics v_rows = row_count;
  return v_rows;
end;
$$;

revoke all on function ops.cleanup_notifications() from public, anon, authenticated, service_role;

select cron.schedule('ops-cleanup-notifications', '17 18 * * *', $cron$select ops.cleanup_notifications()$cron$);
