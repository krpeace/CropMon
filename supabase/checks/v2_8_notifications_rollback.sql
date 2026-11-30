-- 되돌리기 SQL: 알림 센터 (데이터 계약 v2.8, 이슈 #240, 결정 0085). ⚠ 쌓인 알림 · 알림 설정 · 읽음 상태는 되돌릴 수 없이 지워진다.
--
-- 실행하지 않는다. v2.8 을 되돌려야 할 때만 SQL Editor 에서 Run. 여러 번 실행해도 오류가 나지 않는다.
-- ⚠ 화면(알림 센터)이 배포돼 있으면 되돌린 뒤 알림 화면이 "불러오지 못했어요" 가 된다. 다른 화면과 계산은 그대로다.

select cron.unschedule(jobname) from cron.job where jobname = 'ops-cleanup-notifications';

drop function if exists ops.cleanup_notifications();

drop trigger if exists farm_calc_status_notify on public.farm_calc_status;
drop function if exists public.farm_calc_notify();
drop trigger if exists farm_calc_status_mark_requester on public.farm_calc_status;
drop function if exists public.farm_calc_mark_requester();

drop table if exists public.notifications;

alter table public.farm_calc_status drop column if exists user_requested;

alter table public.members drop constraint if exists members_notify_settings_shape;
alter table public.members drop constraint if exists members_notice_state_shape;
alter table public.members drop column if exists notify_settings;
alter table public.members drop column if exists notice_state;

drop function if exists public.is_valid_notify_settings(jsonb);
drop function if exists public.is_valid_notice_state(jsonb);
