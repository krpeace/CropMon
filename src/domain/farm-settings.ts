/**
 * 내 농장 설정의 순수 규칙 (이슈 #218, 결정 0078). 화면 · DB · 네트워크를 모른다.
 * 계산(물수지 · 최대 저장량)은 하지 않는다 — 입력 검사, 단위 바꾸기, DB 에 쓸 줄 만들기, 어떤 DB 값을 보여 줄지 고르기만 한다.
 */
import { monthDay } from "./datetime";
import { farmTotalTons, formatNumber, valueUnit, waterTons } from "./display";
import { nearestStations, type NearbyMatch, type WithCoords } from "./nearby";
import { isSoilCode, type SoilCode } from "./selection";

// ── 면적: 평 ↔ m² ─────────────────────────────────────────────

export type AreaUnit = "m2" | "pyeong";

/** 1평 = 400/121 m² (3.305785…). 저장은 늘 m² 다(DB `irrigated_area_m2`). */
export const M2_PER_PYEONG = 400 / 121;

const round = (v: number, digits: number) =>
  Math.round(v * 10 ** digits + 1e-9) / 10 ** digits;

/** 평 → 저장할 m² (소수 둘째 자리). */
export const pyeongToM2 = (pyeong: number): number =>
  round(pyeong * M2_PER_PYEONG, 2);

/** 저장한 m² 를 고른 단위의 글자로: m² 는 둘째 자리까지, 평은 첫째 자리까지 (".0" 없음, 천 단위 쉼표). */
export function areaText(m2: number, unit: AreaUnit): string {
  return unit === "m2"
    ? formatNumber(round(m2, 2))
    : formatNumber(round(m2 / M2_PER_PYEONG, 1));
}

/**
 * 「내 밭 전체 (10,000평)」의 면적 글자 (이슈 #271): 사용자가 고른 단위로 **정수 + 천 단위 쉼표**. 표시만 바꾼다 —
 * 톤 숫자는 저장된 m² 로 곱한 그대로다.
 */
export function areaLabel(m2: number, unit: AreaUnit): string {
  return unit === "m2"
    ? `${formatNumber(Math.round(m2))}㎡`
    : `${formatNumber(Math.round(m2 / M2_PER_PYEONG))}평`;
}

/**
 * 면적 입력 칸의 글자 다듬기 (이슈 #271): 숫자와 점(하나)만 남기고 정수 쪽에 천 단위 쉼표를 넣는다. 저장 값은 `parseArea` 가 쉼표를 빼고 읽는다.
 * 커서는 **쉼표를 뺀 숫자 위치**로 되돌린다(중간에 고쳐도 튀지 않게). 쉼표만 지워졌으면(지우개가 쉼표에 걸림) 그 앞 숫자를 지운다.
 * `prev` 는 바뀌기 전 글자.
 */
export function formatAreaDraft(
  next: string,
  caret: number,
  prev = "",
): { text: string; caret: number } {
  let raw = next;
  let at = Math.min(caret, next.length);
  if (
    at > 0 &&
    prev.length === next.length + 1 &&
    prev.replaceAll(",", "") === next.replaceAll(",", "")
  ) {
    raw = next.slice(0, at - 1) + next.slice(at);
    at -= 1;
  }
  let kept = "";
  let before = 0;
  let dot = false;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    const isDigit = ch >= "0" && ch <= "9";
    const isDot = ch === "." && !dot;
    if (!isDigit && !isDot) continue;
    if (isDot) dot = true;
    kept += ch;
    if (i < at) before += 1;
  }
  const [int, frac] = kept.split(".");
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const text = frac === undefined ? grouped : `${grouped}.${frac}`;
  let seen = 0;
  let pos = 0;
  while (pos < text.length && seen < before) {
    if (text[pos] !== ",") seen += 1;
    pos += 1;
  }
  return { text, caret: pos };
}

/** 면적 · 입력 숫자의 위 한도 (100 km² — 오타를 거르는 값). */
const MAX_AREA = 100_000_000;

/** 입력 칸 글자 → 숫자. 쉼표 · 앞뒤 공백 허용. 0 이하 · 숫자가 아닌 글 · 한도 초과는 null. */
export function parseArea(text: string): number | null {
  const plain = text.replaceAll(",", "").trim();
  if (!/^\d+(\.\d+)?$/.test(plain)) return null;
  const value = Number(plain);
  return value > 0 && value <= MAX_AREA ? value : null;
}

// ── 고르는 값 · 고정 문구 ─────────────────────────────────────

/** 뿌리 깊이로 고를 수 있는 값 (DB check `farms_zr_m_choice`). */
export const ZR_CHOICES = [0.3, 0.5, 0.8, 1.0, 1.2, 1.5] as const;

/** 뿌리 깊이 시트의 줄 설명 (시안 v0.4.7 `RootDepthSheet`). 키는 `String(값)`. */
export const ZR_NOTES: Readonly<Record<string, string>> = {
  "0.3": "토심이 얕음 · 뿌리가 얕은 작물",
  "0.5": "어린 묘목 · 밑바닥이 단단한 밭",
  "0.8": "밀식 재배 · 중·소형 근권",
  "1": "일반 토심 · 표준 근권",
  "1.2": "토심이 깊고 잘 자란 작물",
  "1.5": "매우 깊은 토심 · 뿌리가 깊은 다년생",
};

/** 뿌리 깊이 글자: "1.0 m". */
export const zrText = (m: number): string => `${m.toFixed(1)} m`;

/** 관수 방법 시트의 줄 설명 (응답 문서 6절 1번). 저장할 수 있는 방법도 이 세 가지다(DB 사전 `irrigation_methods` 와 같음). */
export const IRRIGATION_COPY: Readonly<Record<string, string>> = {
  drip: "점적 호스로 뿌리 주변에 직접 공급",
  sprinkler: "노즐로 작물 주변에 넓게 살수",
  furrow: "이랑 사이 고랑을 따라 흘려 공급",
};

export const IRRIGATION_FOOTNOTE =
  "관수 효율은 공급량 중 실제 뿌리에 도달하는 비율입니다. 효율이 낮을수록 필요한 관수량이 늘어납니다.";

/** 도랑관수를 골랐을 때 칸 아래 안내. */
export const FURROW_HINT =
  "도랑관수는 물이 많이 새서 권장 관수량이 크게 나와요";

export const SOIL_SHEET_GUIDE =
  "모르면 양토로 두세요. 담는 물 = 작물이 꺼내 쓸 수 있는 물이에요.";

export const SOIL_UNKNOWN_LABEL = "잘 모르겠어요 · 양토로 계산";

/** 흙의 종류 시트 12줄 (이슈 #218 — 시안 순서, 바꾸지 않는다). 이름은 DB `soil_types.name_ko`. */
export const SOIL_ROWS: readonly { code: SoilCode; note: string }[] = [
  {
    code: "sand",
    note: "거의 모래예요. 물이 아주 빨리 빠지고 담는 물이 가장 적어요",
  },
  {
    code: "loamy_sand",
    note: "모래가 많아요. 물이 빨리 빠지고 담는 물이 적어요",
  },
  {
    code: "sandy_loam",
    note: "모래가 섞인 흙이에요. 물이 잘 빠지고 담는 물은 조금 적어요",
  },
  {
    code: "loam",
    note: "모래·고운 흙·찰흙이 고루 섞였어요. 물 빠짐도 담는 물도 보통이에요",
  },
  {
    code: "silt_loam",
    note: "밀가루처럼 고운 흙이 많아요. 물을 넉넉히 담고 빠짐은 보통이에요",
  },
  {
    code: "silt",
    note: "아주 고운 흙이에요. 물을 가장 많이 담지만 겉이 잘 굳고 빠짐이 느린 편이에요",
  },
  {
    code: "sandy_clay_loam",
    note: "모래와 찰흙이 섞였어요. 물 빠짐은 보통, 담는 물은 적어요",
  },
  {
    code: "clay_loam",
    note: "찰흙이 꽤 섞였어요. 물을 넉넉히 담고 빠짐은 느린 편이에요",
  },
  {
    code: "silty_clay_loam",
    note: "고운 흙과 찰흙이 많아요. 물 빠짐이 느리고 담는 물은 보통이에요",
  },
  {
    code: "sandy_clay",
    note: "찰흙에 모래가 섞였어요. 물 빠짐이 느리고 담는 물은 조금 적어요",
  },
  {
    code: "silty_clay",
    note: "고운 흙과 찰흙이 대부분이에요. 물이 아주 느리게 빠지고 담는 물은 보통이에요",
  },
  {
    code: "clay",
    note: "찰흙이 대부분이에요. 물이 가장 느리게 빠져 비 온 뒤 오래 질고, 담는 물은 넉넉해요",
  },
];

// ── 입력 ──────────────────────────────────────────────────────

export type SoilSource = "default" | "user" | "heuktoram";

/** 화면이 고른 농장 설정 한 벌. 저장 요청의 몸통이기도 하다. */
export type FarmInput = {
  name: string;
  address: string;
  bjdCode: string | null;
  lat: number | null;
  lon: number | null;
  stnId: string;
  cropId: string;
  seasonTypeId: string | null;
  areaM2: number;
  areaUnit: AreaUnit;
  soilCode: string;
  soilSource: SoilSource;
  irrigationMethod: string;
  zrM: number | null;
};

export const DEFAULT_FARM_NAME = "내 농장";
export const ADDRESS_MAX = 200;
const NAME_MAX = 100;

const FIELDS: readonly (keyof FarmInput)[] = [
  "name",
  "address",
  "bjdCode",
  "lat",
  "lon",
  "stnId",
  "cropId",
  "seasonTypeId",
  "areaM2",
  "areaUnit",
  "soilCode",
  "soilSource",
  "irrigationMethod",
  "zrM",
];

const isText = (v: unknown, max: number): v is string =>
  typeof v === "string" && v.trim().length > 0 && v.trim().length <= max;
const isId = (v: unknown): v is string =>
  typeof v === "string" && /^[A-Za-z0-9_-]{1,60}$/.test(v);
const inRange = (v: unknown, limit: number) =>
  v === null || (typeof v === "number" && Math.abs(v) <= limit);

export type Validated =
  { ok: true; value: FarmInput } | { ok: false; field: string };

/**
 * 저장 요청 검사. 하나라도 틀리면 그 칸 이름을 돌려주고 아무것도 쓰지 않는다. 모르는 칸이 있어도 거절한다.
 * 작형이 농장에서 열려 있는지(`farm_open`) · 지점이 운영 중인지는 부르는 쪽이 사전으로, 마지막은 DB 가 검사한다.
 */
export function validateFarmInput(body: unknown): Validated {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, field: "body" };
  }
  const o = body as Record<string, unknown>;
  const unknown = Object.keys(o).find(
    (k) => !(FIELDS as readonly string[]).includes(k),
  );
  if (unknown) return { ok: false, field: unknown };

  const name = typeof o.name === "string" ? o.name.trim() : null;
  const common = o.cropId === "common";
  const checks: [keyof FarmInput, boolean][] = [
    ["name", name !== null && name.length <= NAME_MAX],
    ["address", isText(o.address, ADDRESS_MAX)],
    [
      "bjdCode",
      o.bjdCode === null ||
        (typeof o.bjdCode === "string" && /^\d{10}$/.test(o.bjdCode)),
    ],
    ["lat", inRange(o.lat, 90)],
    ["lon", inRange(o.lon, 180)],
    ["stnId", typeof o.stnId === "string" && /^\d{2,4}$/.test(o.stnId)],
    ["cropId", isId(o.cropId)],
    ["seasonTypeId", common ? o.seasonTypeId === null : isId(o.seasonTypeId)],
    [
      "areaM2",
      typeof o.areaM2 === "number" && o.areaM2 > 0 && o.areaM2 <= MAX_AREA,
    ],
    ["areaUnit", o.areaUnit === "m2" || o.areaUnit === "pyeong"],
    ["soilCode", typeof o.soilCode === "string" && isSoilCode(o.soilCode)],
    [
      "soilSource",
      o.soilSource === "user" ||
        o.soilSource === "heuktoram" ||
        (o.soilSource === "default" && o.soilCode === "loam"),
    ],
    [
      "irrigationMethod",
      typeof o.irrigationMethod === "string" &&
        Object.hasOwn(IRRIGATION_COPY, o.irrigationMethod),
    ],
    [
      "zrM",
      o.zrM === null ||
        (!common && (ZR_CHOICES as readonly unknown[]).includes(o.zrM)),
    ],
  ];
  const bad = checks.find(([, ok]) => !ok);
  if (bad) return { ok: false, field: bad[0] };

  const value = o as unknown as FarmInput;
  return {
    ok: true,
    value: {
      ...value,
      name: name || DEFAULT_FARM_NAME,
      address: value.address.trim(),
    },
  };
}

// ── DB 에 쓸 줄 ───────────────────────────────────────────────

export type FarmRow = Record<string, string | number | null>;

/** 고른 작형의 사전 값 중 저장에 필요한 것. 작물 공통은 `startMmdd: null`. */
export type SeasonDefaults = { startMmdd: string | null };

function plainColumns(i: FarmInput): FarmRow {
  return {
    name: i.name,
    address: i.address,
    bjd_code: i.bjdCode,
    lat: i.lat,
    lon: i.lon,
    stn_id: i.stnId,
    soil_code: i.soilCode,
    soil_source: i.soilSource,
    irrigated_area_m2: i.areaM2,
    area_input_unit: i.areaUnit,
    irrigation_method: i.irrigationMethod,
  };
}

/**
 * 작물 칸. 작기 시작일은 **작형 기본값을 함께 쓴다** — 비워 두면 DB 가 "미정 = 1월 1일"로 작기를 만든다.
 * 재배 방식 · 끝 날짜는 비운다(작목 · 작형을 새로 고를 때만 이 칸들을 보낸다 → 작형이 그대로면 F2 가 고른 값이 남는다).
 */
function cropColumns(i: FarmInput, season: SeasonDefaults): FarmRow {
  const start = i.cropId === "common" ? null : season.startMmdd;
  return {
    crop_id: i.cropId,
    season_type_id: i.seasonTypeId,
    kc_set_id: null,
    season_start_mmdd: start,
    season_start_source: start === null ? null : "default",
    season_end_mmdd: null,
  };
}

/** 새 농장 한 줄. `user_id` 는 DB 기본값(`auth.uid()`)이 채운다. */
export function buildInsert(i: FarmInput, season: SeasonDefaults): FarmRow {
  return { ...plainColumns(i), ...cropColumns(i, season), zr_m: i.zrM };
}

/**
 * 고치기에 쓸 줄들(차례대로). 바뀐 칸만 보낸다. 바뀐 것이 없으면 빈 목록.
 * **작목 · 작형이 바뀌면 DB 가 뿌리 깊이 · 단계 일수를 지운다(같은 저장에 보낸 새 값도, 결정 0076-7)** —
 * 그래서 뿌리 깊이는 두 번째 고치기로 따로 보낸다.
 */
export function buildUpdates(
  saved: FarmInput,
  next: FarmInput,
  season: SeasonDefaults,
): FarmRow[] {
  const before = plainColumns(saved);
  const changed: FarmRow = Object.fromEntries(
    Object.entries(plainColumns(next)).filter(([k, v]) => before[k] !== v),
  );
  const cropChanged =
    saved.cropId !== next.cropId || saved.seasonTypeId !== next.seasonTypeId;
  if (!cropChanged) {
    if (saved.zrM !== next.zrM) changed.zr_m = next.zrM;
    return Object.keys(changed).length > 0 ? [changed] : [];
  }
  const first = { ...changed, ...cropColumns(next, season) };
  return next.zrM === null ? [first] : [first, { zr_m: next.zrM }];
}

// ── 가까운 지점 ───────────────────────────────────────────────

/** 농장 계산이 되는(운영 중인) 지점을 가까운 순으로. 안내용 정렬이며 농업 계산이 아니다(결정 0044). */
export function nearestFarmStations<
  T extends WithCoords & { isActive: boolean },
>(lat: number, lon: number, stations: readonly T[]): NearbyMatch<T>[] {
  const active = stations.filter((s) => s.isActive);
  const origin = { id: -1, lat, lon } as T;
  return nearestStations<T>(origin, active, active.length);
}

/** "4.2 km" · "12 km" (숫자와 단위는 줄바꿈 금지 공백). */
export const distanceText = (km: number): string =>
  valueUnit(km < 10 ? km.toFixed(1) : String(Math.round(km)), "km");

/**
 * 가장 가까운 관측 지점이 이보다 멀면 경고한다(안내용 시작값, 이슈 #269). 농업 계산이 아니다(결정 0044).
 * 지점은 거리 제한 없이 운영 지점 중 가장 가까운 곳을 항상 고른다 — 멀 때 사용자가 알도록 보여 줄 뿐이다.
 */
export const FAR_STATION_KM = 30;

/** 먼 지점 경고 문구. 기준 이하이거나 거리를 모르면 null. */
export function stationFarWarning(km: number | undefined): string | null {
  if (km === undefined || km <= FAR_STATION_KM) return null;
  return `가장 가까운 관측 지점이 ${distanceText(km)} 떨어져 있어요. 내 밭 날씨와 다를 수 있어요.`;
}

export type MissingItem = {
  key: "address" | "station" | "crop" | "area";
  label: string;
  /** 어떻게 채우는지 한 줄. */
  hint: string;
};

/**
 * 「농장 등록」이 꺼져 있는 까닭 — 아직 비어 있는 필수 칸을 화면 순서대로 (이슈 #269).
 * `validateFarmInput` 과 어긋나지 않게 같은 기준(주소 · 지점 · 작목(+작형) · 면적)을 본다.
 */
export function missingFarmItems(
  input: Pick<
    FarmInput,
    "address" | "stnId" | "cropId" | "seasonTypeId" | "areaM2"
  >,
): MissingItem[] {
  const missing: MissingItem[] = [];
  if (input.address.trim() === "") {
    missing.push({
      key: "address",
      label: "주소",
      hint: "찾은 주소를 눌러 골라 주세요",
    });
  }
  if (input.stnId === "") {
    missing.push({
      key: "station",
      label: "관측 지점",
      hint: "주소를 고르면 가까운 곳이 자동으로 정해져요",
    });
  }
  if (
    input.cropId === "" ||
    (input.cropId !== "common" && input.seasonTypeId === null)
  ) {
    missing.push({
      key: "crop",
      label: "작목·작형",
      hint: "목록에서 골라 주세요",
    });
  }
  if (!(input.areaM2 > 0)) {
    missing.push({
      key: "area",
      label: "관수 면적",
      hint: "숫자를 적어 주세요",
    });
  }
  return missing;
}

// ── 흙과 뿌리 물그릇 ──────────────────────────────────────────

export type TawRaw = { taw: number; raw: number };

export type Bowl = {
  /** 보여 줄 DB 값(mm). 없으면 숫자 없이 알약만. */
  value: TawRaw | null;
  /** 흐리게(22%). */
  faded: boolean;
  pill: string | null;
  /** 숫자의 출처: 내 농장 계산 결과 · 기본 계산 조건 · 저장 전 미리보기(물그릇 값 표, #238) · 저장된 조합의 값 표(내 농장 값이 없을 때, #271). */
  basis: "farm" | "base" | "preview" | "table" | null;
  /** 저장 전 미리보기일 때만: 바꾸기 전에 보이던 숫자(없으면 저장된 흙 · 뿌리의 표 값). */
  preview?: { saved: TawRaw | null };
};

/** 물그릇 값 표(`farm_bowl_lookup`)의 열쇠: 작물 | 흙 | 뿌리 깊이(소수 한 자리). */
export const bowlKey = (cropId: string, soilCode: string, zrM: number) =>
  `${cropId}|${soilCode}|${zrM.toFixed(1)}`;

export const PILL_RECALC = "저장하면 다시 계산해요";
export const PILL_FIRST = "저장하면 계산해요";
/** 알약은 두 줄이다 (이슈 #230). */
/** 흙과 뿌리 알약. 걸리는 시간 · 진행은 저장 바 · 결과 열의 진행 부품이 그린다(#239 — 진행 표시는 화면에 하나). */
export const PILL_PENDING = "계산 반영 중";
/** 계산은 성공했는데 내 농장 줄이 없다 = 작기 전(작기 줄 안에서만 계산한다). */
export const PILL_OFFSEASON = "작기가 시작되면 계산해요";
/** 성공한 계산이 없다(실패 · 기록 없음). */
export const PILL_NO_DATA = "계산 값 자료 없음";

/**
 * 바꾼 값과 저장된 값을 견주는 한 줄 (이슈 #271): 「지금 저장된 양토(65톤)보다 27.5톤 적어요」. `name` 은 저장된 흙(뿌리 깊이만 바꿨으면
 * 뿌리 깊이를 덧붙인 것). 등록 전에는 `lead` 가 「기본 조건」. 숫자는 DB · 표 값 그대로이고 차이만 뺀다.
 */
export function compareToSavedText(
  name: string,
  savedTaw: number,
  taw: number,
  lead = "지금 저장된",
  /** mm → 톤 글자. 기본은 1,000㎡당(`waterTons`), 관수 면적 기준이면 `bowlUnit().tons`. */
  tons: (mm: number) => string = waterTons,
): string {
  const head = `${lead} ${name}(${tons(savedTaw)})`;
  const diff = taw - savedTaw;
  if (Math.round(diff * 10) === 0) return `${head} 그대로예요`;
  return `${head}보다 ${tons(Math.abs(diff))} ${diff < 0 ? "적어요" : "많아요"}`;
}

// ── 큰 숫자의 기준 (이슈 #271, 대표님 결정 12/2) ──────────────────────

/** 흙과 뿌리 카드의 큰 숫자 기준: 관수 면적(`farm`, 회원의 기본) · 1,000㎡당(`unit`). 이 기기에만 기억한다. */
export type BowlBasis = "farm" | "unit";
export const BOWL_BASIS_KEY = "cropmon-bowl-basis";

/** 기억한 값 → 기준. 없거나 모르는 값이면 관수 면적 기준. */
export const parseBowlBasis = (value: string | null): BowlBasis =>
  value === "unit" ? "unit" : "farm";

/**
 * 카드의 물 양을 어느 기준의 톤으로 보일지 (이름 글자 · mm → 톤). **새 계산이 아니다** — 보이는 mm(= 1,000㎡당 톤)에
 * 저장한 면적을 곱해 톤으로 바꾸는 표시일 뿐이다(`farmTotalTons`). 면적을 모르면(비회원 · 등록 전) 고른 기준과 상관없이 1,000㎡당.
 */
export function bowlUnit(i: {
  areaM2: number | null;
  areaUnit: AreaUnit;
  choice: BowlBasis;
}): { farm: boolean; label: string; tons: (mm: number) => string } {
  const area = i.areaM2;
  if (i.choice === "farm" && area !== null && area > 0) {
    return {
      farm: true,
      label: `내 밭 ${areaLabel(area, i.areaUnit)}`,
      tons: (mm) => farmTotalTons(mm, area) ?? waterTons(mm),
    };
  }
  return { farm: false, label: "1,000㎡당", tons: waterTons };
}

/** 물그릇 숫자가 언제 계산된 값인지 (프로젝트 규칙 6). `date` 는 한국 날짜 "YYYY-MM-DD". */
export const calcDateText = (date: string | null | undefined): string =>
  date ? `${monthDay(date)} 계산이에요` : "계산 날짜 자료 없음";

/**
 * 물그릇에 무엇을 보일지 고른다. **새 숫자를 만들지 않는다** — DB 값 그대로이거나, 흐리게 하거나, 숫자가 없다.
 * 등록 뒤에 내 농장 줄이 없으면 기본 조건 값으로 채우지 않는다(내 흙 · 뿌리와 다를 수 있어서).
 */
export function bowlState(i: {
  registered: boolean;
  isCommon: boolean;
  soilCode: string;
  zrM: number | null;
  /** 흙 · 뿌리 깊이 · 지점 · 작형을 바꾸고 아직 저장하지 않았다. */
  soilOrRootDirty: boolean;
  calcPending: boolean;
  /** 마지막 계산이 성공했다(`result = 'ok'`). */
  calcOk: boolean;
  farmValue: TawRaw | null;
  baseValue: TawRaw | null;
  /** 지금 고른 작물 · 흙 · 뿌리 깊이의 표 값 (#238). 줄이 없거나 못 읽으면 null. */
  lookup?: TawRaw | null;
  /** 저장된 작물 · 흙 · 뿌리 깊이의 표 값. */
  savedLookup?: TawRaw | null;
}): Bowl {
  const basis = i.registered ? "farm" : "base";
  const value = i.registered ? i.farmValue : i.isCommon ? null : i.baseValue;
  // 저장 전 미리보기 (#238): 바꾼 조합의 줄이 표에 있으면 그 값 그대로 — 새 숫자를 만들지 않는다
  const isDefaultInput = i.soilCode === "loam" && i.zrM === null;
  const changed = i.registered ? i.soilOrRootDirty : !isDefaultInput;
  if (changed && i.lookup) {
    return {
      value: i.lookup,
      faded: false,
      pill: null,
      basis: "preview",
      preview: { saved: value ?? i.savedLookup ?? null },
    };
  }
  const show = (faded: boolean, pill: string | null): Bowl => ({
    value,
    faded,
    pill,
    basis: value ? basis : null,
  });
  if (!i.registered) {
    if (!value) return show(true, PILL_FIRST);
    const isDefault = i.soilCode === "loam" && i.zrM === null;
    return isDefault ? show(false, null) : show(true, PILL_RECALC);
  }
  if (i.soilOrRootDirty) return show(true, PILL_RECALC);
  // 내 농장 값이 없으면(작물 공통은 내 농장 계산을 하지 않는다 · 방금 등록 · 작기 전 · 실패) 저장된 작물 · 흙 · 뿌리 깊이의
  // 값 표 값을 그대로 보인다 — 새 숫자를 만들지 않는다 (이슈 #271)
  if (!value && i.savedLookup) {
    return { value: i.savedLookup, faded: false, pill: null, basis: "table" };
  }
  if (i.calcPending) return show(true, PILL_PENDING);
  if (!value) return show(true, i.calcOk ? PILL_OFFSEASON : PILL_NO_DATA);
  return show(false, null);
}
