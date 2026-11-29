import { WATER_BASIS } from "@/domain/display";
import { koreanClock } from "@/domain/datetime";
import {
  buildRegionSections,
  CROP_LABEL,
  type Crop,
  DEFAULT_SOIL,
  type RegionSectionsResult,
  type SoilCode,
} from "@/domain/selection";
import type { SoilWaterStatus } from "@/domain/soil-water";
import type { WaterStatus } from "@/domain/water-status";
import { STATIONS } from "@/infra/stations";
import { MOCK_META } from "@/mocks/meta";
import type { AnyWaterStatus } from "./station-status";

/**
 * 공통 틀(헤더·쪽 제목·자료 상자)에 필요한 값을 화면용으로 정리한다.
 * 지점 판정·관측 시각은 DB 값을 받아 쓰고(station-status.ts), 내 농장 미리보기는 아직 src/mocks 예시 값이다.
 */

export type PageKey =
  | "home"
  | "water"
  | "temperature"
  | "sunlight"
  | "soil"
  | "market"
  | "outlook"
  | "farminfo"
  | "pest"
  | "diary"
  | "my-farm";

/** "준비 중" 본문(ComingSoon)을 쓰는 쪽. */
export type ComingSoonPage =
  "soil" | "market" | "outlook" | "farminfo" | "pest" | "diary";

export type Station = {
  id: number;
  name: string;
  sido?: string;
  isRepresentative?: boolean;
  measuresSunlight: boolean;
  sunlightMeasured?: boolean | null;
};
/** status 가 null 이면 "자료 없음". */
export type StationChip = Station & { status: AnyWaterStatus | null };

export type PickerStation = StationChip & {
  sido: string;
  isRepresentative: boolean;
  isActive: boolean;
};

/** 자료·발표·갱신 세 줄과, 쪽 제목 옆 짧은 표시. */
export type PageMeta = {
  source: string;
  issue: string;
  updated: string;
  short: string;
  /** 자료 상자의 "단위" 줄 (물 양이 있는 화면만, 이슈 #217). */
  units?: string[];
};

const NO_DATA = "자료 없음";

const REP_STATIONS = STATIONS.filter((s) => s.isRepresentative);
const ACTIVE_STATIONS = STATIONS.filter((s) => s.isActive);

/** 대표 지점 10곳 번호 (자동 전환·기본 지점). */
export const STATION_IDS: readonly number[] = REP_STATIONS.map((s) => s.id);

/** 주소창 ?st= 읽기에 쓰는 전체 지점 사전 (105곳, 운영 여부는 parseSelection 이 거른다). */
export const STATION_ENTRIES = STATIONS;

function toStation(s: (typeof STATIONS)[number]): Station {
  return {
    id: s.id,
    name: s.name,
    sido: s.sido,
    isRepresentative: s.isRepresentative,
    measuresSunlight: s.measuresSunlight === true,
    sunlightMeasured: s.measuresSunlight,
  };
}

/** 운영 중인 지점(isActive=true, 97곳)에서 번호로 찾는다. 없거나 폐지 지점이면 null. */
export function getStation(id: number): Station | null {
  const found = ACTIVE_STATIONS.find((s) => s.id === id);
  return found ? toStation(found) : null;
}

/**
 * 폐지·휴지 지점(isActive=false인 8곳) 안내 문구 (결정 0037).
 * from 값이 지점 사전에 있고 isActive: false인 8곳일 때만 사전에서 이름을 가져와 표시한다.
 * 그 외의 값(사전에 없거나, 운영 지점이거나, 숫자가 아닌 경우)은 null 을 돌려준다.
 */
export function inactiveStationNotice(
  from: string | number | null | undefined,
): string | null {
  if (from == null) return null;
  const id = typeof from === "number" ? from : Number(from);
  if (!Number.isInteger(id)) return null;
  const found = STATIONS.find((s) => s.id === id && !s.isActive);
  if (!found) return null;
  return `${found.name}(${found.id})은 관측이 중단된 지점이라 기본 지점을 보여 드려요`;
}

type Statuses = {
  apple: Partial<Record<number, WaterStatus | null>>;
  cabbage: Partial<Record<number, WaterStatus | null>>;
  soil?: Partial<
    Record<SoilCode, Partial<Record<number, SoilWaterStatus | null>>>
  >;
};

function statusAt(
  crop: Crop,
  statuses: Statuses | null,
  stationId: number,
  soil: SoilCode = DEFAULT_SOIL,
): AnyWaterStatus | null {
  if (!statuses) return null;
  if (crop === "common") return statuses.soil?.[soil]?.[stationId] ?? null;
  return statuses[crop][stationId] ?? null;
}

/** 대표 10곳 지역 칩 목록. 점 색은 고른 작물의 오늘 물 판정(DB). 판정을 아직 모르면 null. */
export function listStationChips(
  crop: Crop,
  statuses: Statuses | null,
  soil: SoilCode = DEFAULT_SOIL,
): StationChip[] {
  return REP_STATIONS.map((s) => ({
    ...toStation(s),
    status: statusAt(crop, statuses, s.id, soil),
  }));
}

/**
 * 지역 고르기(팝오버·시트) 목록.
 * 서버에서 받은 105곳 사전 중 운영 중인 97곳을 쓰고, 배지는 DB 판정만 붙인다(없으면 null = "자료 없음").
 */
export function listRegionPicker(
  crop: Crop,
  statuses: Statuses | null,
  query = "",
  soil: SoilCode = DEFAULT_SOIL,
): RegionSectionsResult<PickerStation> {
  const withStatus: PickerStation[] = STATIONS.map((s) => ({
    ...toStation(s),
    sido: s.sido,
    isRepresentative: s.isRepresentative,
    isActive: s.isActive,
    status: statusAt(crop, statuses, s.id, soil),
  }));
  return buildRegionSections(withStatus, query);
}

/**
 * 온도·햇빛 자료를 마지막으로 계산해 올린 시각(heat_series_daily·sun_series_daily 의 updated_at, 계약 v1.8)과
 * 마지막 관측일. 관측일을 모르면 date 는 null.
 */
export type Calculated = { date: string | null; updatedAt: string } | null;

/** 마지막 계산 시각: "10월 25일 09:20 (10월 24일까지 관측)". */
function calculatedTimes(calculated: Calculated) {
  const c = koreanClock(calculated?.updatedAt);
  if (!calculated || !c) return { updated: NO_DATA, short: NO_DATA };
  const at = `${c.month}월 ${c.day}일 ${c.hour}:${c.minute}`;
  if (!calculated.date) return { updated: at, short: `${at} 갱신` };
  const [, m, d] = calculated.date.split("-").map(Number);
  return { updated: `${at} (${m}월 ${d}일까지 관측)`, short: `${at} 갱신` };
}

function asos(station: Station) {
  return `기상청 ASOS ${station.name}(${station.id})`;
}

function updatedShort(updated: string) {
  return `${updated} 갱신`;
}

export function getPageMeta(
  // 물 화면은 DB 값으로 따로 만든다 (src/services/water.ts)
  page: Exclude<PageKey, "home" | "water">,
  station: Station,
  /** 그 지점 온도·햇빛 자료의 마지막 계산 시각 (heat_series_daily·sun_series_daily). 모르면 null. */
  calculated: Calculated = null,
  /**
   * 햇빛 화면 전용: sun_series_daily 에 이 지점 일사 계열 줄이 있는가 (DB 기준, 결정 0035).
   * 사전(`measuresSunlight`)은 쓰지 않는다. 읽기에 실패했을 때는 줄이 있는 것으로 둔다.
   */
  measured = true,
): PageMeta {
  const { forecastIssue, updated } = MOCK_META;
  switch (page) {
    case "temperature":
      return {
        source: `${asos(station)} 일 관측`,
        issue: "해당 없음 (관측 자료)",
        ...calculatedTimes(calculated),
      };
    case "sunlight":
      if (!measured) {
        return {
          source: `${asos(station)} 일사 관측 · ${NO_DATA}`,
          issue: NO_DATA,
          updated: NO_DATA,
          short: NO_DATA,
        };
      }
      return {
        source: `${asos(station)} 일사 관측`,
        issue: "해당 없음 (관측 자료)",
        ...calculatedTimes(calculated),
      };
    case "soil":
      return noData("농촌진흥청 흙토람");
    case "market":
      return noData("aT · KREI");
    case "outlook":
      return noData("한국농촌경제연구원(KREI) 농업관측");
    case "farminfo":
      return noData("농촌진흥청 주간 농사정보");
    case "pest":
      return noData("농촌진흥청 국가농작물병해충관리시스템(NCPMS)");
    case "diary":
      return noData("내 농장 기록");
    case "my-farm": {
      const farmStation = station ?? getStation(MOCK_META.farmStationId);
      return {
        source: `${asos(farmStation)} · 내 밭 기록(CSV)`,
        issue: forecastIssue,
        updated: `${updated} (미리보기)`,
        short: updatedShort(updated),
        units: [WATER_BASIS],
      };
    }
  }
}

/** "준비 중" 본문의 글 (시안 sSoon 그대로). 질문은 쪽 정보(PAGE_INFO)에서 읽는다. */
export type ComingSoon = {
  /** 열리면 보여 줄 것 4개 */
  items: string[];
  /** 쓸 자료 이름 */
  source: string;
};

export function getComingSoon(page: ComingSoonPage, crop: Crop): ComingSoon {
  if (page === "outlook") {
    const item = crop === "common" ? "주요 품목" : CROP_LABEL[crop];
    return {
      items: [
        `이번 달 ${item} 재배면적과 작황`,
        "출하량 전망",
        "지난해·평년 같은 때와 비교",
        "다음 달 가격 전망",
      ],
      source: "한국농촌경제연구원(KREI) 농업관측",
    };
  }
  if (page === "farminfo") {
    return {
      items: [
        "이번 주 작물별 농작업",
        "기상 특보에 따른 관리 요령",
        "생육 단계별 재배 기술",
        "지역 농업기술센터 소식",
      ],
      source: "농촌진흥청 주간 농사정보",
    };
  }
  if (page === "pest") {
    return {
      items: [
        "이번 주 병해충 발생 예보",
        "내 작물에 해당하는 병해충",
        "방제 시기와 방법",
        "지난해 같은 때 발생 상황",
      ],
      source: "농촌진흥청 국가농작물병해충관리시스템(NCPMS)",
    };
  }
  if (page === "diary") {
    return {
      items: [
        "날짜별 농작업 기록",
        "물 준 날과 양",
        "그날의 날씨와 물 판정 함께 보기",
        "한 해 농사 돌아보기",
      ],
      source: "내 농장 기록",
    };
  }
  if (page === "soil") {
    return {
      items: [
        "우리 밭 흙의 종류(토성)와 물 빠짐",
        "산도(pH)와 유기물이 알맞은지",
        "인산·칼리 같은 양분이 넉넉한지",
        "물 판정에 내 밭 토성을 바로 반영",
      ],
      source: "농촌진흥청 흙토람 (토양 정보)",
    };
  }
  const firstItem =
    crop === "common"
      ? "오늘 주요 작물 도매 가격"
      : `오늘 ${CROP_LABEL[crop]} 도매 가격`;
  return {
    items: [
      firstItem,
      "지난해·평년 같은 때와 비교",
      "도매시장에 들어온 양(반입량) 흐름",
      "앞으로의 가격 전망",
    ],
    source: "aT 농산물유통정보 · 한국농촌경제연구원(KREI) 농업관측",
  };
}

function noData(source: string): PageMeta {
  return {
    source: `${source} · ${NO_DATA}`,
    issue: NO_DATA,
    updated: NO_DATA,
    short: NO_DATA,
  };
}
