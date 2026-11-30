import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

import { readCalcStatus } from "./farm";

const client = (result: unknown) =>
  ({
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => result }),
      }),
    }),
  }) as unknown as SupabaseClient;

const ROW = {
  requested_at: "2026-11-30T00:00:00Z",
  done_at: "2026-11-30T00:03:00Z",
  result: "ok",
};

describe("readCalcStatus — 읽지 못한 것은 '끝남'이 아니다 (이슈 #230)", () => {
  it.each([
    ["ok", ROW],
    ["failed", { ...ROW, result: "failed" }],
    ["pending", { ...ROW, requested_at: "2026-11-30T00:05:00Z" }],
    ["pending", { ...ROW, done_at: null, result: null }],
  ])("%s", async (phase, data) => {
    expect(
      (await readCalcStatus(client({ data, error: null }), "f1")).phase,
    ).toBe(phase);
  });

  it("DB 오류 · 줄 없음은 unknown", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const result of [
      { data: null, error: { code: "57014" } },
      { data: null, error: null },
    ]) {
      expect(await readCalcStatus(client(result), "f1")).toEqual({
        phase: "unknown",
        calculatedAt: null,
        times: null,
      });
    }
    log.mockRestore();
  });
});
