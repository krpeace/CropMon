import {
  advisedWithFarm,
  farmVerdictText,
  type ConsumptionRow,
} from "@/domain/farm-water";
import {
  NBSP,
  RAIN_BASIS,
  WATER_BASIS,
  waterNumber,
  waterTons,
} from "@/domain/display";
import { koreanClock } from "@/domain/datetime";
import type { SeasonSpan } from "@/domain/season-axis";
import {
  DEFAULT_SOIL,
  isSoilCode,
  SOIL_CODES,
  SOIL_LABEL,
  type Selection,
  type SoilCode,
} from "@/domain/selection";
import {
  isSoilWaterStatus,
  isWinterDate,
  soilBasisText,
  soilDaysToDryText,
  soilWaterStatusInfo,
  type SoilWaterStatus,
} from "@/domain/soil-water";
import {
  addDays,
  CROP_DB_ID,
  dayLabel,
  FILLED_COPY,
  firstMainDate,
  koreanDate,
  markOutlookDays,
  needDay,
  observedBasis,
  pickKcSet,
  relDay,
  type NeedDay,
  type RunHour,
  type WaterQuery,
} from "@/domain/water-outlook";
import {
  WATER_STATUS_LABEL,
  WATER_STATUSES,
  type StatusBadge,
  type WaterStatus,
} from "@/domain/water-status";
import {
  leftText,
  monthlySummary,
  waterVerdict,
  type DayStatus,
  type MonthRow,
  type Verdict,
} from "@/domain/water-verdict";
import {
  createWaterSource,
  type BalanceRow,
  type OutlookRow,
  type RunRow,
  type SoilTypeRow,
  type SoilWaterRow,
  type WaterSource,
} from "@/infra/supabase/water-source";

import type { PageMeta, Station } from "./shell";

/**
 * 물 화면에 필요한 값을 DB에서 읽어 화면용으로 정리한다 (데이터 계약 v1.3, 결정 0008·0009).
 * 계산하지 않는다. 숫자는 반올림해 문구로 바꾸고, 월별 표만 일별 값을 더한다(표시용 합계).
 */

export type Cultivation = {
  setNo: number;
  name: string;
  note: string | null;
  selected: boolean;
  isDefault: boolean;
};

export type WaterGauge = {
  status: WaterStatus;
  fillPct: number;
  rawPct: number;
};

export type DayNav = {
  /** 기준 날짜. */
  date: string;
  today: string;
  isToday: boolean;
  /** "10월 25일 (일) 오늘" */
  label: string;
  /** 전날·다음날. 갈 수 없으면 null. 다음날이 오늘이면 today. */
  prev: string | null;
  next: string | null;
  /** 고를 수 있는 첫날 (작기 자료의 첫날). */
  min: string;
};

export type NowCard = {
  /** "어제까지 관측 기준" 처럼 이 상태의 기준. */
  basis: string;
  /** filled=true 일 때 붙이는 회색 배지("추정 포함")와 한 줄 안내. */
  filledBadge: string | null;
  filledNote: string | null;
  status: WaterStatus;
  badges: StatusBadge[];
  verdict: Verdict;
  /** 부족한 물을 보여 줄 수 있는 날 (휴면기·자료 없음이면 false). */
  active: boolean;
  drMm: number | null;
  rawMm: number;
  tawMm: number;
  gauge: WaterGauge | null;
  leftText: string | null;
  /** 그날(또는 마지막 관측일) ETo·ETc·비. */
  obs: {
    label: string;
    eto: string;
    etc: string;
    rain: string;
  } | null;
};

export type OutlookDay = {
  /** "내일", "다음날" */
  rel: string;
  /** "10월 26일 (월)" */
  date: string;
  iso: string;
  /** 예보 · 관측 · 추정 포함 · 참고(마지막 참고일) */
  kind: "예보" | "관측" | typeof FILLED_COPY.badge | "참고";
  reference: boolean;
  status: WaterStatus;
  statusLabel: string;
  etcLabel: string;
  etc: string;
  rainLabel: string;
  rain: string;
  dr: string;
};

export type OutlookCard = {
  /** "02시 예보 기준", "관측값 기준" */
  basis: string;
  /** 예보 출발일 또는 지난 날 관측이 filled=true 면 "추정 포함", 아니면 null. */
  filledBadge: string | null;
  /** 출발일 추정 포함 안내 (FILLED_COPY). 해당 없으면 null. */
  filledNote: string | null;
  /** 오늘 받은 발표 회차 고르기. 지난 날을 볼 때는 빈 목록. */
  runs: { hour: RunHour; available: boolean; selected: boolean }[];
  /** 관수 필요 예상일·권장 관수량은 오늘 기준으로만 (요약 표). */
  need: NeedDay | null;
  advice: string | null;
  days: OutlookDay[];
};

export type SeasonDay = {
  date: string;
  etoMm: number | null;
  etcMm: number | null;
  rainMm: number | null;
  drMm: number | null;
  /** 흙 속 남은 물 %. 작물 공통에서만 있다. */
  awPct?: number | null;
  status: DayStatus;
  /** 결측 보간 영향권(filled=true) 여부. 휴면기·겨울철은 false. */
  filled?: boolean;
};

export type SoilOption = {
  code: SoilCode;
  name: string;
  isEstimated: boolean;
  selected: boolean;
};

export type CommonNowCard = {
  basis: string;
  filledBadge: string | null;
  filledNote: string | null;
  status: SoilWaterStatus | null;
  badgeLabel: string;
  headline: string;
  description: string;
  active: boolean;
  awPct: number | null;
  remainMm: number | null;
  tawMm: number;
  recent7dText: string | null;
  daysToDryText: string | null;
  soilCode: SoilCode;
  soilName: string;
  isEstimated: boolean;
  basisText: string;
};

export type WaterView = {
  meta: PageMeta;
  cultivation: Cultivation[];
  soils: SoilOption[];
  scenarioId: string | null;
  day: DayNav | null;
  now: NowCard | null;
  commonNow: CommonNowCard | null;
  outlook: OutlookCard | null;
  season: SeasonDay[];
  months: MonthRow[];
  rawMm: number | null;
  tawMm: number | null;
  /** 자료를 보여 줄 수 없을 때 그 이유. 없으면 null. */
  problem: string | null;
  /** DB 조회 실패 여부 (실패 미캐시 판단용, 실패 시 true). */
  failed?: boolean;
  /** 작기 시작 · 끝 (해를 넘는 작기의 돌아보기 축). 작물 공통은 없다. */
  seasonSpan?: SeasonSpan;
  /** ① 판정 카드가 기준으로 삼은 날의 관측 줄 (내 농장의 "물 소비량 계산" 카드가 DB 값 그대로 보여 준다). */
  usedRow?: ConsumptionRow | null;
};

const NO_DATA = "자료 없음";
const DASH = "—";
const MIN_FILL_PCT = 2;
const mm = (v: number) => Math.round(v);
const one = (v: number) => (Math.round(v * 10) / 10).toFixed(1); // 비(mm)
const round1 = (v: number) => Math.round(v * 10 + 1e-9) / 10;
const orDash = (v: number | null, f: (x: number) => string) =>
  v == null ? DASH : f(v);

function status(code: string): WaterStatus {
  return (WATER_STATUSES as readonly string[]).includes(code)
    ? (code as WaterStatus)
    : "normal";
}

function badge(s: WaterStatus): StatusBadge {
  return { status: s, label: WATER_STATUS_LABEL[s] };
}

/** 자료 상자의 "단위" 줄. 물 화면에는 비도 나와서 비 한 줄을 함께 둔다. */
const UNITS = [WATER_BASIS, RAIN_BASIS];

function source(station: Station) {
  return `기상청 ASOS ${station.name}(${station.id}) · 단기예보 · FAO-56 물수지`;
}

function noMeta(station: Station): PageMeta {
  return {
    source: source(station),
    issue: NO_DATA,
    updated: NO_DATA,
    short: NO_DATA,
    units: UNITS,
  };
}

function runHour(run: RunRow): RunHour {
  return koreanClock(run.run_at)?.hour === "17" ? "17" : "02";
}

function issueText(at: string | null) {
  const c = koreanClock(at);
  return c ? `${c.month}월 ${c.day}일 ${c.hour}시` : null;
}

function waterMeta(station: Station, run: RunRow | null): PageMeta {
  const issue = run && issueText(run.run_at);
  if (!run || !issue) return noMeta(station);
  const src = issueText(run.src_run_at);
  const note =
    run.result === "백업: 직전 발표" && src
      ? ` (백업: ${src} 발표로 대신함)`
      : run.result === "정시 성공"
        ? ""
        : ` (${run.result})`;
  const done = koreanClock(run.finished_at);
  const doneTime = done ? `${done.hour}:${done.minute}` : NO_DATA;
  return {
    source: source(station),
    issue: `${issue} 단기예보${note}`,
    updated: done ? `${done.month}월 ${done.day}일 ${doneTime}` : NO_DATA,
    short: `${runHour(run)}시 예보 · ${doneTime} 갱신`,
    units: UNITS,
  };
}

/** 내 농장 값의 자료 상자: 발표는 3일 전망의 회차, 갱신은 **성공한 농장 계산**이 끝난 시각. */
export function farmMeta(
  station: Station,
  run: RunRow | null,
  calculatedAt: string | null,
): PageMeta {
  const base = waterMeta(station, run);
  const done = koreanClock(calculatedAt);
  if (!done) return { ...base, updated: NO_DATA, short: NO_DATA };
  const time = `${done.hour}:${done.minute}`;
  const when = `${done.month}월 ${done.day}일 ${time}`;
  return {
    ...base,
    updated: when,
    short: run ? `${runHour(run)}시 예보 · ${time} 갱신` : `${when} 갱신`,
  };
}

function gauge(
  s: WaterStatus,
  dr: number | null,
  raw: number,
  taw: number,
): WaterGauge | null {
  if (dr == null || taw <= 0) return null;
  return {
    status: s,
    fillPct: Math.max(MIN_FILL_PCT, (dr / taw) * 100),
    rawPct: (raw / taw) * 100,
  };
}

function empty(
  meta: PageMeta,
  problem: string | null,
  failed = false,
): WaterView {
  return {
    meta,
    cultivation: [],
    soils: [],
    scenarioId: null,
    day: null,
    now: null,
    commonNow: null,
    outlook: null,
    season: [],
    months: [],
    rawMm: null,
    tawMm: null,
    problem,
    failed,
  };
}

const daysBetween = (a: string, b: string) =>
  Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/**
 * 내 농장 보기 (이슈 #221). 오늘 판정 문장이 "오늘 관수 필요" · "오늘은 관수 불필요"가 되고,
 * `areaM2` 가 있으면(내 농장 값일 때만) 권장 관수량에 내 농장 톤을 붙인다.
 */
export type MineOptions = { areaM2: number | null };

type Deps = {
  createSource?: () => WaterSource;
  now?: () => Date;
  mine?: MineOptions;
};

export async function getWaterView(
  selection: Selection,
  station: Station,
  query: WaterQuery = { date: null, run: null },
  {
    createSource = () => createWaterSource(),
    now = () => new Date(),
    mine,
  }: Deps = {},
): Promise<WaterView> {
  try {
    return await readView(
      selection,
      station,
      query,
      createSource(),
      now(),
      mine,
    );
  } catch (error) {
    console.error("[water] DB 읽기 실패:", error);
    return empty(
      noMeta(station),
      "물 자료를 불러오지 못했어요. 잠시 뒤 다시 확인해 주세요.",
      true,
    );
  }
}

function pickRun(runs: RunRow[], today: string, want: RunHour | null) {
  const todays = runs.filter((r) => koreanDate(r.run_at) === today);
  const run =
    (want && todays.find((r) => runHour(r) === want)) || runs[0] || null;
  return { run, todays };
}

function buildSoils(rows: SoilTypeRow[], selected: SoilCode): SoilOption[] {
  if (rows.length > 0) {
    return rows
      .filter((r): r is SoilTypeRow & { soil_code: SoilCode } =>
        isSoilCode(r.soil_code),
      )
      .map((r) => ({
        code: r.soil_code,
        name: r.name_ko,
        isEstimated: r.is_estimated,
        selected: r.soil_code === selected,
      }));
  }
  const estimated = new Set<SoilCode>([
    "sandy_clay_loam",
    "clay_loam",
    "sandy_clay",
  ]);
  return SOIL_CODES.map((code) => ({
    code,
    name: SOIL_LABEL[code],
    isEstimated: estimated.has(code),
    selected: code === selected,
  }));
}

function buildCommonNow(
  row: SoilWaterRow | undefined,
  date: string,
  today: string,
  soilCode: SoilCode,
  soils: SoilOption[],
): CommonNowCard {
  const selectedSoil = soils.find((s) => s.selected);
  const soilName = selectedSoil?.name ?? SOIL_LABEL[soilCode];
  const isEstimated = selectedSoil?.isEstimated ?? false;
  const basisText = soilBasisText(isEstimated);
  const isToday = date === today;
  const rawStatus = row && isSoilWaterStatus(row.status) ? row.status : null;
  const st: SoilWaterStatus | null =
    rawStatus ?? (isWinterDate(date) ? "winter" : null);
  const info = soilWaterStatusInfo(st);
  const isFilled = st !== "winter" && (row?.filled ?? false);
  const basis = row
    ? isToday
      ? observedBasis(row.date, today, isFilled)
      : isFilled
        ? FILLED_COPY.pastDayBasis
        : "관측 물수지"
    : "관측 물수지";
  const active =
    st != null &&
    st !== "winter" &&
    row != null &&
    row.aw_pct != null &&
    row.dr_mm != null;
  const headline =
    st === "winter"
      ? info.description
      : active && row?.aw_pct != null
        ? `토양 속 남은 물 ${mm(row.aw_pct)}%`
        : info.label;
  const remainMm =
    active && row?.dr_mm != null ? round1(row.taw_mm - row.dr_mm) : null;
  const recent7dText =
    active && row && (row.rain_7d_mm != null || row.eto_7d_mm != null)
      ? `최근 7일: 비 ${orDash(row.rain_7d_mm, (v) => `${mm(v)} mm`)} · 증발 수요 ${orDash(row.eto_7d_mm, waterTons)}`
      : null;
  return {
    basis,
    filledBadge: isFilled ? FILLED_COPY.badge : null,
    filledNote: isFilled ? FILLED_COPY.notice : null,
    status: st,
    badgeLabel: info.label,
    headline,
    description: info.description,
    active,
    awPct: active && row?.aw_pct != null ? mm(row.aw_pct) : null,
    remainMm,
    tawMm: row ? row.taw_mm : 65,
    recent7dText,
    daysToDryText: soilDaysToDryText(st, row?.days_to_dry ?? null),
    soilCode,
    soilName,
    isEstimated,
    basisText,
  };
}

async function readCommonView(
  selection: Selection,
  station: Station,
  query: WaterQuery,
  db: WaterSource,
  at: Date,
): Promise<WaterView> {
  const today = koreanDate(at.toISOString());
  const year = Number(today.slice(0, 4));
  const stnId = String(station.id);
  const soilCode = selection.soil ?? DEFAULT_SOIL;

  const [soilTypeRows, soilRows, runs] = await Promise.all([
    db.soilTypes(),
    db.soilWater(stnId, soilCode, `${year}-01-01`, today),
    db.recentRuns(stnId, 4),
  ]);
  const { run } = pickRun(runs, today, query.run);
  const meta = waterMeta(station, run);
  const soils = buildSoils(soilTypeRows, soilCode);

  if (soilRows.length === 0) {
    return {
      ...empty(meta, `이 지역·토양의 ${year} 물 계산 자료가 아직 없어요.`),
      soils,
    };
  }

  const byDate = new Map(soilRows.map((r) => [r.date, r]));
  const min = soilRows[0]!.date;
  const date =
    query.date && query.date >= min ? query.date : query.date ? min : today;
  const isToday = date === today;
  const day: DayNav = {
    date,
    today,
    isToday,
    label: `${dayLabel(date)}${isToday ? " 오늘" : ""}`,
    prev: date > min ? addDays(date, -1) : null,
    next: isToday ? null : addDays(date, 1),
    min,
  };
  const targetRow = isToday
    ? (byDate.get(today) ?? soilRows.at(-1))
    : byDate.get(date);
  const commonNow = buildCommonNow(targetRow, date, today, soilCode, soils);
  // ③ 작기 돌아보기: 1/1~오늘 줄을 그대로 옮긴다. Kc = 1.0 이라 ETc 는 따로 없다.
  const season = soilRows.map((r): SeasonDay => {
    const st = isSoilWaterStatus(r.status)
      ? r.status
      : isWinterDate(r.date)
        ? "winter"
        : null;
    return {
      date: r.date,
      etoMm: r.eto_mm,
      etcMm: null,
      rainMm: r.rain_mm,
      drMm: r.dr_mm,
      awPct: r.aw_pct,
      status: st,
      filled: st !== "winter" && r.filled,
    };
  });

  return {
    meta,
    cultivation: [],
    soils,
    scenarioId: null,
    day,
    now: null,
    commonNow,
    outlook: null,
    season,
    months: monthlySummary(season),
    rawMm: (targetRow ?? soilRows.at(-1))?.raw_mm ?? null,
    tawMm: (targetRow ?? soilRows.at(-1))?.taw_mm ?? null,
    problem: null,
  };
}

async function readView(
  selection: Selection,
  station: Station,
  query: WaterQuery,
  db: WaterSource,
  at: Date,
  mine?: MineOptions,
): Promise<WaterView> {
  if (selection.crop === "common") {
    return readCommonView(selection, station, query, db, at);
  }
  const today = koreanDate(at.toISOString());
  const year = Number(today.slice(0, 4));
  const stnId = String(station.id);
  const cropId = CROP_DB_ID[selection.crop];

  const [sets, scenarios, runs] = await Promise.all([
    db.kcSets(cropId),
    db.scenarios(stnId, cropId, year),
    db.recentRuns(stnId, 4),
  ]);
  const { run, todays } = pickRun(runs, today, query.run);
  const meta = waterMeta(station, run);
  const set = pickKcSet(sets, selection.kc);
  const cultivation = sets.map((s) => ({
    setNo: s.set_no,
    name: s.name_ko,
    note: s.note,
    selected: s.kc_set_id === set?.kc_set_id,
    isDefault: s.is_default,
  }));
  const scenario = scenarios.find((s) => s.kc_set_id === set?.kc_set_id);
  if (!scenario) {
    const reason =
      station.isRepresentative === false
        ? set && !set.is_default
          ? "대표 지점 밖은 기본 재배 방식만 계산해요. 다른 재배 방식은 가까운 대표 지점을 골라 보세요"
          : "이 지점은 아직 물 계산을 하지 않아요. 가까운 대표 지점을 골라 보세요"
        : `이 지역·작물의 ${year} 계산 조건이 아직 없어요.`;
    return {
      ...empty(meta, reason),
      cultivation,
    };
  }
  const { scenario_id: id } = scenario;

  const [balance, outlookRows, summary] = await Promise.all([
    db.balance(id, today),
    run ? db.outlook(run.run_id, id) : Promise.resolve([] as OutlookRow[]),
    run ? db.summary(run.run_id, id) : Promise.resolve(null),
  ]);

  return buildCropView({
    selection: { ...selection, crop: selection.crop },
    today,
    query,
    meta,
    cultivation,
    scenarioId: id,
    scenario,
    balance,
    outlookRows,
    summary,
    run,
    todays,
    mine,
  });
}

export type CropViewData = {
  selection: Selection & { crop: "apple" | "cabbage" };
  today: string;
  query: WaterQuery;
  meta: PageMeta;
  cultivation: Cultivation[];
  scenarioId: string;
  scenario: {
    taw_mm: number;
    raw_mm: number;
    season_start: string;
    season_end: string;
  };
  balance: BalanceRow[];
  outlookRows: OutlookRow[];
  summary: Awaited<ReturnType<WaterSource["summary"]>>;
  run: RunRow | null;
  /** 오늘 받은 발표 회차들. 비우면 회차 고르기를 두지 않는다. */
  todays: RunRow[];
  mine?: MineOptions;
};

/**
 * 읽은 값으로 작목 물 화면을 만든다. 지역 보기(공개 표)와 내 농장(농장 표, 이슈 #221)이 같이 쓴다 —
 * 두 표의 열이 같아 판정 · 3일 · 돌아보기를 만드는 규칙도 하나다. 값은 DB 그대로이고 계산하지 않는다.
 */
export function buildCropView({
  selection,
  today,
  query,
  meta,
  cultivation,
  scenarioId,
  scenario,
  balance,
  outlookRows,
  summary,
  run,
  todays,
  mine,
}: CropViewData): WaterView {
  const { raw_mm: raw, taw_mm: taw } = scenario;
  const byDate = new Map(balance.map((b) => [b.date, b]));
  const min = balance[0]?.date ?? today;
  const date =
    query.date && query.date >= min ? query.date : query.date ? min : today;
  const isToday = date === today;
  const day: DayNav = {
    date,
    today,
    isToday,
    label: `${dayLabel(date)}${isToday ? " 오늘" : ""}`,
    prev: date > min ? addDays(date, -1) : null,
    next: isToday ? null : addDays(date, 1),
    min,
  };

  const season = balance.map((b): SeasonDay => {
    const st = status(b.status);
    return {
      date: b.date,
      etoMm: b.eto_mm,
      etcMm: b.etc_mm,
      rainMm: b.rain_mm,
      drMm: b.dr_mm,
      status: st,
      filled: st !== "dormant" && b.filled,
    };
  });
  const ctx = {
    selection,
    scenario,
    raw,
    taw,
    run,
    todays,
    today,
    date,
    byDate,
    balance,
    outlookRows,
    summary,
    mine,
  };
  const used = !isToday
    ? byDate.get(date)
    : summary && run
      ? startRowOf(ctx, summary.start_date)
      : balance.at(-1);

  return {
    meta,
    cultivation,
    soils: [],
    scenarioId,
    day,
    seasonSpan: { start: scenario.season_start, end: scenario.season_end },
    usedRow: used ? consumptionRow(used) : null,
    now: isToday
      ? nowToday({ ...ctx, crop: selection.crop })
      : nowPast({ ...ctx, crop: selection.crop }),
    commonNow: null,
    outlook: isToday ? outlookToday(ctx) : outlookPast(ctx),
    season,
    months: monthlySummary(season),
    rawMm: raw,
    tawMm: taw,
    problem: null,
  };
}

function consumptionRow(b: BalanceRow): ConsumptionRow {
  return {
    date: b.date,
    status: b.status,
    kc: b.kc,
    ks: b.ks ?? null,
    etoMm: b.eto_mm,
    etcMm: b.etc_mm,
    etcAdjMm: b.etc_adj_mm ?? null,
    filled: b.filled,
  };
}

type Ctx = {
  selection: Selection;
  crop?: "apple" | "cabbage";
  scenario: { season_start: string; season_end: string };
  raw: number;
  taw: number;
  run: RunRow | null;
  todays: RunRow[];
  today: string;
  date: string;
  byDate: Map<string, BalanceRow>;
  balance: BalanceRow[];
  outlookRows: OutlookRow[];
  summary: Awaited<ReturnType<WaterSource["summary"]>>;
  mine?: MineOptions;
};

function obsOf(row: BalanceRow | undefined, ref: string, past = false) {
  if (!row) return null;
  const name = past && row.date === ref ? "이날" : relDay(row.date, ref);
  const label = row.filled
    ? name === "어제"
      ? FILLED_COPY.obsYesterday
      : name
        ? `${name} ${FILLED_COPY.obsDaySuffix}`
        : `${dayLabel(row.date)} ${FILLED_COPY.badge}`
    : `${name ?? dayLabel(row.date)} 관측`;
  return {
    label,
    eto: orDash(row.eto_mm, waterNumber),
    etc: orDash(row.etc_mm, waterNumber),
    rain: orDash(row.rain_mm, one),
  };
}

function card(
  c: Ctx,
  s: WaterStatus,
  dr: number | null,
  needIn: number | null,
  basis: string,
  obs: NowCard["obs"],
  forecast = true,
  filledBadge: string | null = null,
  filledNote: string | null = null,
): NowCard {
  const said = waterVerdict({
    status: s,
    needIn,
    forecast,
    past: c.date !== c.today,
    crop: c.crop ?? "apple",
    seasonStart: c.scenario.season_start,
    seasonEnd: c.scenario.season_end,
    date: c.date,
  });
  const mineText =
    c.mine && c.date === c.today ? farmVerdictText(s, needIn) : null;
  const verdict = mineText ? { ...said, text: mineText } : said;
  const active = dr != null && s !== "dormant";
  return {
    basis,
    filledBadge,
    filledNote,
    status: s,
    badges: [
      badge(s),
      ...(verdict.extra
        ? [{ status: "need" as const, label: verdict.extra }]
        : []),
    ],
    verdict,
    active,
    drMm: dr,
    rawMm: c.raw,
    tawMm: c.taw,
    gauge: active ? gauge(s, dr, c.raw, c.taw) : null,
    leftText: active && dr != null ? leftText(dr, c.raw) : null,
    obs,
  };
}

function startRowOf(c: Ctx, startDate: string) {
  return c.byDate.get(startDate) ?? c.balance.at(-1);
}

function nowToday(c: Ctx): NowCard | null {
  const last = c.balance.at(-1);
  const sm = c.summary;
  if (sm && c.run) {
    const first = firstMainDate(c.run.run_at, c.run.run_name);
    const k = sm.need_center_in;
    const needIn =
      k == null
        ? null
        : k === 0
          ? 0
          : daysBetween(c.today, addDays(first, k - 1));
    const st = status(sm.status_start);
    const startRow = startRowOf(c, sm.start_date);
    const startFilled = st !== "dormant" && (startRow?.filled ?? false);
    const basis =
      sm.start_date === c.today
        ? startFilled
          ? `오늘 예보까지 반영 (${FILLED_COPY.badge})`
          : "오늘 예보까지 반영"
        : sm.start_date === addDays(c.today, -1)
          ? observedBasis(sm.start_date, c.today, startFilled)
          : startFilled
            ? `${dayLabel(sm.start_date)} 기준 (${FILLED_COPY.badge})`
            : `${dayLabel(sm.start_date)} 기준`;
    const obs = obsOf(startRow, c.today);
    return card(
      c,
      st,
      sm.dr_start_mm,
      needIn,
      basis,
      obs,
      true,
      startFilled ? FILLED_COPY.badge : null,
      startFilled ? FILLED_COPY.noticeFromFilled : null,
    );
  }
  if (!last) return null;
  // 예보가 없으면(회차 없음) 어제까지의 값으로만 판정하고 앞날은 말하지 않는다 (결정 0011)
  const st = status(last.status);
  const isFilled = st !== "dormant" && last.filled;
  return card(
    c,
    st,
    last.dr_mm,
    null,
    observedBasis(last.date, c.today, isFilled),
    obsOf(last, c.today),
    false,
    isFilled ? FILLED_COPY.badge : null,
    isFilled ? FILLED_COPY.notice : null,
  );
}

/** 지난 날 다음 3일: 관측 물수지가 있으면 관측, 없으면 고른 회차의 예보. */
function nextDays(c: Ctx) {
  const fc = new Map(c.outlookRows.map((o) => [o.target_date, o]));
  return [1, 2, 3].map((j) => {
    const iso = addDays(c.date, j);
    return { j, iso, obs: c.byDate.get(iso), fc: fc.get(iso) };
  });
}

function nowPast(c: Ctx): NowCard | null {
  const row = c.byDate.get(c.date);
  if (!row) return null;
  const s = status(row.status);
  let needIn: number | null = s === "need" ? 0 : null;
  if (needIn == null) {
    for (const d of nextDays(c)) {
      const st = d.obs?.status ?? d.fc?.status;
      if (st === "need") {
        needIn = d.j;
        break;
      }
    }
  }
  const isFilled = s !== "dormant" && row.filled;
  return card(
    c,
    s,
    row.dr_mm,
    needIn,
    isFilled ? FILLED_COPY.pastDayBasis : "관측 물수지",
    obsOf(row, c.date, true),
    true,
    isFilled ? FILLED_COPY.badge : null,
    isFilled ? FILLED_COPY.notice : null,
  );
}

const REL_PAST = ["다음날", "이틀 뒤", "사흘 뒤"];

function fcDay(
  o: OutlookRow & { reference: boolean },
  rel: string,
): OutlookDay {
  const s = status(o.status);
  return {
    rel,
    date: dayLabel(o.target_date),
    iso: o.target_date,
    kind: o.reference ? "참고" : "예보",
    reference: o.reference,
    status: s,
    statusLabel: WATER_STATUS_LABEL[s],
    etcLabel: "작물이 쓸 물",
    etc: orDash(o.etc_mm, waterTons),
    rainLabel: "예상 비 (확률)",
    rain:
      o.rain_fcst_mm == null
        ? DASH
        : `${mm(o.rain_fcst_mm)} mm${o.pop_pct == null ? "" : ` (${mm(o.pop_pct)}%)`}`,
    dr: orDash(o.dr_center_mm, waterTons),
  };
}

function obsDay(b: BalanceRow, rel: string): OutlookDay {
  const s = status(b.status);
  return {
    rel,
    date: dayLabel(b.date),
    iso: b.date,
    kind: b.filled && s !== "dormant" ? FILLED_COPY.badge : "관측",
    reference: false,
    status: s,
    statusLabel: WATER_STATUS_LABEL[s],
    etcLabel: "작물이 쓴 물",
    etc: orDash(b.etc_mm, waterTons),
    rainLabel: "내린 비",
    rain: orDash(b.rain_mm, (v) => `${one(v)} mm`),
    dr: orDash(b.dr_mm, waterTons),
  };
}

function runsSeg(c: Ctx) {
  const have = new Map(c.todays.map((r) => [runHour(r), r]));
  const sel = c.run ? runHour(c.run) : null;
  const selIsToday = c.run ? have.get(runHour(c.run)) === c.run : false;
  if (have.size === 0) return [];
  return (["02", "17"] as const).map((hour) => ({
    hour,
    available: have.has(hour),
    selected: selIsToday && sel === hour,
  }));
}

/** 권장 관수량. 괄호 "(공급 ○톤)"은 한 덩어리로 줄이 바뀐다 (이슈 #221). */
function adviceText(
  net: number | null,
  gross: number | null,
  mine: MineOptions | undefined,
): string | null {
  if (net == null) return null;
  const text =
    gross == null
      ? `1,000㎡당 ${waterTons(net)}`
      : `1,000㎡당 ${waterTons(net)} (공급${NBSP}${waterTons(gross)})`;
  return mine ? advisedWithFarm(text, net, mine.areaM2) : text;
}

function outlookToday(c: Ctx): OutlookCard | null {
  const sm = c.summary;
  if (!c.run || !sm || c.outlookRows.length === 0) return null;
  const dormant = sm.status_start === "dormant";
  const startRow = startRowOf(c, sm.start_date);
  const startFilled = !dormant && (startRow?.filled ?? false);
  const firstDate = firstMainDate(c.run.run_at, c.run.run_name);
  const horizon = sm.horizon_days;
  const need = needDay({
    center: sm.need_center_in,
    early: sm.need_early_in,
    late: sm.need_late_in,
    firstDate,
    today: c.today,
    horizon,
  });
  const net = sm.advice_net_mm;
  const gross = sm.advice_gross_mm;
  return {
    basis: `${runHour(c.run)}시 예보 기준`,
    filledBadge: startFilled ? FILLED_COPY.badge : null,
    filledNote: startFilled ? FILLED_COPY.noticeFromFilled : null,
    runs: runsSeg(c),
    // 휴면기·작기 아님에는 관수 필요 예상일을 보이지 않는다
    need: dormant ? null : need,
    advice: adviceText(net, gross, c.mine),
    days: markOutlookDays(c.outlookRows, horizon).map((o) =>
      fcDay(o, relDay(o.target_date, c.today) ?? dayLabel(o.target_date)),
    ),
  };
}

function outlookPast(c: Ctx): OutlookCard | null {
  const days = nextDays(c).flatMap((d) => {
    const rel = REL_PAST[d.j - 1];
    if (d.obs) return [obsDay(d.obs, rel)];
    if (d.fc) return [fcDay({ ...d.fc, reference: false }, rel)];
    return [];
  });
  if (days.length === 0) return null;
  const startRow = c.byDate.get(c.date);
  const startFilled = Boolean(
    startRow && status(startRow.status) !== "dormant" && startRow.filled,
  );
  const hasForecast = days.some((d) => d.kind === "예보" || d.kind === "참고");
  const hasFilled =
    startFilled || days.some((d) => d.kind === FILLED_COPY.badge);
  return {
    basis:
      hasForecast && c.run ? `관측 + ${runHour(c.run)}시 예보` : "관측값 기준",
    filledBadge: hasFilled ? FILLED_COPY.badge : null,
    filledNote: hasFilled
      ? hasForecast
        ? FILLED_COPY.noticeFromFilled
        : FILLED_COPY.notice
      : null,
    runs: [],
    need: null,
    advice: null,
    days,
  };
}
