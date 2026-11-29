import { waterNumber, waterTons } from "@/domain/display";
import { koreanClock } from "@/domain/datetime";
import { gddNumbers, heatDiff, heatVerdict } from "@/domain/heat";
import {
  DEFAULT_SOIL,
  SOIL_LABEL,
  type Crop,
  type SoilCode,
  sunlightStatusLabel,
  type Selection,
} from "@/domain/selection";
import { SOIL_WATER_DESC, SOIL_WATER_LABEL } from "@/domain/soil-water";
import {
  addDays,
  FILLED_COPY,
  koreanDate,
  observedBasis,
  shortDate,
  staleDateNote,
  summarizeObservedDates,
} from "@/domain/water-outlook";
import { todayBadge, type WaterStatus } from "@/domain/water-status";
import { waterVerdict } from "@/domain/water-verdict";
import { sunPercent } from "@/domain/sun";
import { STATIONS } from "@/infra/stations";

import type { HeatLatest, HomeGrowth, SunLatest } from "./growth-latest";
import type {
  AnyWaterStatus,
  SoilStationWater,
  StationBoard,
  StationWater,
} from "./station-status";

/**
 * 종합 화면에 필요한 값을 화면용 문구로 정리한다 (결정 0011).
 * 물 판정은 DB 지점 판정 표, 온도·햇빛은 DB 의 마지막 관측일 적산온도·적산일사 (결정 0011·0017·0032).
 */

export type AnyStatusBadge = { status: AnyWaterStatus; label: string };

export type Gauge = { status: AnyWaterStatus; fillPct: number; rawPct: number };

export type HomeView = {
  /** 첫 줄 아래 "갱신 · 지점 · 자료" 한 줄. */
  meta: string;
  water: {
    verdict: string;
    tone: AnyWaterStatus;
    /** 판정 배지. 자료가 없으면 null 이고 grayBadge 를 쓴다. */
    badge: AnyStatusBadge | null;
    grayBadge: string | null;
    /** 숫자 줄. 작기가 아니면 안내 문구. */
    numbers: string;
    note: string | null;
    gauge: Gauge | null;
  };
  /** missing 이면 회색 "자료 없음" 배지. */
  growth: {
    verdict: string;
    numbers: string;
    note: string | null;
    missing: boolean;
  };
  sunlight: {
    verdict: string;
    numbers: string;
    note: string | null;
    missing: boolean;
  };
  /** 전국 표·목록 물·토양 추정 포함 범위 (안 3). */
  waterFilledScope: "none" | "some" | "all";
  /** 전국 표·목록 물·토양 상단 한 줄 안내 (0곳이면 null). */
  waterFilledNotice: string | null;
  /** 전국 표·목록 적산온도 기준일 상단 안내 (후보 3, 전원 어제면 null). */
  heatDateNote: string | null;
  /** 전국 표·목록 적산일사 기준일 상단 안내 (후보 3, 전원 어제면 null). */
  sunDateNote: string | null;
  rows: HomeRow[];
};

export type HomeRow = {
  id: number;
  name: string;
  selected: boolean;
  /** 자료가 없으면 null ("자료 없음"). */
  badge: AnyStatusBadge | null;
  /** 물·토양 행이 추정의 영향을 받은 값인지 (휴면·겨울·자료 없음은 false). */
  waterFilled: boolean;
  gauge: Gauge | null;
  drText: string;
  /** 앞으로 3일. 예보가 없는 지점은 null ("예보 준비 중", 작물 공통은 "—"). */
  days: { label: string; status: WaterStatus }[] | null;
  /** 생육 (적산온도): 평년 대비 "+180℃". 자료가 없으면 null ("자료 없음"). */
  heat: string | null;
  /** 적산온도 기준일이 다른 예외 지점일 때 "M/D", 아니면 null (후보 3). */
  heatDateTag: string | null;
  /** 생육 (적산일사): 평년 대비 "96%". 자료가 없으면 null ("자료 없음"). */
  sunlight: string | null;
  /** 적산일사 기준일이 다른 예외 지점일 때 "M/D", 아니면 null (후보 3). */
  sunDateTag: string | null;
  /** 막대용: 적산온도 평년 대비 차이(℃, 앞섬 +, 뒤처짐 −). 자료가 없으면 null. */
  heatDiff: number | null;
  /** 막대용: 적산일사 평년 대비 %. 자료가 없으면 null. */
  sunPct: number | null;
};

/** 게이지가 너무 짧아 안 보이지 않게 하는 최소 길이(%). 시안 그대로. */
const MIN_FILL_PCT = 2;
const NO_DATA = "자료 없음";
const DB_FAILED = "자료를 불러오지 못했어요. 잠시 뒤 다시 확인해 주세요.";
const NON_REP_GUIDE =
  "이 지점은 아직 물 계산을 하지 않아요. 가까운 대표 지점을 골라 보세요";

const nf = (v: number) => Math.round(v).toLocaleString("ko-KR");

function gauge(w: StationWater): Gauge | null {
  if (w.drMm == null || w.status === "dormant" || w.tawMm <= 0) return null;
  return {
    status: w.status,
    fillPct: Math.max(MIN_FILL_PCT, (w.drMm / w.tawMm) * 100),
    rawPct: (w.rawMm / w.tawMm) * 100,
  };
}

function soilGauge(sw: SoilStationWater): Gauge | null {
  if (sw.awPct == null || sw.status === "winter" || sw.tawMm <= 0) return null;
  return {
    status: sw.status,
    fillPct: Math.max(MIN_FILL_PCT, Math.min(100, sw.awPct)),
    rawPct: 60,
  };
}

/** 평년 대비 적산온도 차이. 자료가 없으면 null. */
function heatOf(h: HeatLatest | undefined) {
  return h ? heatDiff(h.cum, h.normal) : null;
}

function sunPct(s: SunLatest | undefined): number | null {
  return sunPercent(s?.cum ?? null, s?.normal ?? null);
}

function sunShort(s: SunLatest | undefined): string | null {
  const pct = sunPct(s);
  return pct == null ? null : `${pct}%`;
}

/** 온도 카드 (온도 화면과 같은 문구 함수). */
function growthCard(
  h: HeatLatest | undefined,
  ok: boolean,
  today: string,
): HomeView["growth"] {
  const cum = h?.cum ?? null;
  const normal = h?.normal ?? null;
  if (!h || cum == null || normal == null) {
    return {
      verdict: NO_DATA,
      numbers: !ok ? DB_FAILED : "이 지역의 적산온도 자료가 아직 없어요",
      note: null,
      missing: true,
    };
  }
  const n = gddNumbers(cum, normal);
  return {
    verdict: heatVerdict(cum, normal),
    numbers: `적산온도 ${n.thisYear} / 평년 ${n.normal}℃`,
    note: staleDateNote(h.date, today),
    missing: false,
  };
}

/** 햇빛 카드. 자료가 없으면 회색 "자료 없음". */
function sunCard(
  s: SunLatest | undefined,
  ok: boolean,
  station: { name: string; measuresSunlight: boolean | null },
  today: string,
): HomeView["sunlight"] {
  const pct = sunPercent(s?.cum ?? null, s?.normal ?? null);
  if (!s || pct == null || s.cum == null || s.normal == null) {
    const note =
      station.measuresSunlight === true
        ? ""
        : ` (${sunlightStatusLabel(station.measuresSunlight)})`;
    return {
      verdict: NO_DATA,
      numbers: ok
        ? `${station.name} 관측소의 햇빛 자료가 없어요${note}`
        : DB_FAILED,
      note: null,
      missing: true,
    };
  }
  return {
    verdict: `올해 햇빛은 평년의 ${pct}%`,
    numbers: `적산일사 ${nf(s.cum)} / 평년 ${nf(s.normal)} MJ/m²`,
    note: staleDateNote(s.date, today),
    missing: false,
  };
}

function tomorrowStatus(w: StationWater, today: string): WaterStatus {
  const t = new Date(Date.parse(`${today}T00:00:00Z`) + 86_400_000)
    .toISOString()
    .slice(0, 10);
  return w.forecast?.days.find((d) => d.date === t)?.status ?? w.status;
}

function soilWaterCard(
  sw: SoilStationWater | null | undefined,
  soil: SoilCode,
  today: string,
  ok: boolean,
): HomeView["water"] {
  if (!sw) {
    return {
      verdict: NO_DATA,
      tone: "dormant",
      badge: null,
      grayBadge: NO_DATA,
      numbers: !ok ? DB_FAILED : "이 지역의 물 판정 자료가 아직 없어요",
      note: null,
      gauge: null,
    };
  }
  const soilLabel = SOIL_LABEL[soil];
  if (sw.status === "winter") {
    return {
      verdict: SOIL_WATER_DESC.winter,
      tone: "winter",
      badge: { status: "winter", label: SOIL_WATER_LABEL.winter },
      grayBadge: null,
      numbers: `${soilLabel} 기준`,
      note: null,
      gauge: null,
    };
  }
  const verdict =
    sw.awPct != null
      ? `토양 속 남은 물 ${Math.round(sw.awPct)}%`
      : SOIL_WATER_DESC[sw.status];
  let numbers =
    sw.drMm != null
      ? `${soilLabel} 기준 · 남은 물 ${waterNumber(sw.tawMm - sw.drMm)} / 토양수분 최대 저장량 ${waterTons(sw.tawMm)}`
      : `${soilLabel} 기준`;
  const isFilled = sw.filled;
  if (isFilled || sw.observedDate < addDays(today, -1)) {
    numbers += ` · ${observedBasis(sw.observedDate, today, isFilled)}`;
  }
  return {
    verdict,
    tone: sw.status,
    badge: { status: sw.status, label: SOIL_WATER_LABEL[sw.status] },
    grayBadge: isFilled ? FILLED_COPY.badge : null,
    numbers,
    note: isFilled ? FILLED_COPY.notice : null,
    gauge: soilGauge(sw),
  };
}

function waterCard(
  w: StationWater | null | undefined,
  selection: Selection & { crop: "apple" | "cabbage" },
  today: string,
  ok: boolean,
  isRepresentative: boolean,
): HomeView["water"] {
  if (!w) {
    return {
      verdict: NO_DATA,
      tone: "dormant",
      badge: null,
      grayBadge: NO_DATA,
      numbers: !ok
        ? DB_FAILED
        : isRepresentative
          ? "이 지역의 물 판정 자료가 아직 없어요"
          : NON_REP_GUIDE,
      note: null,
      gauge: null,
    };
  }
  const v = waterVerdict({
    status: w.status,
    needIn: w.forecast?.needIn ?? null,
    forecast: w.forecast != null,
    past: false,
    crop: selection.crop,
    seasonStart: w.seasonStart,
    seasonEnd: w.seasonEnd,
    date: today,
  });
  const isFilled = w.status !== "dormant" && w.filled;
  let numbers = v.sub ?? "";
  if (w.status !== "dormant" && w.drMm != null) {
    numbers = `부족한 물 ${waterTons(w.drMm)} / 관수 시작점 ${waterTons(w.rawMm)}`;
    if (!w.forecast && w.observedDate) {
      numbers += ` · ${observedBasis(w.observedDate, today, isFilled)}`;
    }
  }
  return {
    verdict: v.text,
    tone: v.tone,
    badge: todayBadge(w.status, tomorrowStatus(w, today)),
    grayBadge: isFilled ? FILLED_COPY.badge : null,
    numbers,
    note: isFilled
      ? w.forecast
        ? FILLED_COPY.noticeFromFilled
        : FILLED_COPY.notice
      : null,
    gauge: gauge(w),
  };
}

function metaObservedTag(
  date: string | null | undefined,
  today: string,
  filled: boolean,
): string {
  const yesterday = addDays(today, -1);
  if (!date || date === yesterday) {
    return filled ? `어제까지 ${FILLED_COPY.badge}` : "어제까지 관측";
  }
  const [, m, d] = date.split("-").map(Number);
  return filled
    ? `${m}월 ${d}일까지 ${FILLED_COPY.badge}`
    : `${m}월 ${d}일까지 관측`;
}

function metaLine(
  board: StationBoard,
  station: { id: number; name: string },
  crop: Crop,
  soil: SoilCode,
  today: string,
): string {
  const asos = `기상청 ASOS ${station.name}(${station.id})`;
  const u = board.updated[station.id];
  const c = koreanClock(u?.at);
  if (!u || !c) return `${NO_DATA} · ${asos}`;
  const at = `${c.month}월 ${c.day}일 ${c.hour}:${c.minute} 갱신`;
  if (u.runHour) return `${at} · ${asos} · ${u.runHour}시 단기예보`;
  if (crop === "common") {
    const sw = board.soil[soil][station.id];
    const date = sw?.observedDate ?? u.weatherDate;
    const filled = Boolean(sw && sw.status !== "winter" && sw.filled);
    return `${at} · ${asos} · ${metaObservedTag(date, today, filled)}`;
  }
  const w = board.water[crop][station.id];
  const date = w?.observedDate ?? u.weatherDate;
  const filled = Boolean(w && w.status !== "dormant" && w.filled);
  return `${at} · ${asos} · ${metaObservedTag(date, today, filled)}`;
}

export function getHomeView(
  selection: Selection,
  board: StationBoard,
  growth: HomeGrowth,
  now: () => Date = () => new Date(),
): HomeView {
  const today = koreanDate(now().toISOString());
  const { crop } = selection;
  const soil = selection.soil ?? DEFAULT_SOIL;
  const repStations = STATIONS.filter((s) => s.isRepresentative);
  const activeStations = STATIONS.filter((s) => s.isActive);
  const station =
    activeStations.find((s) => s.id === selection.stationId) ?? repStations[0];

  const heatSummary = summarizeObservedDates(
    repStations.map((s) =>
      heatOf(growth.heat[s.id]) ? (growth.heat[s.id]?.date ?? null) : null,
    ),
    today,
  );
  const sunSummary = summarizeObservedDates(
    repStations.map((s) =>
      sunShort(growth.sun[s.id]) != null
        ? (growth.sun[s.id]?.date ?? null)
        : null,
    ),
    today,
  );

  const rows = repStations.map((s, i): HomeRow => {
    const heatDiffObj = heatOf(growth.heat[s.id]);
    const heatText = heatDiffObj?.text ?? null;
    const sunText = sunShort(growth.sun[s.id]);
    const heatDateTag = heatText != null ? (heatSummary.tags[i] ?? null) : null;
    const sunDateTag = sunText != null ? (sunSummary.tags[i] ?? null) : null;

    if (crop === "common") {
      const sw = board.soil[soil][s.id];
      return {
        id: s.id,
        name: s.name,
        selected: s.id === station.id,
        badge: sw
          ? { status: sw.status, label: SOIL_WATER_LABEL[sw.status] }
          : null,
        waterFilled: Boolean(sw && sw.status !== "winter" && sw.filled),
        gauge: sw ? soilGauge(sw) : null,
        drText:
          sw?.drMm == null || sw.status === "winter"
            ? "—"
            : `${waterNumber(sw.tawMm - sw.drMm)} / ${waterTons(sw.tawMm)}`,
        days: null,
        heat: heatText,
        heatDateTag,
        sunlight: sunText,
        sunDateTag,
        heatDiff: heatDiffObj?.value ?? null,
        sunPct: sunPct(growth.sun[s.id]),
      };
    }
    const w = board.water[crop][s.id];
    return {
      id: s.id,
      name: s.name,
      selected: s.id === station.id,
      badge: w ? todayBadge(w.status, tomorrowStatus(w, today), "short") : null,
      waterFilled: Boolean(w && w.status !== "dormant" && w.filled),
      gauge: w ? gauge(w) : null,
      drText:
        w?.drMm == null || w.status === "dormant"
          ? "—"
          : `${waterNumber(w.drMm)} / ${waterTons(w.rawMm)}`,
      days: w?.forecast
        ? w.forecast.days.map((d) => ({
            label: shortDate(d.date),
            status: d.status,
          }))
        : null,
      heat: heatText,
      heatDateTag,
      sunlight: sunText,
      sunDateTag,
      heatDiff: heatDiffObj?.value ?? null,
      sunPct: sunPct(growth.sun[s.id]),
    };
  });

  const activeWaterRows = rows.filter(
    (r) =>
      r.badge != null &&
      r.badge.status !== "dormant" &&
      r.badge.status !== "winter",
  );
  const filledCount = activeWaterRows.filter((r) => r.waterFilled).length;
  const waterFilledScope: HomeView["waterFilledScope"] =
    filledCount === 0
      ? "none"
      : filledCount === activeWaterRows.length
        ? "all"
        : "some";
  const waterFilledNotice =
    waterFilledScope === "all"
      ? FILLED_COPY.nationalAllNotice
      : waterFilledScope === "some"
        ? FILLED_COPY.nationalSomeNotice
        : null;

  const water =
    crop === "common"
      ? soilWaterCard(board.soil[soil][station.id], soil, today, board.ok)
      : waterCard(
          board.water[crop][station.id],
          { ...selection, crop },
          today,
          board.ok,
          station.isRepresentative,
        );

  return {
    meta: metaLine(board, station, crop, soil, today),
    water,
    growth: growthCard(growth.heat[station.id], growth.heatOk, today),
    sunlight: sunCard(growth.sun[station.id], growth.sunOk, station, today),
    waterFilledScope,
    waterFilledNotice,
    heatDateNote: heatSummary.note,
    sunDateNote: sunSummary.note,
    rows,
  };
}
