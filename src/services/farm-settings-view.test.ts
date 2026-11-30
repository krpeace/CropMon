import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { calcDateText } from "@/domain/farm-settings";
import {
  readCalcStatus,
  readLatestFarmWater,
  readMyFarm,
} from "@/infra/supabase/farm";
import { readFarmDictionary } from "@/infra/supabase/farm-dictionary";

import { draftFarm, getFarmSettingsView } from "./farm-settings";

vi.mock("@/infra/supabase/farm", () => ({
  readMyFarm: vi.fn(),
  readLatestFarmWater: vi.fn(),
  readCalcStatus: vi.fn(),
}));
vi.mock("@/infra/supabase/farm-dictionary", () => ({
  readFarmDictionary: vi.fn(),
}));

const SELECTION = { stationId: 101, crop: "apple" as const };
const client = {} as SupabaseClient;
const view = () =>
  getFarmSettingsView(client, "member", SELECTION, "2026-11-29");

beforeEach(() => {
  vi.mocked(readFarmDictionary).mockResolvedValue({
    ok: true,
    dictionary: {
      seasons: [],
      crops: {},
      soils: [],
      methods: [],
      base: {},
      baseCalculated: { "101": "2026-11-29" },
    },
  });
  vi.mocked(readMyFarm).mockResolvedValue({
    ok: true,
    farm: {
      farmId: "f1",
      input: draftFarm(SELECTION, "preview"),
      startMmdd: "04-01",
    },
  });
  vi.mocked(readLatestFarmWater).mockResolvedValue({
    taw: 104,
    raw: 52,
    date: "2026-11-27",
  });
});

describe("물그릇 숫자의 계산 날짜 (프로젝트 규칙 6, 이슈 #218 검토)", () => {
  it("계산이 성공했으면 끝난 시각의 한국 날짜 (UTC 17:00 → 다음 날)", async () => {
    vi.mocked(readCalcStatus).mockResolvedValue({
      phase: "ok",
      calculatedAt: "2026-11-27T17:00:00+00:00",
      times: null,
    });
    expect(await view()).toMatchObject({
      farmValue: { taw: 104, raw: 52 },
      farmCalculated: "2026-11-28",
    });
  });

  it("성공한 끝 시각이 없으면(실패 · 기록 없음) 읽은 숫자 줄의 날짜", async () => {
    vi.mocked(readCalcStatus).mockResolvedValue({
      phase: "ok",
      calculatedAt: null,
      times: null,
    });
    expect((await view())?.farmCalculated).toBe("2026-11-27");
  });

  it("농장 값이 없으면 날짜도 없다", async () => {
    vi.mocked(readLatestFarmWater).mockResolvedValue(null);
    vi.mocked(readCalcStatus).mockResolvedValue({
      phase: "pending",
      calculatedAt: "2026-11-28T00:00:00+00:00",
      times: null,
    });
    expect(await view()).toMatchObject({
      farmValue: null,
      farmCalculated: null,
      calcPhase: "pending",
      calcPending: true,
    });
  });

  it("설명 글: '11월 28일 계산이에요', 날짜를 모르면 '자료 없음'", () => {
    expect(calcDateText("2026-11-28")).toBe("11월 28일 계산이에요");
    expect(calcDateText(null)).toBe("계산 날짜 자료 없음");
    expect(calcDateText(undefined)).toBe("계산 날짜 자료 없음");
  });
});
