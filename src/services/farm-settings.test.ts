import { describe, expect, it } from "vitest";

import { draftFarm, guestNote, monthDayText } from "./farm-settings";

const at = (stationId: number, crop: "common" | "apple" | "cabbage") => ({
  stationId,
  crop,
});

describe("처음 보여 줄 값", () => {
  it("등록: 보던 작물은 골라 두고, 지점은 주소를 찾거나 직접 고를 때까지 비운다", () => {
    expect(draftFarm(at(105, "apple"), "register")).toEqual({
      name: "",
      address: "",
      bjdCode: null,
      lat: null,
      lon: null,
      stnId: "",
      cropId: "apple",
      seasonTypeId: "apple-main",
      areaM2: 0,
      areaUnit: "m2",
      soilCode: "loam",
      soilSource: "default",
      irrigationMethod: "drip",
      zrM: null,
    });
  });

  it("등록: 작물 공통으로 보던 중이면 작목·작형은 직접 고르게 비운다(필수)", () => {
    expect(draftFarm(at(101, "common"), "register")).toMatchObject({
      cropId: "",
      seasonTypeId: null,
    });
  });

  it("잠긴 미리보기: 지금 보는 지점 · 작물의 기본값", () => {
    expect(draftFarm(at(105, "cabbage"), "preview")).toMatchObject({
      stnId: "105",
      cropId: "kimchi_cabbage",
      seasonTypeId: "kimchi_cabbage-summer",
    });
    expect(draftFarm(at(101, "common"), "preview")).toMatchObject({
      cropId: "common",
      seasonTypeId: null,
    });
  });

  it("미리보기 설명 줄", () => {
    expect(guestNote(at(101, "apple"))).toBe(
      "지금 보이는 값은 춘천 · 사과 기본값이에요",
    );
  });

  it("작기 시작일 글자: '04-01' → '4월 1일'", () => {
    expect(monthDayText("04-01")).toBe("4월 1일");
    expect(monthDayText(null)).toBeNull();
    expect(monthDayText("13-40")).toBeNull();
  });
});
