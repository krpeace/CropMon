-- 탈퇴가 DB 에 실제로 실행됐는지 · 남은 계정이 무엇인지 보는 확인 조회 (읽기만 함 — 아무것도 바꾸지 않는다).
-- Supabase 대시보드 → CropMon 프로젝트(yirqerxaudniewgpjrwd) → SQL Editor 에 붙여 넣고 Run.
-- 이메일 · 이름은 뽑지 않는다.

-- 1) 탈퇴 기록(회원 번호의 해시 + 시각). 방금 탈퇴한 시각 근처의 줄이 있으면 delete_my_account() 가 실행된 것이다.
select withdrawn_at
from ops.withdrawn_accounts
order by withdrawn_at desc
limit 5;

-- 2) 지금 남아 있는 계정(최근 10개): 어떤 로그인 방법인지 · 이메일 확인됨 · 마지막 로그인
select u.id,
       u.created_at,
       u.last_sign_in_at,
       u.raw_app_meta_data ->> 'provider' as provider,
       u.email_confirmed_at is not null as confirmed
from auth.users u
order by u.created_at desc
limit 10;
