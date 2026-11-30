import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { readCropFarm } from "@/infra/supabase/crop";
import { readCropDictionary } from "@/infra/supabase/crop-dictionary";
import { readCalcStatus } from "@/infra/supabase/farm";
import { createFarmWaterSource } from "@/infra/supabase/farm-water";
import { readMyNotice, readNoticeRows } from "@/infra/supabase/notifications";

import { readNotifications } from "./notifications";

vi.mock("@/infra/supabase/crop", () => ({ readCropFarm: vi.fn() }));
vi.mock("@/infra/supabase/crop-dictionary", () => ({
  readCropDictionary: vi.fn(),
}));
vi.mock("@/infra/supabase/farm", () => ({ readCalcStatus: vi.fn() }));
vi.mock("@/infra/supabase/farm-water", () => ({
  createFarmWaterSource: vi.fn(),
}));
vi.mock("@/infra/supabase/notifications", () => ({
  readMyNotice: vi.fn(),
  readNoticeRows: vi.fn(),
}));

const client = {} as SupabaseClient;
/** 2026-04-10 12:00 (한국) */
const NOW = () => new Date("2026-04-10T03:00:00Z");
const FARM = {
  farmId: "f1",
  cropId: "apple",
  seasonTypeId: "apple-main",
  stnId: "101",
  kcSetId: null,
  stageDays: null,
  yearlyMmdd: "04-01",
};
const season = vi.fn();

beforeEach(() => {
  vi.mocked(readMyNotice).mockResolvedValue({
    ok: true,
    settings: { todo: false },
    state: null,
  });
  vi.mocked(readNoticeRows).mockResolvedValue({ ok: true, rows: [] });
  vi.mocked(readCropFarm).mockResolvedValue({ ok: true, farm: FARM });
  vi.mocked(readCalcStatus).mockResolvedValue({
    phase: "pending",
    calculatedAt: null,
    times: { requestedAt: "2026-04-10T02:58:00Z", doneAt: null },
  });
  vi.mocked(readCropDictionary).mockResolvedValue({
    ok: true,
    dictionary: {
      kcSets: [],
      seasons: [
        { seasonTypeId: "apple-main", startEvent: "싹 튼 날" } as never,
      ],
    },
  });
  season.mockResolvedValue({
    seasonId: "s1",
    start: "2026-04-01",
    end: "2026-11-11",
    source: "default",
    confirmedAt: null,
  });
  vi.mocked(createFarmWaterSource).mockReturnValue({
    currentSeason: season,
  } as never);
});
afterEach(() => vi.clearAllMocks());

describe("readNotifications — 알림 화면이 읽는 묶음", () => {
  it("30일 안의 줄 · 설정 · 진행 · 시작일 확인(물 화면과 같은 조건)", async () => {
    const data = await readNotifications(client, NOW);
    expect(readNoticeRows).toHaveBeenCalledWith(
      client,
      "2026-03-11T03:00:00.000Z",
    );
    expect(data).toMatchObject({
      settings: { farmCalc: true, todo: false, tips: true },
      registered: true,
      calc: {
        pending: true,
        times: { requestedAt: "2026-04-10T02:58:00Z", doneAt: null },
      },
      startConfirm: {
        seasonId: "s1",
        start: "2026-04-01",
        title: expect.stringContaining("올해 싹 튼 날이 4월"),
      },
    });
  });

  it("확인을 마쳤거나 작물 공통이면 시작일 확인이 없다", async () => {
    season.mockResolvedValue({
      seasonId: "s1",
      start: "2026-04-01",
      end: "2026-11-11",
      source: "default",
      confirmedAt: "2026-04-02T00:00:00Z",
    });
    expect((await readNotifications(client, NOW))?.startConfirm).toBeNull();
    vi.mocked(readCropFarm).mockResolvedValue({
      ok: true,
      farm: { ...FARM, cropId: "common", seasonTypeId: null },
    });
    expect((await readNotifications(client, NOW))?.startConfirm).toBeNull();
  });

  it("농장이 없으면 진행 · 시작일 확인 없이 registered: false", async () => {
    vi.mocked(readCropFarm).mockResolvedValue({ ok: true, farm: null });
    expect(await readNotifications(client, NOW)).toMatchObject({
      registered: false,
      calc: null,
      startConfirm: null,
    });
  });

  it("작기 줄을 못 읽어도 나머지는 보인다", async () => {
    season.mockRejectedValue(new Error("x"));
    expect(await readNotifications(client, NOW)).toMatchObject({
      registered: true,
      startConfirm: null,
    });
  });

  it("알림 줄 · 내 줄 · 농장 중 하나라도 못 읽으면 null (502)", async () => {
    vi.mocked(readNoticeRows).mockResolvedValue({ ok: false });
    expect(await readNotifications(client, NOW)).toBeNull();
    vi.mocked(readNoticeRows).mockResolvedValue({ ok: true, rows: [] });
    vi.mocked(readMyNotice).mockResolvedValue({ ok: false });
    expect(await readNotifications(client, NOW)).toBeNull();
    vi.mocked(readMyNotice).mockResolvedValue({
      ok: true,
      settings: null,
      state: null,
    });
    vi.mocked(readCropFarm).mockResolvedValue({ ok: false });
    expect(await readNotifications(client, NOW)).toBeNull();
  });
});
