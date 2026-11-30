import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  readCropFarm,
  readCurrentSeason,
  readFarmCurve,
  readIrrigationDates,
} from "@/infra/supabase/crop";
import { readCropDictionary } from "@/infra/supabase/crop-dictionary";

import { getCropSettingsView } from "./crop-settings";

vi.mock("@/infra/supabase/crop", () => ({
  readCropFarm: vi.fn(),
  readCurrentSeason: vi.fn(),
  readFarmCurve: vi.fn(),
  readIrrigationDates: vi.fn(),
}));
vi.mock("@/infra/supabase/crop-dictionary", () => ({
  readCropDictionary: vi.fn(),
}));

const client = {} as SupabaseClient;
const SELECTION = { stationId: 101, crop: "apple" as const };
const view = (member: "member" | "anon" | "consent" = "member") =>
  getCropSettingsView(client, member, SELECTION, "2026-08-12");

const SEASON = {
  seasonTypeId: "apple-main",
  cropId: "apple",
  name: "사과",
  startMmdd: "04-01",
  days: [30, 60, 90, 45] as [number, number, number, number],
  stageLabels: ["발아·개화기", "신초·유과기", "과실 비대기", "성숙·수확기"],
  startEvent: "싹 튼 날",
  stageEditable: true,
};
const set = (id: string, mid: number, isDefault: boolean) => ({
  kcSetId: id,
  setNo: 1,
  cropId: "apple",
  name: id,
  note: "n",
  isDefault,
  ini: 0.5,
  mid,
  end: 0.95,
});
const FARM = {
  farmId: "f1",
  cropId: "apple",
  seasonTypeId: "apple-main",
  stnId: "101",
  kcSetId: null,
  stageDays: null,
  yearlyMmdd: "04-01",
};
const CURRENT = {
  seasonId: "s1",
  start: "2026-04-01",
  end: "2026-11-11",
  source: "default" as const,
};
const CURVE = {
  pending: false,
  phase: "ok" as const,
  calculatedAt: "2026-08-11T17:40:00+00:00",
  seasonId: "s1",
  ini: 0.4321,
  mid: 1.1717,
  endKc: 0.9393,
  midFinal: false,
  endFinal: false,
  dev: "2026-05-02",
  midStart: "2026-07-01",
  late: "2026-09-29",
  seasonEnd: "2026-11-12",
};

beforeEach(() => {
  vi.mocked(readCropDictionary).mockResolvedValue({
    ok: true,
    dictionary: {
      seasons: [SEASON],
      kcSets: [set("apple-k1", 0.95, false), set("apple-k3", 1.2, true)],
    },
  });
  vi.mocked(readCropFarm).mockResolvedValue({ ok: true, farm: FARM });
  vi.mocked(readCurrentSeason).mockResolvedValue(CURRENT);
  vi.mocked(readFarmCurve).mockResolvedValue(CURVE);
  vi.mocked(readIrrigationDates).mockResolvedValue(["2026-04-05"]);
});

describe("DB 꼭짓점을 쓰는 조건 (이슈 #219 승인 1)", () => {
  it("지금 작기 줄의 것이고 값이 다 있고 반영 중이 아니면 DB 값 · 날짜 그대로", async () => {
    expect(await view()).toMatchObject({
      kind: "farm",
      curve: {
        ini: 0.4321,
        mid: 1.1717,
        end: 0.9393,
        dates: {
          start: "2026-04-01",
          dev: "2026-05-02",
          mid: "2026-07-01",
          late: "2026-09-29",
          end: "2026-11-12",
        },
        midFinal: false,
        endFinal: false,
      },
      updated: "2026-08-11T17:40:00+00:00",
      calcPhase: "ok",
    });
  });

  it.each([
    ["계산 반영 중", { pending: true }],
    ["다른 작기 줄의 값", { seasonId: "old" }],
    ["값이 하나라도 비어 있음", { mid: null }],
    ["날짜가 비어 있음", { late: null }],
  ])("%s → 쓰지 않는다(표값으로)", async (_, patch) => {
    vi.mocked(readFarmCurve).mockResolvedValue({ ...CURVE, ...patch });
    expect(await view()).toMatchObject({ kind: "farm", curve: null });
  });

  it("마지막 계산이 실패면 남은 꼭짓점은 쓰되 갱신 시각은 비운다", async () => {
    vi.mocked(readFarmCurve).mockResolvedValue({
      ...CURVE,
      calculatedAt: null,
    });
    const v = await view();
    expect(v).toMatchObject({ kind: "farm", updated: null });
    expect(v && "curve" in v && v.curve).toBeTruthy();
  });
});

describe("계산 상태 (이슈 #230)", () => {
  it.each(["pending", "failed", "unknown"] as const)(
    "%s 를 화면에 그대로 알린다",
    async (phase) => {
      vi.mocked(readFarmCurve).mockResolvedValue({ ...CURVE, phase });
      expect(await view()).toMatchObject({ calcPhase: phase });
    },
  );

  it("상태 줄을 못 읽으면 모름", async () => {
    vi.mocked(readFarmCurve).mockResolvedValue(null);
    expect(await view()).toMatchObject({ calcPhase: "unknown" });
  });
});

describe("화면 갈래", () => {
  it("농장 미등록 · 작물 공통 농장", async () => {
    vi.mocked(readCropFarm).mockResolvedValue({ ok: true, farm: null });
    expect(await view()).toEqual({ kind: "unregistered" });
    vi.mocked(readCropFarm).mockResolvedValue({
      ok: true,
      farm: { ...FARM, cropId: "common", seasonTypeId: null },
    });
    expect(await view()).toEqual({ kind: "common" });
  });

  it("비회원 · 동의 전: 잠긴 미리보기 — 작형 기본 날짜와 표값(꼭짓점 없음), 농장은 읽지 않는다", async () => {
    vi.mocked(readCropFarm).mockClear();
    for (const [member, lock] of [
      ["anon", "preview"],
      ["consent", "consent"],
    ] as const) {
      expect(await view(member)).toMatchObject({
        kind: "farm",
        lock,
        curve: null,
        current: { start: "2026-04-01", end: "2026-11-11" },
        irrigationDates: [],
      });
    }
    expect(readCropFarm).not.toHaveBeenCalled();
  });

  it("읽기 실패는 null", async () => {
    vi.mocked(readCropFarm).mockResolvedValue({ ok: false });
    expect(await view()).toBeNull();
  });
});
