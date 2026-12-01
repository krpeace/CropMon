import { describe, expect, it } from "vitest";

import type { FarmInput } from "./farm-settings";
import {
  barText,
  cardDirty,
  cropItems,
  farmItems,
  parseTab,
  isTwoColumn,
  peakWindow,
  saveOutcome,
  savePlan,
  seasonChanged,
} from "./my-farm-settings";

const FARM: FarmInput = {
  name: "윗밭 사과",
  address: "춘천시 신북읍",
  bjdCode: null,
  lat: 37.9,
  lon: 127.7,
  stnId: "101",
  cropId: "apple",
  seasonTypeId: "apple-main",
  areaM2: 3300,
  areaUnit: "m2",
  soilCode: "loam",
  soilSource: "default",
  irrigationMethod: "drip",
  zrM: null,
};

describe("parseTab — 주소의 탭", () => {
  it("season 만 「올해 작기」, 없거나 모르는 값은 「밭 · 흙」", () => {
    expect(parseTab("season")).toBe("season");
    expect(parseTab("field")).toBe("field");
    expect(parseTab(undefined)).toBe("field");
    expect(parseTab("crop")).toBe("field");
    expect(parseTab(["season", "field"])).toBe("season");
  });
});

describe("farmItems — 밭 · 흙에서 바뀐 곳", () => {
  it("등록 전(저장된 값 없음)은 바뀐 곳으로 세지 않는다", () => {
    expect(farmItems(null, FARM)).toEqual([]);
  });

  it("같으면 없음, 칸마다 이름 하나 (화면 순서)", () => {
    expect(farmItems(FARM, FARM)).toEqual([]);
    expect(
      farmItems(FARM, {
        ...FARM,
        irrigationMethod: "sprinkler",
        soilCode: "sandy_loam",
        soilSource: "user",
        zrM: 0.8,
        areaM2: 4000,
        stnId: "105",
        address: "강릉시",
        name: "아랫밭",
      }),
    ).toEqual([
      "주소",
      "관수 면적",
      "흙의 종류",
      "뿌리 깊이",
      "관수 방법",
      "농장 이름",
    ]);
  });

  it("주소 글자 · 좌표 · 지점은 「주소」 하나, 단위만 바꾼 것은 바뀐 곳이 아니다", () => {
    expect(farmItems(FARM, { ...FARM, lat: 37.8, stnId: "105" })).toEqual([
      "주소",
    ]);
    expect(farmItems(FARM, { ...FARM, areaUnit: "pyeong" })).toEqual([]);
  });

  it("작목 · 작형", () => {
    expect(
      farmItems(FARM, {
        ...FARM,
        cropId: "kimchi_cabbage",
        seasonTypeId: "kimchi_cabbage-summer",
      }),
    ).toEqual(["작목 · 작형"]);
  });

  it("농장 이름은 비우면 「내 농장」과 같다", () => {
    expect(
      farmItems({ ...FARM, name: "내 농장" }, { ...FARM, name: "" }),
    ).toEqual([]);
  });
});

describe("seasonChanged — 작목 · 작형을 바꿨나", () => {
  it("저장된 값이 없으면 false", () => {
    expect(seasonChanged(null, FARM)).toBe(false);
  });
  it("작목이나 작형이 다르면 true", () => {
    expect(seasonChanged(FARM, FARM)).toBe(false);
    expect(
      seasonChanged(FARM, { ...FARM, cropId: "common", seasonTypeId: null }),
    ).toBe(true);
    expect(seasonChanged(FARM, { ...FARM, seasonTypeId: "apple-x" })).toBe(
      true,
    );
  });
});

describe("cropItems — 올해 작기에서 바뀐 곳", () => {
  it("시작일 · 단계 일수 · 재배 방식 순서", () => {
    expect(cropItems({ start: false, days: false, kc: false })).toEqual([]);
    expect(cropItems({ start: true, days: true, kc: true })).toEqual([
      "시작일",
      "단계 일수",
      "재배 방식",
    ]);
    expect(cropItems({ start: false, days: false, kc: true })).toEqual([
      "재배 방식",
    ]);
  });
});

describe("barText — 저장 바 글자", () => {
  it("없으면 「바꾼 것이 없어요」", () => {
    expect(barText([])).toBe("바꾼 것이 없어요");
  });
  it("두 개까지 이름, 셋부터 「외」", () => {
    expect(barText(["흙의 종류"])).toBe("바뀐 곳 1 · 흙의 종류");
    expect(barText(["흙의 종류", "시작일"])).toBe(
      "바뀐 곳 2 · 흙의 종류, 시작일",
    );
    expect(barText(["흙의 종류", "시작일", "재배 방식"])).toBe(
      "바뀐 곳 3 · 흙의 종류, 시작일 외",
    );
  });
});

describe("savePlan — 저장 한 번의 순서", () => {
  it("밭 · 흙만 / 올해 작기만 / 둘 다는 밭 · 흙 먼저", () => {
    expect(savePlan({ farm: true, crop: false, seasonChanged: false })).toEqual(
      ["farm"],
    );
    expect(savePlan({ farm: false, crop: true, seasonChanged: false })).toEqual(
      ["crop"],
    );
    expect(savePlan({ farm: true, crop: true, seasonChanged: false })).toEqual([
      "farm",
      "crop",
    ]);
  });

  it("작목 · 작형을 바꾼 저장은 밭 · 흙만 (올해 작기는 새 작형이 저장된 뒤)", () => {
    expect(savePlan({ farm: true, crop: true, seasonChanged: true })).toEqual([
      "farm",
    ]);
  });

  it("바꾼 것이 없으면 아무것도 안 부른다", () => {
    expect(
      savePlan({ farm: false, crop: false, seasonChanged: false }),
    ).toEqual([]);
  });
});

describe("saveOutcome — 저장 뒤 알림 (올해 작기 값 남김은 그 칸이 스스로 한다)", () => {
  it("모두 성공", () => {
    expect(saveOutcome({ farm: "ok", crop: "ok" }, false)).toEqual({
      toast: "저장했어요",
    });
    expect(saveOutcome({ farm: "ok" }, true)).toEqual({
      toast: "농장을 등록했어요",
    });
    expect(saveOutcome({ crop: "ok" }, false)).toEqual({ toast: "저장했어요" });
  });

  it("밭 · 흙은 됐고 올해 작기가 실패하면 그 말을 하고 올해 작기 값은 남긴다", () => {
    expect(saveOutcome({ farm: "ok", crop: "failed" }, false)).toEqual({
      toast: "농장 정보는 저장했어요. 올해 작기는 저장하지 못했어요",
    });
  });

  it("첫 저장이 실패하면 알림 없이 (화면의 오류 줄이 말한다)", () => {
    expect(saveOutcome({ farm: "failed" }, false)).toEqual({ toast: null });
    expect(saveOutcome({ crop: "failed" }, false)).toEqual({ toast: null });
  });
});

describe("peakWindow — 물을 가장 많이 쓰는 때", () => {
  it("중기 시작 ~ 후기 시작 전날 (꼭짓점 날짜 그대로)", () => {
    expect(peakWindow({ mid: "2026-07-02", late: "2026-10-01" })).toBe(
      "물을 가장 많이 쓰는 때 7월 2일 ~ 9월 30일",
    );
  });
});

describe("isTwoColumn — PC 2단 (#236)", () => {
  it("폭 1024 이상이고 큰 글씨(130% 이상)가 아니면 2단", () => {
    expect(isTwoColumn({ width: 1024, big: false })).toBe(true);
    expect(isTwoColumn({ width: 1440, big: false })).toBe(true);
  });
  it("1024 미만이거나 큰 글씨면 1단 + 탭", () => {
    expect(isTwoColumn({ width: 1023, big: false })).toBe(false);
    expect(isTwoColumn({ width: 1440, big: true })).toBe(false);
  });
});

describe("cardDirty — 카드 제목 옆 「아직 저장 전」 (#252)", () => {
  it("흙의 종류 · 뿌리 깊이는 흙과 뿌리, 나머지 밭 쪽은 농장 정보", () => {
    expect(cardDirty([], [])).toEqual({
      farm: false,
      soil: false,
      season: false,
    });
    expect(cardDirty(["흙의 종류"], [])).toEqual({
      farm: false,
      soil: true,
      season: false,
    });
    expect(cardDirty(["관수 면적", "뿌리 깊이"], [])).toEqual({
      farm: true,
      soil: true,
      season: false,
    });
    expect(cardDirty(["작목 · 작형"], ["단계 일수"])).toEqual({
      farm: true,
      soil: false,
      season: true,
    });
  });
});
