import { describe, expect, it } from "vitest";

import {
  farmDefaultHref,
  farmRowText,
  farmSelection,
  farmStatusLine,
  hasSelectionQuery,
  isFarmDefaultPath,
  isFarmView,
  shortAddress,
  type FarmContext,
} from "./farm-context";

const STATIONS = [101, 105, 146];
const farm = {
  cropId: "apple",
  stnId: "101",
  soilCode: "loam",
  kcSetNo: null as number | null,
  defaultKc: 3 as number | null,
};

describe("farmSelection — 농장 → 화면 위 선택값", () => {
  it("사과: 지점 · 작물, 작물 기본 재배 방식은 kc 를 싣지 않는다", () => {
    expect(farmSelection(farm, STATIONS)).toEqual({
      stationId: 101,
      crop: "apple",
    });
    expect(farmSelection({ ...farm, kcSetNo: 3 }, STATIONS)).toEqual({
      stationId: 101,
      crop: "apple",
    });
  });

  it("기본이 아닌 재배 방식은 번호를 싣는다", () => {
    expect(farmSelection({ ...farm, kcSetNo: 1 }, STATIONS)).toEqual({
      stationId: 101,
      crop: "apple",
      kc: 1,
    });
  });

  it("kimchi_cabbage → 배추", () => {
    expect(
      farmSelection(
        { ...farm, cropId: "kimchi_cabbage", stnId: "105", defaultKc: 1 },
        STATIONS,
      ),
    ).toEqual({ stationId: 105, crop: "cabbage" });
  });

  it("작물 공통: 토성을 싣고 재배 방식은 없다. 모르는 토성은 양토", () => {
    const common = { ...farm, cropId: "common", defaultKc: null };
    expect(farmSelection({ ...common, soilCode: "clay" }, STATIONS)).toEqual({
      stationId: 101,
      crop: "common",
      soil: "clay",
    });
    expect(farmSelection({ ...common, soilCode: "??" }, STATIONS)).toEqual({
      stationId: 101,
      crop: "common",
      soil: "loam",
    });
  });

  it("화면에 없는 작목(포도) · 운영하지 않는 지점이면 null (기본값을 바꾸지 않는다)", () => {
    expect(farmSelection({ ...farm, cropId: "grape" }, STATIONS)).toBeNull();
    expect(farmSelection({ ...farm, stnId: "999" }, STATIONS)).toBeNull();
  });
});

describe("주소에 지역 값이 있는가", () => {
  const q = (s: string) => new URLSearchParams(s);

  it("st · crop · kc · soil 가운데 하나라도 있으면 지역 보기", () => {
    for (const s of ["st=101", "crop=apple", "kc=1", "soil=clay"]) {
      expect(hasSelectionQuery(q(s)), s).toBe(true);
    }
    expect(hasSelectionQuery(q(""))).toBe(false);
    expect(hasSelectionQuery(q("from=108&login=1"))).toBe(false);
  });

  it("Next 의 searchParams 객체도 읽는다", () => {
    expect(hasSelectionQuery({ st: "101" })).toBe(true);
    expect(hasSelectionQuery({ from: "108" })).toBe(false);
  });

  it("기본값을 잡는 주소로 바꿀 때 다른 값은 남긴다", () => {
    expect(
      farmDefaultHref("/water", q(""), { stationId: 101, crop: "apple" }),
    ).toBe("/water?st=101&crop=apple");
    expect(
      farmDefaultHref("/water", q("run=3"), {
        stationId: 101,
        crop: "apple",
        kc: 1,
      }),
    ).toBe("/water?st=101&crop=apple&kc=1&run=3");
  });

  it("기본값을 잡는 화면은 메뉴 화면뿐 (설정 · 계정 · 더보기 주소는 바꾸지 않는다)", () => {
    for (const path of [
      "/",
      "/water",
      "/temperature",
      "/sunlight",
      "/soil",
      "/market",
      "/diary",
    ]) {
      expect(isFarmDefaultPath(path), path).toBe(true);
    }
    for (const path of [
      "/farm/settings",
      "/farm/crop",
      "/account",
      "/account/withdraw",
      "/consent",
      "/more",
      "/my-farm",
      "/terms",
      "/layout",
      "/font-size",
      "/nope",
    ]) {
      expect(isFarmDefaultPath(path), path).toBe(false);
    }
  });
});

describe("isFarmView — 내 농장을 보고 있는가", () => {
  const apple: FarmContext = {
    selection: { stationId: 101, crop: "apple" },
    defaultKc: 3,
    addressShort: "",
    statusText: null,
  };

  it("지점 · 작물 · 재배 방식이 모두 같아야 한다", () => {
    expect(isFarmView({ stationId: 101, crop: "apple" }, apple)).toBe(true);
    // 기본 재배 방식 번호를 적은 주소는 안 적은 것과 같다
    expect(isFarmView({ stationId: 101, crop: "apple", kc: 3 }, apple)).toBe(
      true,
    );
    expect(isFarmView({ stationId: 101, crop: "apple", kc: 1 }, apple)).toBe(
      false,
    );
    expect(isFarmView({ stationId: 105, crop: "apple" }, apple)).toBe(false);
    expect(
      isFarmView({ stationId: 101, crop: "common", soil: "loam" }, apple),
    ).toBe(false);
  });

  it("기본이 아닌 재배 방식의 농장", () => {
    const k1 = {
      ...apple,
      selection: { stationId: 101, crop: "apple", kc: 1 } as const,
    };
    expect(isFarmView({ stationId: 101, crop: "apple", kc: 1 }, k1)).toBe(true);
    expect(isFarmView({ stationId: 101, crop: "apple" }, k1)).toBe(false);
  });

  it("작물 공통은 토성까지 같아야 한다", () => {
    const common: FarmContext = {
      ...apple,
      selection: { stationId: 101, crop: "common", soil: "clay" },
      defaultKc: null,
    };
    expect(
      isFarmView({ stationId: 101, crop: "common", soil: "clay" }, common),
    ).toBe(true);
    expect(
      isFarmView({ stationId: 101, crop: "common", soil: "loam" }, common),
    ).toBe(false);
  });

  it("농장이나 선택을 모르면 아니다", () => {
    expect(isFarmView(null, apple)).toBe(false);
    expect(isFarmView({ stationId: 101, crop: "apple" }, null)).toBe(false);
  });
});

describe("shortAddress — 시 · 도와 시 · 군 · 구를 뺀 앞 두 낱말, 번지는 숨김", () => {
  it.each([
    ["강원특별자치도 춘천시 신북읍 천전길 1", "신북읍 천전길"],
    ["강원특별자치도 춘천시 신북읍 천전리 산 12-3", "신북읍 천전리"],
    ["강원 춘천시 신북읍 천전리 1", "신북읍 천전리"],
    ["경기도 수원시 장안구 정자동 12-3", "정자동"],
    ["서울특별시 종로구 종로1가 1", "종로1가"],
    ["세종특별자치시 조치원읍 신안리 1번지", "조치원읍 신안리"],
    ["홍천군 내촌면", "내촌면"],
    ["춘천시 신북읍 천전리123-4", "신북읍 천전리"],
    ["춘천시 영서로 2511 (신북읍)", "영서로"],
    ["춘천시", ""],
    ["강원도 춘천시 12", ""],
    ["  ", ""],
    ["", ""],
  ])("%s → %s", (address, short) => {
    expect(shortAddress(address)).toBe(short);
  });
});

describe("farmRowText — 시트의 내 농장 줄", () => {
  it("작물 · 지점 · 주소 줄임, 주소가 없으면 뺀다", () => {
    const base: FarmContext = {
      selection: { stationId: 101, crop: "apple" },
      defaultKc: 3,
      addressShort: "신북읍 천전길",
      statusText: null,
    };
    expect(farmRowText(base, "춘천")).toBe("사과 · 춘천 101 · 신북읍 천전길");
    expect(farmRowText({ ...base, addressShort: "" }, "춘천")).toBe(
      "사과 · 춘천 101",
    );
  });
});

describe("farmStatusLine — 지금 단계 (날짜 비교 · 더하기만)", () => {
  const labels = ["발아·개화기", "신초·유과기", "과실 비대기", "성숙·수확기"];
  const season = { seasonId: "s1", start: "2027-04-01", end: "2027-11-11" };
  const days: [number, number, number, number] = [30, 60, 90, 45];
  const curve = {
    pending: false,
    seasonId: "s1",
    dev: "2027-05-05",
    midStart: "2027-07-01",
    late: "2027-10-01",
  };
  const line = (today: string, patch: object = {}) =>
    farmStatusLine({ today, season, curve: null, days, labels, ...patch });

  it("경계가 없으면 작기 시작에 일수를 더해 고른다", () => {
    expect(line("2027-04-01")).toBe("지금 발아·개화기 · 4월 1일 시작");
    expect(line("2027-04-30")).toBe("지금 발아·개화기 · 4월 1일 시작");
    expect(line("2027-05-01")).toBe("지금 신초·유과기 · 5월 1일 시작");
    expect(line("2027-06-30")).toBe("지금 과실 비대기 · 6월 30일 시작");
    expect(line("2027-09-28")).toBe("지금 성숙·수확기 · 9월 28일 시작");
    // 작기 끝 날도 마지막 단계
    expect(line("2027-11-11")).toBe("지금 성숙·수확기 · 9월 28일 시작");
  });

  it("DB 단계 경계가 지금 작기 줄의 것이면 그 날짜 (경계 당일은 새 단계)", () => {
    expect(line("2027-05-04", { curve })).toBe(
      "지금 발아·개화기 · 4월 1일 시작",
    );
    expect(line("2027-05-05", { curve })).toBe(
      "지금 신초·유과기 · 5월 5일 시작",
    );
    expect(line("2027-07-01", { curve })).toBe(
      "지금 과실 비대기 · 7월 1일 시작",
    );
    expect(line("2027-10-01", { curve })).toBe(
      "지금 성숙·수확기 · 10월 1일 시작",
    );
  });

  it.each([
    ["계산 반영 중", { ...curve, pending: true }],
    ["다른 작기 줄의 경계", { ...curve, seasonId: "old" }],
    ["날짜가 빈 경계", { ...curve, midStart: null }],
  ])("%s 이면 일수로 고른다", (_name, other) => {
    expect(line("2027-05-02", { curve: other })).toBe(
      "지금 신초·유과기 · 5월 1일 시작",
    );
  });

  it("작기 시작 전이면 휴면기 · 다음 작기", () => {
    expect(line("2027-03-31")).toBe("휴면기 · 다음 작기 4월 1일");
    // 지난 줄이 끝난 뒤 DB 가 만든 다음 해 줄
    expect(
      line("2027-11-20", {
        season: { seasonId: "s2", start: "2028-04-01", end: "2028-11-11" },
      }),
    ).toBe("휴면기 · 다음 작기 4월 1일");
  });

  it("작기 줄이 없거나, 끝난 줄이거나, 단계 이름 · 일수를 모르면 줄을 만들지 않는다", () => {
    expect(line("2027-05-01", { season: null })).toBeNull();
    expect(line("2027-11-12")).toBeNull();
    expect(line("2027-05-01", { labels: ["하나"] })).toBeNull();
    expect(line("2027-05-01", { days: null })).toBeNull();
    // 일수를 몰라도 DB 경계가 있으면 고른다
    expect(line("2027-05-05", { days: null, curve })).toBe(
      "지금 신초·유과기 · 5월 5일 시작",
    );
  });
});
