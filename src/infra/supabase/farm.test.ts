import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { farmFromRow, insertFarm, updateFarm } from "./farm";

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const ROW = {
  farm_id: "f1",
  name: "윗밭",
  address: "춘천시 신북읍",
  bjd_code: null,
  lat: "37.93",
  lon: 127.75,
  stn_id: "101",
  soil_code: "loam",
  soil_source: "default",
  irrigated_area_m2: "991.74",
  area_input_unit: "pyeong",
  crop_id: "apple",
  season_type_id: "apple-main",
  season_start_mmdd: "04-01",
  irrigation_method: "drip",
  zr_m: "0.8",
};

describe("farms 줄 → 화면 값", () => {
  it("숫자 글자는 수로, 빈칸은 null", () => {
    expect(farmFromRow(ROW)).toEqual({
      farmId: "f1",
      startMmdd: "04-01",
      input: {
        name: "윗밭",
        address: "춘천시 신북읍",
        bjdCode: null,
        lat: 37.93,
        lon: 127.75,
        stnId: "101",
        cropId: "apple",
        seasonTypeId: "apple-main",
        areaM2: 991.74,
        areaUnit: "pyeong",
        soilCode: "loam",
        soilSource: "default",
        irrigationMethod: "drip",
        zrM: 0.8,
      },
    });
  });
});

const client = (result: { data?: unknown; error?: { code: string } | null }) =>
  ({
    from: () => ({
      insert: () => ({ select: async () => result }),
      update: () => ({ eq: () => ({ select: async () => result }) }),
    }),
  }) as unknown as SupabaseClient;

describe("쓰기 결과 가르기", () => {
  it.each([
    ["23505", "exists"],
    ["23514", "rejected"],
    ["23503", "rejected"],
    ["42501", "rejected"],
    ["XX000", "error"],
  ])("넣기 오류 %s → %s", async (code, expected) => {
    expect(await insertFarm(client({ error: { code } }), {})).toBe(expected);
  });

  it("고치기: 영향 0줄이면 no-row", async () => {
    expect(await updateFarm(client({ data: [], error: null }), "f1", {})).toBe(
      "no-row",
    );
    expect(
      await updateFarm(client({ data: [ROW], error: null }), "f1", {}),
    ).toBe("ok");
  });
});
