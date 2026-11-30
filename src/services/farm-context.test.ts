import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  readCropFarm,
  readCurrentSeason,
  readFarmCurve,
} from "@/infra/supabase/crop";
import { readCropDictionary } from "@/infra/supabase/crop-dictionary";
import type { SavedFarm } from "@/infra/supabase/farm";

import { readFarmContext } from "./farm-context";

vi.mock("@/infra/supabase/crop", () => ({
  readCropFarm: vi.fn(),
  readCurrentSeason: vi.fn(),
  readFarmCurve: vi.fn(),
}));
vi.mock("@/infra/supabase/crop-dictionary", () => ({
  readCropDictionary: vi.fn(),
}));

const cropFarm = vi.mocked(readCropFarm);
const season = vi.mocked(readCurrentSeason);
const curve = vi.mocked(readFarmCurve);
const dictionary = vi.mocked(readCropDictionary);
const client = {} as SupabaseClient;

const saved = (patch: Partial<SavedFarm["input"]> = {}): SavedFarm => ({
  farmId: "farm-1",
  startMmdd: "04-01",
  input: {
    name: "윗밭",
    address: "강원특별자치도 춘천시 신북읍 천전길 1",
    bjdCode: "5111025022",
    lat: 37.9301,
    lon: 127.7501,
    stnId: "101",
    cropId: "apple",
    seasonTypeId: "apple-main",
    areaM2: 3300,
    areaUnit: "m2",
    soilCode: "clay",
    soilSource: "user",
    irrigationMethod: "drip",
    zrM: null,
    ...patch,
  },
});

const member = (patch: object = {}) => ({
  ok: true as const,
  farm: {
    farmId: "farm-1",
    cropId: "apple",
    seasonTypeId: "apple-main",
    stnId: "101",
    kcSetId: null,
    stageDays: null,
    yearlyMmdd: "04-01",
    ...patch,
  },
});

const kcSet = (kcSetId: string, setNo: number, isDefault: boolean) => ({
  kcSetId,
  setNo,
  cropId: "apple",
  name: kcSetId,
  note: "",
  isDefault,
  ini: 0.5,
  mid: 1.2,
  end: 0.95,
});

beforeEach(() => {
  cropFarm.mockReset().mockResolvedValue(member());
  season.mockReset().mockResolvedValue({
    seasonId: "s1",
    start: "2027-04-01",
    end: "2027-11-11",
    source: "default",
  });
  curve.mockReset().mockResolvedValue(null);
  dictionary.mockReset().mockResolvedValue({
    ok: true,
    dictionary: {
      kcSets: [kcSet("apple-k3", 3, true), kcSet("apple-k1", 1, false)],
      seasons: [
        {
          seasonTypeId: "apple-main",
          cropId: "apple",
          name: "사과",
          startMmdd: "04-01",
          days: [30, 60, 90, 45],
          stageLabels: [
            "발아·개화기",
            "신초·유과기",
            "과실 비대기",
            "성숙·수확기",
          ],
          startEvent: "싹 튼 날",
          stageEditable: true,
        },
      ],
    },
  });
});

describe("readFarmContext", () => {
  it("화면에 쓰는 값만 담는다 — 좌표 · 면적 · 주소 원문 · 농장 번호는 없다", async () => {
    const context = await readFarmContext(client, saved(), "2027-05-02");
    expect(context).toEqual({
      selection: { stationId: 101, crop: "apple" },
      defaultKc: 3,
      addressShort: "신북읍 천전길",
      statusText: "지금 신초·유과기 · 5월 1일 시작",
    });
    const text = JSON.stringify(context);
    for (const secret of [
      "37.9301",
      "127.75",
      "3300",
      "farm-1",
      "천전길 1",
      "춘천시",
      "윗밭",
    ]) {
      expect(text, secret).not.toContain(secret);
    }
  });

  it("농장의 재배 방식 · 단계 일수를 쓴다", async () => {
    cropFarm.mockResolvedValue(
      member({ kcSetId: "apple-k1", stageDays: [10, 10, 90, 45] }),
    );
    const context = await readFarmContext(client, saved(), "2027-04-15");
    expect(context?.selection).toEqual({
      stationId: 101,
      crop: "apple",
      kc: 1,
    });
    expect(context?.statusText).toBe("지금 신초·유과기 · 4월 11일 시작");
  });

  it("DB 단계 경계가 있으면 그 날짜", async () => {
    curve.mockResolvedValue({
      pending: false,
      phase: "ok",
      calculatedAt: "2027-05-01T00:00:00Z",
      seasonId: "s1",
      ini: 0.5,
      mid: 1.17,
      endKc: 0.9,
      midFinal: true,
      endFinal: true,
      dev: "2027-05-05",
      midStart: "2027-07-01",
      late: "2027-10-01",
      seasonEnd: "2027-11-11",
    });
    const context = await readFarmContext(client, saved(), "2027-05-06");
    expect(context?.statusText).toBe("지금 신초·유과기 · 5월 5일 시작");
  });

  it("작물 공통은 토성을 싣고, 상태 글자가 없으며, 작기 자료를 읽지 않는다", async () => {
    cropFarm.mockResolvedValue(
      member({ cropId: "common", seasonTypeId: null }),
    );
    const context = await readFarmContext(
      client,
      saved({ cropId: "common", seasonTypeId: null }),
      "2027-05-02",
    );
    expect(context).toMatchObject({
      selection: { stationId: 101, crop: "common", soil: "clay" },
      statusText: null,
    });
    expect(season).not.toHaveBeenCalled();
    expect(curve).not.toHaveBeenCalled();
  });

  it("화면에 없는 작목(포도)이면 null", async () => {
    cropFarm.mockResolvedValue(
      member({ cropId: "grape", seasonTypeId: "grape-rainshelter" }),
    );
    expect(
      await readFarmContext(client, saved({ cropId: "grape" }), "2027-05-02"),
    ).toBeNull();
  });

  it("농장 설정 칸을 못 읽으면 null (틀린 기본값을 잡지 않는다)", async () => {
    cropFarm.mockResolvedValue({ ok: false });
    expect(await readFarmContext(client, saved(), "2027-05-02")).toBeNull();
  });

  it("작물 사전을 못 읽으면: 작물 기본 방식은 상태 글자 없이 잡고, 고른 방식이 있으면 null", async () => {
    dictionary.mockResolvedValue({ ok: false });
    expect(await readFarmContext(client, saved(), "2027-05-02")).toEqual({
      selection: { stationId: 101, crop: "apple" },
      defaultKc: null,
      addressShort: "신북읍 천전길",
      statusText: null,
    });
    cropFarm.mockResolvedValue(member({ kcSetId: "apple-k1" }));
    expect(await readFarmContext(client, saved(), "2027-05-02")).toBeNull();
  });
});
