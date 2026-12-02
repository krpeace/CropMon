import type { APIRequestContext } from "@playwright/test";

/**
 * 가짜 Supabase 에 "같은 회원(sameUser)의 농장 한 개"를 미리 넣는다 (이슈 #282).
 * 동의를 마친 직후 농장이 **없으면** 농장 등록 화면으로 가므로, "동의 뒤 보던 화면으로 돌아간다"를 보는 시험은 농장을 먼저 둔다.
 */
export const MEMBER_FARM_ROW = {
  name: "윗밭 사과",
  address: "강원특별자치도 춘천시 신북읍 천전길 1",
  bjd_code: "5111025022",
  lat: 37.9301,
  lon: 127.7501,
  stn_id: "101",
  soil_code: "loam",
  soil_source: "default",
  irrigated_area_m2: 3300,
  area_input_unit: "m2",
  crop_id: "apple",
  season_type_id: "apple-main",
  season_start_mmdd: "04-01",
  irrigation_method: "drip",
  zr_m: null,
};

export const seedMemberFarm = (request: APIRequestContext) =>
  request.post("http://127.0.0.1:54321/__fake/farm", {
    data: { farm: MEMBER_FARM_ROW },
  });
