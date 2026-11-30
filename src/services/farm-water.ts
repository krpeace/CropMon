/**
 * 내 농장 물 화면 (이슈 #221, 결정 0081). 어느 DB 값을 보여 줄지 고르고 화면용으로 정리한다. **계산하지 않는다.**
 * - 내 농장 값 · 계산 반영 중: 농장 표(`farm_water_*`). 기본 조건 값: 같은 지점 · 재배 방식의 공개 표.
 * - 고르는 것은 날짜 · 시각 비교뿐이다(`farmWaterState`). 판정 상태는 DB `status`.
 */
import type { CalcPhase, CalcTimes } from "@/domain/calc-progress";
import { stageNameOn } from "@/domain/farm-context";
import type { StageDays } from "@/domain/crop-settings";
import {
  baseNote,
  calcPhase,
  confirmCopy,
  consumptionCard,
  farmWaterState,
  offseasonCopy,
  reflectingNote,
  showStartConfirm,
  startChangedCopy,
  type ConsumptionCard,
  type FarmSeasonLine,
  type FarmWaterKind,
} from "@/domain/farm-water";
import {
  CROP_LABEL,
  DEFAULT_SOIL,
  SOIL_LABEL,
  type Selection,
} from "@/domain/selection";
import { koreanDate, type WaterQuery } from "@/domain/water-outlook";
import type { WaterStatus } from "@/domain/water-status";
import type { FarmCurveRow } from "@/infra/supabase/crop";
import type {
  FarmDailyRow,
  FarmWaterSource,
} from "@/infra/supabase/farm-water";
import type { WaterSource } from "@/infra/supabase/water-source";

import type { Station } from "./shell";
import { buildCropView, farmMeta, getWaterView, type WaterView } from "./water";

export type FarmWaterInput = {
  /** 내 농장의 지점 · 작물 · 재배 방식 (작목 농장만 — 작물 공통은 지금 화면을 그대로 쓴다). */
  selection: Selection & { crop: "apple" | "cabbage" };
  station: Station;
  query: WaterQuery;
  /** 농장 토성 이름. */
  soilName: string;
  areaM2: number | null;
  /** DB `crop_seasons.start_event_label`. */
  startEvent: string;
  /** 매년 작기 시작일 "MM-DD". */
  yearlyMmdd: string | null;
  /** 농장 단계 일수, 없으면 작형 기본. */
  stageDays: StageDays | null;
  stageLabels: readonly string[];
};

export type StartConfirm = {
  title: string;
  sub: string;
  /** 아래는 [다른 날이었어요] 시트가 쓴다. */
  cropName: string;
  startEvent: string;
  yearlyMmdd: string | null;
  start: string;
  today: string;
};

export type FarmWaterPayload = {
  state: FarmWaterKind;
  /** 계산 반영 중 (화면은 이때만 다시 읽는다). */
  pending: boolean;
  /** 계산 상태. 끝남 알림이 쓴다 (이슈 #230). */
  calcPhase: CalcPhase;
  /** 다시 계산 요청 · 끝난 시각 (진행 부품, #239). */
  calcTimes: CalcTimes | null;
  /** 내 농장을 볼 때의 칩 점. `pending` = 회색. null = 지역 점 그대로. */
  dot: WaterStatus | "pending" | null;
  /** 본문 맨 위 상태 줄. */
  note: string | null;
  /** "올해만" 시작일을 바꾼 직후 — 판정 카드 자리. */
  startChanged: { title: string; sub: string } | null;
  /** 작기 전 — 판정 카드 자리. */
  offseason: { title: string; sub: string } | null;
  /** 작기 전의 돌아보기가 내 농장 값이 아닐 때의 표시. */
  reviewNote: string | null;
  confirm: StartConfirm | null;
  card: ConsumptionCard | null;
  /** 화면의 값을 계산한 토성. */
  /** `chosen` = 기본 조건 값일 때 농장에서 고른 흙 이름(말풍선이 언제 반영되는지 말하려고). */
  /** `seasonStart` = 작기 전일 때 다음 작기 시작일(그날 고른 흙이 반영된다). */
  soil: {
    basis: "farm" | "base";
    name: string;
    chosen?: string;
    seasonStart?: string;
  };
  view: WaterView;
};

export type FarmWaterDeps = {
  farm: FarmWaterSource;
  createPublicSource?: () => WaterSource;
  now?: () => Date;
};

const REVIEW_BASE = "기본 조건 값이에요 · 지난 작기의 내 농장 값은 아직 없어요";

const baseSoil = (chosen: string) => ({
  basis: "base" as const,
  name: SOIL_LABEL[DEFAULT_SOIL],
  chosen,
});

export async function buildFarmWater(
  input: FarmWaterInput,
  { farm, createPublicSource, now = () => new Date() }: FarmWaterDeps,
): Promise<FarmWaterPayload> {
  const at = now();
  const today = koreanDate(at.toISOString());
  const { selection, station, query } = input;

  const [calc, current, curve] = await Promise.all([
    farm.calc(),
    farm.currentSeason(today),
    farm.curve(),
  ]);
  const rows = current ? await farm.rows(current.seasonId, today) : [];
  const picked = farmWaterState({
    calc,
    season: current,
    today,
    hasRows: rows.some((r) => r.taw_mm !== null && r.raw_mm !== null),
  });

  /** 같은 지점 · 재배 방식의 기본 조건 값. */
  const baseView = async () => {
    const view = await getWaterView(selection, station, query, {
      createSource: createPublicSource,
      now: () => at,
      mine: { areaM2: null },
    });
    if (view.failed) throw new Error("[farm-water] 기본 조건 값 읽기 실패");
    return { ...view, cultivation: [] };
  };

  /** 농장 표로 만든 화면. 값이 모자라면 null. */
  const farmView = async (
    season: FarmSeasonLine,
    daily: FarmDailyRow[],
    latest: boolean,
  ): Promise<WaterView | null> => {
    // 최대 저장량 · 관수 시작점은 보는 날(없으면 가장 최근)의 DB 값
    const until = query.date ?? today;
    const sized = daily.filter((r) => r.taw_mm !== null && r.raw_mm !== null);
    const size = sized.filter((r) => r.date <= until).at(-1) ?? sized.at(-1);
    if (!size) return null;
    const [summary, outlookRows] = latest
      ? await Promise.all([farm.summary(), farm.outlook()])
      : [null, []];
    const run = summary ? await farm.run(summary.run_id) : null;
    return buildCropView({
      selection,
      today,
      query,
      meta: farmMeta(station, run, calc?.result === "ok" ? calc.doneAt : null),
      cultivation: [],
      scenarioId: "farm",
      scenario: {
        taw_mm: size.taw_mm!,
        raw_mm: size.raw_mm!,
        season_start: season.start,
        season_end: season.end,
      },
      balance: daily,
      outlookRows: run ? outlookRows : [],
      summary: run ? summary : null,
      run,
      todays: [],
      mine: { areaM2: input.areaM2 },
    });
  };

  const waiting = async () =>
    reflectingNote(picked.pending ? await farm.todayLogs(today) : []);
  const stageOn = (
    date: string,
    season: FarmSeasonLine | null,
    boundaries: FarmCurveRow | null,
  ) =>
    stageNameOn({
      today: date,
      season,
      curve: boundaries,
      days: input.stageDays,
      labels: input.stageLabels,
    });

  const none = {
    calcPhase: calcPhase(calc),
    calcTimes: calc
      ? { requestedAt: calc.requestedAt, doneAt: calc.doneAt }
      : null,
    startChanged: null,
    offseason: null,
    reviewNote: null,
    confirm: null,
    card: null,
  };

  if (picked.state === "offseason" && current) {
    const previous = await farm.previousSeason(today);
    const past = previous ? await farm.rows(previous.seasonId, today) : [];
    const own = previous ? await farmView(previous, past, false) : null;
    const review = own ?? (await baseView());
    // 지난 날을 고르면 돌아보기 자료의 그날 값을 보여 준다
    const lookingBack = query.date !== null && review.day !== null;
    return {
      ...none,
      state: "offseason",
      pending: picked.pending,
      dot: picked.pending ? "pending" : "dormant",
      note: picked.pending ? await waiting() : null,
      offseason: lookingBack
        ? null
        : offseasonCopy(selection.crop, current.start, today),
      reviewNote: own ? null : REVIEW_BASE,
      soil: own
        ? { basis: "farm", name: input.soilName }
        : { ...baseSoil(input.soilName), seasonStart: current.start },
      view: lookingBack
        ? review
        : { ...review, now: null, outlook: null, usedRow: null },
    };
  }

  const mine =
    picked.state !== "base" && current
      ? await farmView(current, rows, true)
      : null;
  const state: FarmWaterKind = mine ? picked.state : "base";
  const view = mine ?? (await baseView());
  const isToday = view.day?.isToday ?? query.date === null;

  const startChanged =
    picked.startChanged && current && isToday
      ? startChangedCopy(current.start)
      : null;
  const confirm =
    current &&
    isToday &&
    showStartConfirm({ crop: selection.crop, season: current, today })
      ? {
          ...confirmCopy(input.startEvent, current.start),
          cropName: CROP_LABEL[selection.crop],
          startEvent: input.startEvent,
          yearlyMmdd: input.yearlyMmdd,
          start: current.start,
          today,
        }
      : null;
  const row = view.usedRow ?? null;

  return {
    ...none,
    state,
    pending: picked.pending,
    dot: picked.pending
      ? "pending"
      : state === "farm"
        ? (view.now?.status ?? null)
        : null,
    note:
      state === "base"
        ? baseNote(picked.pending)
        : state === "reflecting"
          ? await waiting()
          : null,
    startChanged,
    confirm,
    card: startChanged
      ? null
      : consumptionCard({
          row,
          today,
          past: !isToday,
          stage: row ? stageOn(row.date, current, curve) : null,
        }),
    soil: mine
      ? { basis: "farm", name: input.soilName }
      : baseSoil(input.soilName),
    view,
  };
}
