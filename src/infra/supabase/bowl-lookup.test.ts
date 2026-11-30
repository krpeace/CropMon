import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

import { readBowlLookup } from "./bowl-lookup";

const client = (result: unknown) =>
  ({
    from: () => ({
      select: () => ({ limit: async () => result }),
    }),
  }) as unknown as SupabaseClient;

describe("readBowlLookup — 물그릇 값 표 (데이터 계약 v2.7, 이슈 #238)", () => {
  it("작물 | 흙 | 뿌리 깊이 → { taw, raw } (DB 값 그대로)", async () => {
    expect(
      await readBowlLookup(
        client({
          data: [
            {
              crop_id: "apple",
              soil_code: "loam",
              zr_m: 1,
              taw_mm: 130,
              raw_mm: 65,
            },
            {
              crop_id: "common",
              soil_code: "sand",
              zr_m: 0.5,
              taw_mm: 35,
              raw_mm: 14,
            },
          ],
          error: null,
        }),
      ),
    ).toEqual({
      "apple|loam|1.0": { taw: 130, raw: 65 },
      "common|sand|0.5": { taw: 35, raw: 14 },
    });
  });

  it("읽지 못하면 빈 사전 (미리보기 없이 지금 그대로)", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(
      await readBowlLookup(client({ data: null, error: { code: "57014" } })),
    ).toEqual({});
    log.mockRestore();
  });
});
