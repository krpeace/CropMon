import { describe, expect, it } from "vitest";

import { NBSP, waterTons } from "./display";
import {
  areaLabel,
  BOWL_BASIS_KEY,
  bowlKey,
  areaText,
  bowlState,
  bowlUnit,
  buildInsert,
  buildUpdates,
  compareToSavedText,
  distanceText,
  type FarmInput,
  formatAreaDraft,
  FAR_STATION_KM,
  IRRIGATION_COPY,
  missingFarmItems,
  nearestFarmStations,
  parseArea,
  parseBowlBasis,
  pyeongToM2,
  SOIL_ROWS,
  stationFarWarning,
  validateFarmInput,
  ZR_CHOICES,
  ZR_NOTES,
} from "./farm-settings";

const APPLE: FarmInput = {
  name: "윗밭 사과",
  address: "강원특별자치도 춘천시 신북읍 천전리 1",
  bjdCode: "5111025022",
  lat: 37.93,
  lon: 127.75,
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
const SEASON = { startMmdd: "04-01" };

describe("면적 평 ↔ m² (1평 = 400/121 m²)", () => {
  it("평 → m² 는 소수 둘째 자리까지 저장", () => {
    expect(pyeongToM2(1)).toBe(3.31);
    expect(pyeongToM2(121)).toBe(400);
    expect(pyeongToM2(300)).toBe(991.74);
  });

  it("보여 줄 때: m² 는 둘째 자리까지, 평은 첫째 자리까지 (.0 뺌), 쉼표", () => {
    expect(areaText(3300, "m2")).toBe("3,300");
    expect(areaText(991.74, "m2")).toBe("991.74");
    expect(areaText(991.74, "pyeong")).toBe("300");
    expect(areaText(1000, "pyeong")).toBe("302.5");
  });

  it("입력 읽기: 쉼표 · 앞뒤 공백 허용, 0 이하 · 글자 · 너무 큰 값은 null", () => {
    expect(parseArea(" 3,300 ")).toBe(3300);
    expect(parseArea("302.5")).toBe(302.5);
    for (const bad of ["", "0", "-3", "abc", "1e3", "99999999999"]) {
      expect(parseArea(bad), bad).toBeNull();
    }
  });
});

describe("입력 검사", () => {
  const ok = (patch: Record<string, unknown>) =>
    validateFarmInput({ ...APPLE, ...patch });

  it("바른 입력은 그대로, 이름이 비면 '내 농장'", () => {
    expect(validateFarmInput(APPLE)).toEqual({ ok: true, value: APPLE });
    expect(ok({ name: "  " })).toMatchObject({
      ok: true,
      value: { name: "내 농장" },
    });
  });

  it("작물 공통은 작형 · 뿌리 깊이가 없어야 한다", () => {
    const common = ok({ cropId: "common", seasonTypeId: null, zrM: null });
    expect(common.ok).toBe(true);
    expect(ok({ cropId: "common" }).ok).toBe(false);
    expect(ok({ cropId: "common", seasonTypeId: null, zrM: 0.8 }).ok).toBe(
      false,
    );
    expect(ok({ seasonTypeId: null }).ok).toBe(false);
  });

  it.each([
    ["address", ""],
    ["address", "가".repeat(201)],
    ["name", "가".repeat(101)],
    ["stnId", "999999"],
    ["areaM2", 0],
    ["areaM2", "3300"],
    ["areaUnit", "acre"],
    ["soilCode", "mud"],
    ["soilSource", "guess"],
    ["irrigationMethod", "flood"],
    ["zrM", 0.7],
    ["bjdCode", "12"],
    ["lat", 120],
    ["lon", 200],
  ])("틀린 %s 는 거절 (%s)", (field, value) => {
    expect(ok({ [field]: value })).toEqual({ ok: false, field });
  });

  it("'잘 모르겠어요'(default)는 양토만", () => {
    expect(ok({ soilCode: "sand" }).ok).toBe(false);
    expect(ok({ soilCode: "sand", soilSource: "user" }).ok).toBe(true);
  });

  it("객체가 아니거나 모르는 칸이 있으면 거절", () => {
    expect(validateFarmInput(null).ok).toBe(false);
    expect(ok({ user_id: "x" }).ok).toBe(false);
  });
});

describe("저장할 줄", () => {
  it("등록: 작형 기본 시작일을 'default' 로 함께 쓴다 (비우면 DB 가 1월 1일 미정으로 본다)", () => {
    expect(buildInsert(APPLE, SEASON)).toEqual({
      name: "윗밭 사과",
      address: APPLE.address,
      bjd_code: "5111025022",
      lat: 37.93,
      lon: 127.75,
      stn_id: "101",
      soil_code: "loam",
      soil_source: "default",
      irrigated_area_m2: 3300,
      area_input_unit: "m2",
      crop_id: "apple",
      season_type_id: "apple-main",
      kc_set_id: null,
      season_start_mmdd: "04-01",
      season_start_source: "default",
      season_end_mmdd: null,
      irrigation_method: "drip",
      zr_m: null,
    });
  });

  it("작형 기본 시작일이 없으면 시작일 · 출처를 함께 비운다", () => {
    expect(buildInsert(APPLE, { startMmdd: null })).toMatchObject({
      season_start_mmdd: null,
      season_start_source: null,
    });
  });

  it("작물 공통 등록: 작형 · 재배 방식 · 시작일 · 뿌리 깊이 모두 빈칸", () => {
    expect(
      buildInsert(
        { ...APPLE, cropId: "common", seasonTypeId: null },
        { startMmdd: null },
      ),
    ).toMatchObject({
      crop_id: "common",
      season_type_id: null,
      kc_set_id: null,
      season_start_mmdd: null,
      season_start_source: null,
      season_end_mmdd: null,
      zr_m: null,
    });
  });

  it("바뀐 것이 없으면 아무것도 안 쓴다", () => {
    expect(buildUpdates(APPLE, APPLE, SEASON)).toEqual([]);
  });

  it("면적만 바꾸면 그 칸만 (시작일 · 재배 방식은 건드리지 않아 F2 값이 남는다)", () => {
    expect(buildUpdates(APPLE, { ...APPLE, areaM2: 3000 }, SEASON)).toEqual([
      { irrigated_area_m2: 3000 },
    ]);
  });

  it("뿌리 깊이를 비우는 것도 바꿈", () => {
    expect(buildUpdates({ ...APPLE, zrM: 0.8 }, APPLE, SEASON)).toEqual([
      { zr_m: null },
    ]);
  });

  it("작형이 바뀌면 두 번: ① 작물 칸 + 다른 바뀐 칸 ② 뿌리 깊이 (DB 가 ①에서 지운다, 결정 0076-7)", () => {
    const next = {
      ...APPLE,
      cropId: "cabbage",
      seasonTypeId: "kimchi_cabbage-summer",
      areaM2: 1000,
      zrM: 0.5,
    };
    expect(buildUpdates(APPLE, next, { startMmdd: "07-01" })).toEqual([
      {
        irrigated_area_m2: 1000,
        crop_id: "cabbage",
        season_type_id: "kimchi_cabbage-summer",
        kc_set_id: null,
        season_start_mmdd: "07-01",
        season_start_source: "default",
        season_end_mmdd: null,
      },
      { zr_m: 0.5 },
    ]);
  });

  it("작형이 바뀌고 뿌리 깊이가 작물 기본이면 한 번 (DB 가 알아서 비운다)", () => {
    const next = { ...APPLE, cropId: "common", seasonTypeId: null };
    const rows = buildUpdates({ ...APPLE, zrM: 0.8 }, next, {
      startMmdd: null,
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      crop_id: "common",
      season_type_id: null,
      season_start_mmdd: null,
      season_start_source: null,
    });
    expect(rows[0]).not.toHaveProperty("zr_m");
  });
});

describe("가까운 운영 지점", () => {
  const stations = [
    { id: 101, name: "춘천", lat: 37.9, lon: 127.74, isActive: true },
    { id: 212, name: "홍천", lat: 37.68, lon: 127.88, isActive: true },
    { id: 999, name: "닫은곳", lat: 37.93, lon: 127.75, isActive: false },
  ];

  it("운영 지점만 가까운 순으로", () => {
    expect(
      nearestFarmStations(37.93, 127.75, stations).map((m) => m.item.id),
    ).toEqual([101, 212]);
  });

  it("거리 글자: 10 km 미만은 첫째 자리, 그 이상은 정수", () => {
    // 숫자와 km 는 줄바꿈 금지 공백으로 묶는다 (결정 0048 — 150% 에서 갈라지지 않게)
    expect(distanceText(4.23)).toBe(`4.2${NBSP}km`);
    expect(distanceText(12.4)).toBe(`12${NBSP}km`);
  });
});

describe("물그릇 상태 — 화면은 계산하지 않는다 (DB 값 그대로 또는 흐림)", () => {
  const base = {
    registered: false,
    isCommon: false,
    soilCode: "loam",
    zrM: null as number | null,
    soilOrRootDirty: false,
    calcPending: false,
    calcOk: false,
    farmValue: null as { taw: number; raw: number } | null,
    baseValue: { taw: 130, raw: 65 } as { taw: number; raw: number } | null,
  };

  it("등록 전 · 양토 · 작물 기본 뿌리: 기본 조건 값", () => {
    expect(bowlState(base)).toEqual({
      value: { taw: 130, raw: 65 },
      faded: false,
      pill: null,
      basis: "base",
    });
  });

  it("등록 전 다른 흙 · 깊이: 흐리게 + '저장하면 다시 계산해요'", () => {
    for (const patch of [{ soilCode: "sand" }, { zrM: 0.8 }]) {
      expect(bowlState({ ...base, ...patch })).toMatchObject({
        value: { taw: 130, raw: 65 },
        faded: true,
        pill: "저장하면 다시 계산해요",
      });
    }
  });

  it("기본 조건이 없으면(작물 공통 등) 숫자 없이 '저장하면 계산해요'", () => {
    expect(bowlState({ ...base, isCommon: true, baseValue: null })).toEqual({
      value: null,
      faded: true,
      pill: "저장하면 계산해요",
      basis: null,
    });
  });

  const registered = {
    ...base,
    registered: true,
    farmValue: { taw: 104, raw: 52 },
  };

  it("등록 뒤: 내 농장 값. 저장한 흙 · 깊이가 양토 · 기본이 아니어도 흐리지 않다", () => {
    expect(bowlState({ ...registered, zrM: 0.8 })).toEqual({
      value: { taw: 104, raw: 52 },
      faded: false,
      pill: null,
      basis: "farm",
    });
  });

  it("흙 · 뿌리 깊이를 바꾸고 저장 전: 옛 값을 흐리게, 새 숫자를 만들지 않는다", () => {
    expect(bowlState({ ...registered, soilOrRootDirty: true })).toMatchObject({
      value: { taw: 104, raw: 52 },
      faded: true,
      pill: "저장하면 다시 계산해요",
    });
  });

  it("계산 반영 중: 값이 있으면 흐리게, 아직 줄이 없으면 숫자 없이 — 기본 조건 값으로 채우지 않는다", () => {
    expect(bowlState({ ...registered, calcPending: true })).toMatchObject({
      value: { taw: 104, raw: 52 },
      faded: true,
      pill: "계산 반영 중",
    });
    expect(
      bowlState({ ...registered, calcPending: true, farmValue: null }),
    ).toEqual({
      value: null,
      faded: true,
      pill: "계산 반영 중",
      basis: null,
    });
  });

  it("반영 중이 아닌데 줄이 없으면 '계산 반영 중'이라 하지 않는다 (11/30 시연 버그: 작기 전 농장)", () => {
    // 계산은 성공했는데 줄이 없음 = 작기 전(작기 줄 안에서만 계산)
    expect(bowlState({ ...registered, calcOk: true, farmValue: null })).toEqual(
      {
        value: null,
        faded: true,
        pill: "작기가 시작되면 계산해요",
        basis: null,
      },
    );
    // 성공한 계산이 없음(실패 · 기록 없음)
    expect(bowlState({ ...registered, farmValue: null })).toEqual({
      value: null,
      faded: true,
      pill: "계산 값 자료 없음",
      basis: null,
    });
  });
});

describe("고정 문구 (이슈 #218 · 시안 v0.4.7)", () => {
  it("흙 12줄은 이슈 순서 그대로", () => {
    expect(SOIL_ROWS.map((r) => r.code)).toEqual([
      "sand",
      "loamy_sand",
      "sandy_loam",
      "loam",
      "silt_loam",
      "silt",
      "sandy_clay_loam",
      "clay_loam",
      "silty_clay_loam",
      "sandy_clay",
      "silty_clay",
      "clay",
    ]);
    expect(SOIL_ROWS[3].note).toBe(
      "모래·고운 흙·찰흙이 고루 섞였어요. 물 빠짐도 담는 물도 보통이에요",
    );
  });

  it("관수 방법 · 뿌리 깊이 시트 문구는 응답 문서 6절", () => {
    expect(IRRIGATION_COPY.drip).toBe("점적 호스로 뿌리 주변에 직접 공급");
    expect(IRRIGATION_COPY.sprinkler).toBe("노즐로 작물 주변에 넓게 살수");
    expect(IRRIGATION_COPY.furrow).toBe("이랑 사이 고랑을 따라 흘려 공급");
    // "1" 처럼 정수 모양인 키는 객체에서 맨 앞으로 가므로, 고르는 순서(ZR_CHOICES)로 설명을 읽는다
    expect(ZR_CHOICES.map((z) => ZR_NOTES[String(z)])).toEqual([
      "토심이 얕음 · 뿌리가 얕은 작물",
      "어린 묘목 · 밑바닥이 단단한 밭",
      "밀식 재배 · 중·소형 근권",
      "일반 토심 · 표준 근권",
      "토심이 깊고 잘 자란 작물",
      "매우 깊은 토심 · 뿌리가 깊은 다년생",
    ]);
  });
});

describe("물그릇 미리보기 (이슈 #238) — farm_bowl_lookup 값 그대로, 화면은 곱하지 않는다", () => {
  const registered = {
    registered: true,
    isCommon: false,
    soilCode: "sandy_loam",
    zrM: null as number | null,
    soilOrRootDirty: true,
    calcPending: false,
    calcOk: true,
    farmValue: { taw: 130, raw: 65 } as { taw: number; raw: number } | null,
    baseValue: null,
    lookup: { taw: 70, raw: 35 } as { taw: number; raw: number } | null,
    savedLookup: { taw: 130, raw: 65 } as { taw: number; raw: number } | null,
  };

  it("bowlKey: 작물 | 흙 | 뿌리 깊이(소수 한 자리)", () => {
    expect(bowlKey("apple", "loam", 1)).toBe("apple|loam|1.0");
    expect(bowlKey("apple", "loam", 0.8)).toBe("apple|loam|0.8");
  });

  it("바꾼 조합이 표에 있으면 흐리지 않고 표 값, 저장된 값 = 바꾸기 전 보이던 농장 값", () => {
    expect(bowlState(registered)).toEqual({
      value: { taw: 70, raw: 35 },
      faded: false,
      pill: null,
      basis: "preview",
      preview: { saved: { taw: 130, raw: 65 } },
    });
  });

  it("농장 값 = 표 값이면 같은 숫자 (croplib-dp 같은 함수)", () => {
    const s = bowlState({
      ...registered,
      farmValue: { taw: 130, raw: 65 },
      savedLookup: { taw: 130, raw: 65 },
    });
    expect(s.preview?.saved).toEqual({ taw: 130, raw: 65 });
  });

  it("바꾸기 전 그릇에 숫자가 없었으면(작기 전 등) 저장된 흙 · 뿌리의 표 값", () => {
    const s = bowlState({ ...registered, farmValue: null });
    expect(s.preview?.saved).toEqual({ taw: 130, raw: 65 });
  });

  it("표에 줄이 없으면 지금 그대로 (흐림 + 저장하면 다시 계산해요)", () => {
    expect(bowlState({ ...registered, lookup: null })).toEqual({
      value: { taw: 130, raw: 65 },
      faded: true,
      pill: "저장하면 다시 계산해요",
      basis: "farm",
    });
  });

  it("등록 전: 기본 조건 값에서 다른 흙을 고르면 표 값, 저장된 값 = 보이던 기본 조건 값", () => {
    expect(
      bowlState({
        ...registered,
        registered: false,
        farmValue: null,
        baseValue: { taw: 130, raw: 65 },
        soilOrRootDirty: false,
      }),
    ).toMatchObject({
      value: { taw: 70, raw: 35 },
      faded: false,
      basis: "preview",
      preview: { saved: { taw: 130, raw: 65 } },
    });
  });
});

describe("등록 버튼이 꺼진 까닭 — 빠진 것 (#269)", () => {
  const BLANK: FarmInput = {
    ...APPLE,
    address: "",
    bjdCode: null,
    lat: null,
    lon: null,
    stnId: "",
    cropId: "",
    seasonTypeId: null,
    areaM2: 0,
  };

  it("다 채웠으면 빠진 것이 없고, 검사도 통과한다", () => {
    expect(missingFarmItems(APPLE)).toEqual([]);
    expect(validateFarmInput(APPLE).ok).toBe(true);
  });

  it("처음 화면은 네 가지가 모두 빠졌다 (주소 · 관측 지점 · 작목·작형 · 관수 면적 순서)", () => {
    expect(missingFarmItems(BLANK).map((m) => m.label)).toEqual([
      "주소",
      "관측 지점",
      "작목·작형",
      "관수 면적",
    ]);
  });

  it("주소가 비면 안내가 '찾은 주소를 눌러 고르세요'다", () => {
    const m = missingFarmItems({ ...APPLE, address: "", stnId: "" });
    expect(m[0]).toEqual({
      key: "address",
      label: "주소",
      hint: "찾은 주소를 눌러 골라 주세요",
    });
  });

  it("빠진 칸이 있으면 검사도 통과하지 못한다(둘이 어긋나지 않는다)", () => {
    const blanks: Partial<FarmInput>[] = [
      { address: "" },
      { stnId: "" },
      { cropId: "" },
      { areaM2: 0 },
    ];
    for (const b of blanks) {
      const input = { ...APPLE, ...b };
      expect(missingFarmItems(input).length, JSON.stringify(b)).toBeGreaterThan(
        0,
      );
      expect(validateFarmInput(input).ok, JSON.stringify(b)).toBe(false);
    }
  });

  it("작물 공통은 작형이 없어도 된다 · 다른 작물은 작형이 비면 작목·작형이 빠진 것", () => {
    expect(
      missingFarmItems({ ...APPLE, cropId: "common", seasonTypeId: null }),
    ).toEqual([]);
    expect(
      missingFarmItems({ ...APPLE, seasonTypeId: null }).map((m) => m.key),
    ).toEqual(["crop"]);
  });
});

describe("가까운 관측 지점이 멀 때 경고 (#269, 안내용 · 결정 0044)", () => {
  it("기준은 30 km, 30 km 까지는 경고하지 않는다", () => {
    expect(FAR_STATION_KM).toBe(30);
    expect(stationFarWarning(4.2)).toBeNull();
    expect(stationFarWarning(30)).toBeNull();
    expect(stationFarWarning(undefined)).toBeNull();
  });

  it("30 km 를 넘으면 거리와 함께 알린다", () => {
    const text = stationFarWarning(41.6);
    expect(text).toContain(`42${NBSP}km`);
    expect(text).toContain("다를 수 있어요");
  });
});

describe("저장된 흙에서도 그릇 숫자 — 내 농장 값이 없으면 값 표 (이슈 #271-1)", () => {
  const clean = {
    registered: true,
    isCommon: true,
    soilCode: "loam",
    zrM: null as number | null,
    soilOrRootDirty: false,
    calcPending: false,
    calcOk: false,
    farmValue: null as { taw: number; raw: number } | null,
    baseValue: null,
    lookup: { taw: 65, raw: 26 } as { taw: number; raw: number } | null,
    savedLookup: { taw: 65, raw: 26 } as { taw: number; raw: number } | null,
  };

  it("작물 공통 농장(내 농장 계산 없음): 저장된 작물 · 흙 · 뿌리 깊이의 표 값, 흐리지 않고 알약 없음", () => {
    expect(bowlState(clean)).toEqual({
      value: { taw: 65, raw: 26 },
      faded: false,
      pill: null,
      basis: "table",
    });
  });

  it("계산 반영 중 · 작기 전 · 실패여도 내 농장 값이 없으면 표 값", () => {
    for (const patch of [
      { calcPending: true },
      { calcOk: true },
      { calcOk: false },
    ]) {
      expect(bowlState({ ...clean, isCommon: false, ...patch })).toMatchObject({
        value: { taw: 65, raw: 26 },
        faded: false,
        pill: null,
        basis: "table",
      });
    }
  });

  it("표에도 줄이 없으면 지금 그대로 (자료 없음)", () => {
    expect(bowlState({ ...clean, savedLookup: null, lookup: null })).toEqual({
      value: null,
      faded: true,
      pill: "계산 값 자료 없음",
      basis: null,
    });
  });

  it("내 농장 값이 있으면 지금과 같다 (표 값으로 덮지 않는다)", () => {
    expect(
      bowlState({ ...clean, farmValue: { taw: 70, raw: 28 }, calcOk: true }),
    ).toEqual({
      value: { taw: 70, raw: 28 },
      faded: false,
      pill: null,
      basis: "farm",
    });
  });

  it("반영 중인데 옛 농장 값이 남아 있으면 지금 그대로 (흐림 + 알약)", () => {
    expect(
      bowlState({
        ...clean,
        farmValue: { taw: 70, raw: 28 },
        calcPending: true,
      }),
    ).toEqual({
      value: { taw: 70, raw: 28 },
      faded: true,
      pill: "계산 반영 중",
      basis: "farm",
    });
  });

  it("흙 · 뿌리를 바꿨는데 바꾼 조합의 표 줄이 없으면 지금 그대로 (표 값으로 덮지 않는다)", () => {
    expect(
      bowlState({ ...clean, soilOrRootDirty: true, lookup: null }),
    ).toMatchObject({ faded: true, pill: "저장하면 다시 계산해요" });
  });
});

describe("저장된 값과 견주는 문구 (이슈 #271-2)", () => {
  it("적으면 「적어요」, 많으면 「많아요」, 같으면 「같아요」", () => {
    expect(compareToSavedText("양토", 65, 37.5)).toBe(
      "지금 저장된 양토(65톤)보다 27.5톤 적어요",
    );
    expect(compareToSavedText("양토", 65, 90)).toBe(
      "지금 저장된 양토(65톤)보다 25톤 많아요",
    );
    expect(compareToSavedText("양토", 65, 65)).toBe(
      "지금 저장된 양토(65톤) 그대로예요",
    );
  });

  it("이름에는 흙(과 바꾼 뿌리 깊이)이 들어간다", () => {
    expect(compareToSavedText("양토 · 뿌리 깊이 1.0 m", 130, 105)).toBe(
      "지금 저장된 양토 · 뿌리 깊이 1.0 m(130톤)보다 25톤 적어요",
    );
  });
});

describe("내 밭 면적 글자 — 고른 단위 · 정수 · 쉼표 (이슈 #271-3)", () => {
  it("㎡ 는 반올림한 정수, 평은 고른 단위로 환산한 정수", () => {
    expect(areaLabel(3300, "m2")).toBe("3,300㎡");
    expect(areaLabel(33057.85, "m2")).toBe("33,058㎡");
    expect(areaLabel(33057.85, "pyeong")).toBe("10,000평");
    expect(areaLabel(991.74, "pyeong")).toBe("300평");
  });
});

describe("면적 입력 쉼표 (이슈 #271-6) — 숫자 위치로 커서를 되돌린다", () => {
  const f = formatAreaDraft;

  it("천 단위 쉼표를 넣고 커서는 같은 숫자 뒤에 둔다", () => {
    expect(f("10000", 5)).toEqual({ text: "10,000", caret: 6 });
    expect(f("1000", 4, "100")).toEqual({ text: "1,000", caret: 5 });
    expect(f("123", 3)).toEqual({ text: "123", caret: 3 });
  });

  it("중간에 숫자를 넣으면 쉼표가 옮겨지고 커서는 넣은 숫자 뒤", () => {
    // 「1,000」 맨 앞에 2 → 「21,000」 (커서 1)
    expect(f("21,000", 1, "1,000")).toEqual({ text: "21,000", caret: 1 });
    // 「12,345」 의 12 뒤에 9 → 「129,345」 (커서 3)
    expect(f("129,345", 3, "12,345")).toEqual({ text: "129,345", caret: 3 });
    // 「12,395」 의 맨 뒤에 4 → 「123,954」 (커서 끝)
    expect(f("12,3954", 7, "12,395")).toEqual({ text: "123,954", caret: 7 });
  });

  it("소수점은 하나만, 소수 쪽에는 쉼표를 넣지 않는다", () => {
    expect(f("1234.5678", 9)).toEqual({ text: "1,234.5678", caret: 10 });
    expect(f("12.3.4", 6)).toEqual({ text: "12.34", caret: 5 });
    expect(f("0.", 2)).toEqual({ text: "0.", caret: 2 });
  });

  it("붙여넣은 글에서 숫자와 점만 남긴다", () => {
    expect(f("10,000평", 7)).toEqual({ text: "10,000", caret: 6 });
    expect(f(" 3300 ㎡", 8)).toEqual({ text: "3,300", caret: 5 });
    expect(f("", 0)).toEqual({ text: "", caret: 0 });
    expect(f("가나다", 3)).toEqual({ text: "", caret: 0 });
  });

  it("쉼표 바로 뒤에서 지우개를 눌러 쉼표만 지워지면 앞 숫자를 지운다 (쉼표가 되살아나 막히지 않게)", () => {
    // 「12,345」 의 쉼표 뒤(커서 3)에서 지우개 → 「12345」 (커서 2) → 「1,345」 (커서 1)
    expect(f("12345", 2, "12,345")).toEqual({ text: "1,345", caret: 1 });
    // 숫자를 지운 보통의 지우개는 그대로
    expect(f("12,35", 5, "12,345")).toEqual({ text: "1,235", caret: 5 });
  });
});

describe("큰 숫자의 기준 — 관수 면적 기준 / 1,000㎡ 기준 (이슈 #271-5)", () => {
  it("기기에 기억한 값: 모르거나 깨졌으면 기본 = 관수 면적 기준", () => {
    expect(BOWL_BASIS_KEY).toBe("cropmon-bowl-basis");
    expect(parseBowlBasis(null)).toBe("farm");
    expect(parseBowlBasis("farm")).toBe("farm");
    expect(parseBowlBasis("unit")).toBe("unit");
    expect(parseBowlBasis("area")).toBe("farm");
    expect(parseBowlBasis("")).toBe("farm");
  });

  it("관수 면적 기준: 이름은 「내 밭 10,000평」, 톤 = 보이는 mm × 면적 ÷ 1,000 (표시용 단위 바꾸기)", () => {
    const u = bowlUnit({
      areaM2: 33057.85,
      areaUnit: "pyeong",
      choice: "farm",
    });
    expect(u.farm).toBe(true);
    expect(u.label).toBe("내 밭 10,000평");
    expect(u.tons(104)).toBe("3,438톤");
    expect(u.tons(52)).toBe("1,719톤");
    const s = bowlUnit({ areaM2: 3300, areaUnit: "m2", choice: "farm" });
    expect(s.label).toBe("내 밭 3,300㎡");
    expect(s.tons(104)).toBe("343.2톤");
  });

  it("1,000㎡ 기준(고른 경우) · 면적을 모르는 경우(비회원 · 등록 전)는 지금처럼 1,000㎡당 톤", () => {
    for (const u of [
      bowlUnit({ areaM2: 3300, areaUnit: "m2", choice: "unit" }),
      bowlUnit({ areaM2: null, areaUnit: "m2", choice: "farm" }),
      bowlUnit({ areaM2: 0, areaUnit: "m2", choice: "farm" }),
    ]) {
      expect(u.farm).toBe(false);
      expect(u.label).toBe("1,000㎡당");
      expect(u.tons(104)).toBe(waterTons(104));
      expect(u.tons(104)).toBe("104톤");
    }
  });

  it("저장된 값과 견주는 글도 같은 면적으로: 두 숫자 · 차이가 모두 면적 기준 톤", () => {
    const u = bowlUnit({ areaM2: 3300, areaUnit: "m2", choice: "farm" });
    expect(compareToSavedText("양토", 65, 35, "지금 저장된", u.tons)).toBe(
      "지금 저장된 양토(214.5톤)보다 99톤 적어요",
    );
    expect(compareToSavedText("양토", 65, 65, "지금 저장된", u.tons)).toBe(
      "지금 저장된 양토(214.5톤) 그대로예요",
    );
  });
});
