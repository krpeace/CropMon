import type { SupabaseClient } from "@supabase/supabase-js";

import { bowlKey, type TawRaw } from "@/domain/farm-settings";

import { logAuthError } from "./auth-log";

/**
 * 물그릇 미리보기 값 표 `farm_bowl_lookup` 전체 (데이터 계약 v2.7, 결정 0082, 이슈 #238). 공개 읽기 표이고 작다(228줄).
 * 값은 croplib-dp 가 농장 계산과 같은 함수로 쓴 것 그대로다 — 화면은 곱하지 않는다. 읽지 못하면 빈 사전(미리보기 없이 지금 그대로).
 */
export async function readBowlLookup(
  client: SupabaseClient,
): Promise<Record<string, TawRaw>> {
  try {
    const { data, error } = await client
      .from("farm_bowl_lookup")
      .select("crop_id, soil_code, zr_m, taw_mm, raw_mm")
      .limit(1000);
    if (error || !data) {
      logAuthError("farm/bowl-lookup", error?.code);
      return {};
    }
    const out: Record<string, TawRaw> = {};
    for (const row of data as {
      crop_id: string;
      soil_code: string;
      zr_m: number | string;
      taw_mm: number | string;
      raw_mm: number | string;
    }[]) {
      out[bowlKey(row.crop_id, row.soil_code, Number(row.zr_m))] = {
        taw: Number(row.taw_mm),
        raw: Number(row.raw_mm),
      };
    }
    return out;
  } catch {
    logAuthError("farm/bowl-lookup");
    return {};
  }
}
