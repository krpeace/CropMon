import type { SupabaseClient } from "@supabase/supabase-js";

import type { FarmCalc, FarmSeasonLine } from "@/domain/farm-water";

import { readFarmCurve, type FarmCurveRow } from "./crop";
import {
  COLUMNS,
  nums,
  TIMEOUT_MS,
  unwrap,
  type BalanceRow,
  type OutlookRow,
  type Result,
  type RunRow,
  type SummaryRow,
} from "./water-source";

/**
 * 물 화면이 읽는 **회원의 농장 표** (이슈 #221, 결정 0081). Next.js 를 모른다(결정 0033) — 로그인한 사람의 쿠키 세션 클라이언트를
 * 받는다. 자기 농장 줄만 보이는 것은 DB 의 RLS 가 지킨다. 읽기만 한다.
 * 읽기에 실패하면 던진다(부르는 경로가 502 로 답하고 화면은 기본 조건 값을 둔다). 오류에는 표 이름만 — 개인 값은 남기지 않는다.
 */
export type FarmDailyRow = BalanceRow & {
  taw_mm: number | null;
  raw_mm: number | null;
};

export type FarmWaterSource = {
  calc(): Promise<FarmCalc | null>;
  /** 단계 경계 날짜. 못 읽으면 null (단계 이름은 일수 더하기로 대신한다). */
  curve(): Promise<FarmCurveRow | null>;
  /** 지금 작기 줄 = 끝이 오늘 이후인 것 가운데 시작이 가장 이른 줄. */
  currentSeason(today: string): Promise<FarmSeasonLine | null>;
  /** 끝난 작기 줄 가운데 가장 최근 것. */
  previousSeason(today: string): Promise<FarmSeasonLine | null>;
  /** 그 작기 줄의 관측 물수지, 날짜 순, 그날까지. */
  rows(seasonId: string, until: string): Promise<FarmDailyRow[]>;
  outlook(): Promise<OutlookRow[]>;
  summary(): Promise<(SummaryRow & { run_id: number }) | null>;
  run(runId: number): Promise<RunRow | null>;
  /** 오늘 관수 기록의 양(L)들. */
  todayLogs(today: string): Promise<number[]>;
};

export const FARM_COLUMNS = {
  farm_calc_status: "requested_at,done_at,result",
  farm_seasons:
    "farm_season_id,start_date,end_date,start_source,start_confirmed_at",
  farm_water_daily: `${COLUMNS.water_balance_daily},taw_mm,raw_mm`,
  farm_water_outlook: COLUMNS.water_outlook,
  farm_water_outlook_summary: `run_id,${COLUMNS.water_outlook_summary}`,
  irrigation_logs: "volume_l",
} as const;

const TEXT = [
  "date",
  "target_date",
  "start_date",
  "status",
  "run_name",
  "result",
];

type SeasonDbRow = {
  farm_season_id: unknown;
  start_date: string;
  end_date: string;
  start_source: string;
  start_confirmed_at: string | null;
};

const seasonLine = (r: SeasonDbRow | undefined): FarmSeasonLine | null =>
  r
    ? {
        seasonId: String(r.farm_season_id),
        start: r.start_date,
        end: r.end_date,
        source: r.start_source,
        confirmedAt: r.start_confirmed_at ?? null,
      }
    : null;

export function createFarmWaterSource(
  client: SupabaseClient,
  farmId: string,
): FarmWaterSource {
  const signal = () => AbortSignal.timeout(TIMEOUT_MS);
  const rowsOf = async <T extends object>(
    table: string,
    r: PromiseLike<unknown>,
  ) => unwrap(table, (await r) as Result<T[]>).map((x) => nums(x, TEXT));
  const from = <K extends keyof typeof FARM_COLUMNS>(table: K) =>
    client
      .from(table)
      .select(FARM_COLUMNS[table] as string)
      .eq("farm_id", farmId);
  const seasons = async (query: PromiseLike<unknown>) =>
    seasonLine(
      unwrap("farm_seasons", (await query) as Result<SeasonDbRow[]>)[0],
    );

  return {
    calc: async () => {
      const [row] = unwrap(
        "farm_calc_status",
        (await from("farm_calc_status")
          .limit(1)
          .retry(false)
          .abortSignal(signal())) as unknown as Result<
          {
            requested_at: string | null;
            done_at: string | null;
            result: string | null;
          }[]
        >,
      );
      return row
        ? {
            requestedAt: row.requested_at,
            doneAt: row.done_at,
            result: row.result,
          }
        : null;
    },
    curve: () => readFarmCurve(client, farmId),
    currentSeason: (today) =>
      seasons(
        from("farm_seasons")
          .gte("end_date", today)
          .order("start_date")
          .limit(1)
          .retry(false)
          .abortSignal(signal()),
      ),
    previousSeason: (today) =>
      seasons(
        from("farm_seasons")
          .lt("end_date", today)
          .order("end_date", { ascending: false })
          .limit(1)
          .retry(false)
          .abortSignal(signal()),
      ),
    rows: (seasonId, until) =>
      rowsOf<FarmDailyRow>(
        "farm_water_daily",
        from("farm_water_daily")
          .eq("farm_season_id", seasonId)
          .lte("date", until)
          .order("date")
          .limit(400)
          .retry(false)
          .abortSignal(signal()),
      ),
    outlook: () =>
      rowsOf<OutlookRow>(
        "farm_water_outlook",
        from("farm_water_outlook")
          .order("lead_day")
          .limit(10)
          .retry(false)
          .abortSignal(signal()),
      ),
    summary: async () =>
      (
        await rowsOf<SummaryRow & { run_id: number }>(
          "farm_water_outlook_summary",
          from("farm_water_outlook_summary")
            .limit(1)
            .retry(false)
            .abortSignal(signal()),
        )
      )[0] ?? null,
    run: async (runId) =>
      (
        await rowsOf<RunRow>(
          "forecast_runs",
          client
            .from("forecast_runs")
            .select(COLUMNS.forecast_runs)
            .eq("run_id", runId)
            .limit(1)
            .retry(false)
            .abortSignal(signal()),
        )
      )[0] ?? null,
    todayLogs: async (today) =>
      (
        await rowsOf<{ volume_l: number }>(
          "irrigation_logs",
          from("irrigation_logs")
            .eq("date", today)
            .limit(100)
            .retry(false)
            .abortSignal(signal()),
        )
      ).map((r) => r.volume_l),
  };
}
