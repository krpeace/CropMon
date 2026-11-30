-- 되돌리기 SQL: 물그릇 미리보기 값 표 farm_bowl_lookup (데이터 계약 v2.7, 이슈 #234, 결정 0082)
--
-- 실행하지 않는다. 마이그레이션 20261130000000_data_contract_v2_7_bowl_lookup.sql 을 되돌리고 싶을 때만 SQL Editor 에서 Run.
-- 여러 번 실행해도 오류가 나지 않는다. croplib-dp 가 쓴 값도 함께 사라지지만, 다음 farm_calc 실행 때 다시 쓸 수 있는 값이다.
-- 트리거 · 정책은 표와 함께 지워진다.

drop table if exists public.farm_bowl_lookup;
