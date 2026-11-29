/**
 * "내 농장 맥락"의 순수 규칙 (이슈 #220, 결정 0080). 화면 · DB · 네트워크를 모른다.
 * 하는 일은 농장 값 → 화면 위 선택값 옮기기, 선택값 비교, 주소 줄임, **날짜 비교 · 날짜 더하기**로 지금 단계 고르기뿐이다.
 * 물 계수나 다른 값은 셈하지 않는다.
 */
import { seasonDates, type StageDays } from "./crop-settings";
import { monthDay } from "./datetime";
import { MENU_DEFS, MENU_IDS } from "./menus";
import {
  CROP_LABEL,
  DEFAULT_SOIL,
  isSoilCode,
  withSelection,
  type Crop,
  type Selection,
} from "./selection";
import { CROP_DB_ID } from "./water-outlook";

/** 화면에 쓰는 내 농장 값만 담는다 (`GET /auth/farm`). 좌표 · 면적 · 주소 원문은 넣지 않는다. */
export type FarmContext = {
  /** 내 농장을 보는 주소 값. 재배 방식은 작물 기본이 아닐 때만 `kc`. */
  selection: Selection;
  /** 이 작물의 기본 재배 방식 번호 — 주소의 `kc` 가 없는 것과 같은 뜻. 모르면 null. */
  defaultKc: number | null;
  /** 줄인 주소. 보일 것이 없으면 빈 글. */
  addressShort: string;
  /** "지금 {단계} · ○월 ○일 시작" · "휴면기 · 다음 작기 ○월 ○일". 작물 공통이거나 모르면 null. */
  statusText: string | null;
};

type FarmChoice = {
  cropId: string;
  stnId: string;
  soilCode: string;
  /** 농장이 고른 재배 방식 번호. null = 작물 기본. */
  kcSetNo: number | null;
  defaultKc: number | null;
};

/** 농장 → 선택값. 화면에 없는 작목(포도)이나 운영하지 않는 지점이면 null = 기본값을 바꾸지 않는다. */
export function farmSelection(
  farm: FarmChoice,
  activeStationIds: readonly number[],
): Selection | null {
  const crop = (Object.keys(CROP_DB_ID) as Crop[]).find(
    (c) => CROP_DB_ID[c] === farm.cropId,
  );
  const stationId = Number(farm.stnId);
  if (!crop || !activeStationIds.includes(stationId)) return null;
  if (crop === "common") {
    return {
      stationId,
      crop,
      soil: isSoilCode(farm.soilCode) ? farm.soilCode : DEFAULT_SOIL,
    };
  }
  const own = farm.kcSetNo !== null && farm.kcSetNo !== farm.defaultKc;
  return { stationId, crop, ...(own ? { kc: farm.kcSetNo as number } : {}) };
}

const SELECTION_KEYS = ["st", "crop", "kc", "soil"] as const;

type Query = URLSearchParams | Record<string, string | string[] | undefined>;

/** 주소에 지역 · 작물 값이 있는가. 있으면 그쪽이 이긴다(지역 보기). */
export function hasSelectionQuery(query: Query): boolean {
  return SELECTION_KEYS.some((key) =>
    query instanceof URLSearchParams
      ? query.has(key)
      : query[key] !== undefined,
  );
}

/** 내 농장 값을 기본으로 잡는 화면 = 메뉴 화면. 설정 · 계정 · 더보기 화면의 주소는 바꾸지 않는다. */
const FARM_DEFAULT_PATHS: readonly string[] = MENU_IDS.map(
  (id) => MENU_DEFS[id].href,
);

export const isFarmDefaultPath = (pathname: string): boolean =>
  FARM_DEFAULT_PATHS.includes(pathname);

/** 지금 화면을 내 농장 값이 붙은 주소로. 주소에 있던 다른 값은 남긴다. */
export function farmDefaultHref(
  pathname: string,
  params: URLSearchParams,
  selection: Selection,
): string {
  const rest = params.toString();
  const href = withSelection(pathname, selection);
  return rest ? `${href}&${rest}` : href;
}

/** 지점 · 작물 · 재배 방식(작물 공통이면 토성)이 모두 농장과 같은가. */
export function isFarmView(
  selection: Selection | null,
  farm: FarmContext | null,
): boolean {
  if (!selection || !farm) return false;
  const mine = farm.selection;
  if (selection.stationId !== mine.stationId || selection.crop !== mine.crop) {
    return false;
  }
  if (mine.crop === "common") {
    return (selection.soil ?? DEFAULT_SOIL) === (mine.soil ?? DEFAULT_SOIL);
  }
  return (selection.kc ?? farm.defaultKc) === (mine.kc ?? farm.defaultKc);
}

const PROVINCE =
  /^(.+(특별자치도|특별자치시|특별시|광역시|도)|서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)$/;
const CITY = /(시|군|구)$/;
/** "산" 뒤의 번지, 번지, 동 · 호수처럼 숫자로 시작하는 낱말. "종로1가"처럼 글자로 시작하면 남는다. */
const LOT_NUMBER = /^\d/;

/**
 * 시 · 도와 시 · 군 · 구를 뺀 앞 두 낱말. **번지는 보이지 않는다** (이슈 #220 승인 5).
 * 남는 낱말이 없으면 빈 글 — 화면은 주소 칸을 뺀다.
 */
export function shortAddress(address: string): string {
  let words = address
    .replace(/\([^)]*\)?/g, " ")
    .split(/[\s,]+/)
    .filter(Boolean);
  if (words.length && PROVINCE.test(words[0])) words = words.slice(1);
  while (words.length && CITY.test(words[0])) words = words.slice(1);
  return words
    .filter((w) => w !== "산" && !LOT_NUMBER.test(w))
    .map((w) => w.replace(/(?<=[가-힣])\d+(-\d+)?(번지)?$/, ""))
    .slice(0, 2)
    .join(" ");
}

/** 시트 맨 위 줄의 보조 글: "사과 · 춘천 101 · 신북읍 천전길". */
export function farmRowText(farm: FarmContext, stationName: string): string {
  return [
    CROP_LABEL[farm.selection.crop],
    `${stationName} ${farm.selection.stationId}`,
    farm.addressShort,
  ]
    .filter(Boolean)
    .join(" · ");
}

type StatusInput = {
  today: string;
  /** 지금 작기 줄(끝이 오늘 이후인 것 가운데 시작이 가장 이른 줄). */
  season: { seasonId: string; start: string; end: string } | null;
  /** `farm_calc_status` 의 단계 경계 날짜. */
  curve: {
    pending: boolean;
    seasonId: string | null;
    dev: string | null;
    midStart: string | null;
    late: string | null;
  } | null;
  /** 농장 단계 일수, 없으면 작형 기본. */
  days: StageDays | null;
  /** `crop_seasons.stage_labels` 넷. */
  labels: readonly string[];
};

/** 네 단계의 시작 날짜. DB 경계는 지금 작기 줄의 것이고 계산 반영 중이 아닐 때만 쓴다(결정 0079 와 같음). */
function stageStarts({
  season,
  curve,
  days,
}: StatusInput & { season: NonNullable<StatusInput["season"]> }) {
  if (
    curve &&
    !curve.pending &&
    curve.seasonId === season.seasonId &&
    curve.dev &&
    curve.midStart &&
    curve.late
  ) {
    return [season.start, curve.dev, curve.midStart, curve.late];
  }
  return days ? seasonDates(season.start, days).stageStarts : null;
}

/** 그날의 생육 단계 이름 (이슈 #221 계산 카드). 작기 밖이거나 모르면 null. 날짜 비교 · 더하기만. */
export function stageNameOn(input: StatusInput): string | null {
  const { today: date, season, labels } = input;
  if (!season || date < season.start || date > season.end) return null;
  const starts = stageStarts({ ...input, season });
  if (!starts || labels.length !== starts.length) return null;
  return labels[starts.findLastIndex((start) => start <= date)] || null;
}

export function farmStatusLine(input: StatusInput): string | null {
  const { today, season, labels } = input;
  if (!season || today > season.end) return null;
  if (today < season.start) {
    return `휴면기 · 다음 작기 ${monthDay(season.start)}`;
  }
  const starts = stageStarts({ ...input, season });
  if (!starts) return null;
  const stage = starts.findLastIndex((start) => start <= today);
  const name = labels[stage];
  return name && labels.length === starts.length
    ? `지금 ${name} · ${monthDay(starts[stage])} 시작`
    : null;
}
