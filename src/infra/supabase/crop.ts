import type { SupabaseClient } from "@supabase/supabase-js";

import type { CalcPhase } from "@/domain/calc-progress";
import type { StageDays } from "@/domain/crop-settings";
import { calcPhase } from "@/domain/farm-water";

import { logAuthError } from "./auth-log";

/**
 * 작물 설정이 쓰는 회원 자료 (이슈 #219, 결정 0079). Next.js 를 모른다(결정 0033) — 로그인한 사람의 쿠키 세션 클라이언트를 받는다.
 * 서버 기록에는 단계와 오류 코드만. 던지지 않는다.
 */
export type CropFarm = {
  farmId: string;
  cropId: string;
  seasonTypeId: string | null;
  stnId: string;
  /** null = 작물 기본 재배 방식. */
  kcSetId: string | null;
  /** null = 작형 기본 일수. */
  stageDays: StageDays | null;
  /** 매년 작기 시작일 "MM-DD". */
  yearlyMmdd: string | null;
};

export type CurrentSeason = {
  seasonId: string;
  start: string;
  end: string;
  source: "default" | "yearly" | "this_year";
};

/** `farm_calc_status` 의 물 계수 곡선 칸. */
export type FarmCurveRow = {
  pending: boolean;
  phase: CalcPhase;
  /** 마지막 **성공한** 계산이 끝난 시각. */
  calculatedAt: string | null;
  seasonId: string | null;
  ini: number | null;
  mid: number | null;
  endKc: number | null;
  midFinal: boolean;
  endFinal: boolean;
  dev: string | null;
  midStart: string | null;
  late: string | null;
  seasonEnd: string | null;
};

type Row = Record<string, unknown>;

const str = (v: unknown): string | null => (typeof v === "string" ? v : null);
const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export async function readCropFarm(
  client: SupabaseClient,
): Promise<{ ok: true; farm: CropFarm | null } | { ok: false }> {
  try {
    const { data, error } = await client
      .from("farms")
      .select(
        "farm_id, crop_id, season_type_id, stn_id, kc_set_id, season_start_mmdd, l_ini_d, l_dev_d, l_mid_d, l_late_d",
      )
      .maybeSingle();
    if (error) {
      logAuthError("crop/read-farm", error.code);
      return { ok: false };
    }
    if (!data) return { ok: true, farm: null };
    const r = data as Row;
    const days = [r.l_ini_d, r.l_dev_d, r.l_mid_d, r.l_late_d].map(num);
    return {
      ok: true,
      farm: {
        farmId: String(r.farm_id),
        cropId: String(r.crop_id),
        seasonTypeId: str(r.season_type_id),
        stnId: String(r.stn_id),
        kcSetId: str(r.kc_set_id),
        stageDays: days.every((d) => d !== null) ? (days as StageDays) : null,
        yearlyMmdd: str(r.season_start_mmdd),
      },
    };
  } catch {
    logAuthError("crop/read-farm");
    return { ok: false };
  }
}

/** "지금 작기 줄" = DB 의 정의(`farm_current_season`): 끝이 오늘 이후인 줄 가운데 시작이 가장 이른 줄. */
export async function readCurrentSeason(
  client: SupabaseClient,
  farmId: string,
  today: string,
): Promise<CurrentSeason | null> {
  try {
    const { data, error } = await client
      .from("farm_seasons")
      .select("farm_season_id, start_date, end_date, start_source")
      .eq("farm_id", farmId)
      .gte("end_date", today)
      .order("start_date")
      .limit(1);
    if (error) {
      logAuthError("crop/read-season", error.code);
      return null;
    }
    const r = (data ?? [])[0] as Row | undefined;
    return r
      ? {
          seasonId: String(r.farm_season_id),
          start: String(r.start_date),
          end: String(r.end_date),
          source: r.start_source as CurrentSeason["source"],
        }
      : null;
  } catch {
    logAuthError("crop/read-season");
    return null;
  }
}

export async function readFarmCurve(
  client: SupabaseClient,
  farmId: string,
): Promise<FarmCurveRow | null> {
  try {
    const { data, error } = await client
      .from("farm_calc_status")
      .select(
        "requested_at, done_at, result, kc_ini, kc_mid_adj, kc_end_adj, kc_mid_final, kc_end_final, dev_start, mid_start, late_start, season_end, curve_farm_season_id",
      )
      .eq("farm_id", farmId)
      .maybeSingle();
    if (error) {
      logAuthError("crop/read-curve", error.code);
      return null;
    }
    if (!data) return null;
    const r = data as Row;
    const requested = str(r.requested_at);
    const done = str(r.done_at);
    const phase = calcPhase({
      requestedAt: requested,
      doneAt: done,
      result: str(r.result),
    });
    return {
      pending: phase === "pending",
      phase,
      calculatedAt: r.result === "ok" ? done : null,
      seasonId: str(r.curve_farm_season_id),
      ini: num(r.kc_ini),
      mid: num(r.kc_mid_adj),
      endKc: num(r.kc_end_adj),
      midFinal: r.kc_mid_final === true,
      endFinal: r.kc_end_final === true,
      dev: str(r.dev_start),
      midStart: str(r.mid_start),
      late: str(r.late_start),
      seasonEnd: str(r.season_end),
    };
  } catch {
    logAuthError("crop/read-curve");
    return null;
  }
}

/** 지금 작기 안의 관수 기록 날짜들 (작기 밖 경고용). 못 읽으면 빈 목록. */
export async function readIrrigationDates(
  client: SupabaseClient,
  farmId: string,
  from: string,
  to: string,
): Promise<string[]> {
  try {
    const { data, error } = await client
      .from("irrigation_logs")
      .select("date")
      .eq("farm_id", farmId)
      .gte("date", from)
      .lte("date", to)
      .limit(1000);
    if (error) {
      logAuthError("crop/read-logs", error.code);
      return [];
    }
    return ((data ?? []) as Row[]).map((r) => String(r.date));
  } catch {
    logAuthError("crop/read-logs");
    return [];
  }
}

export type SeasonRpcResult =
  { ok: true } | { ok: false; code: string | null; message: string | null };

/** 거절 이유는 `code` · `message` 그대로 돌려준다(화면 말은 domain 이 정한다). */
async function seasonRpc(
  client: SupabaseClient,
  step: string,
  name: string,
  args?: Record<string, string>,
): Promise<SeasonRpcResult> {
  try {
    const { error } = await client.rpc(name, args);
    if (error) {
      logAuthError(step, error.code);
      return {
        ok: false,
        code: error.code ?? null,
        message: error.message ?? null,
      };
    }
    return { ok: true };
  } catch {
    logAuthError(step);
    return { ok: false, code: null, message: null };
  }
}

/** "올해만" 시작일. */
export const setThisSeasonStart = (client: SupabaseClient, start: string) =>
  seasonRpc(client, "crop/this-year", "set_this_season_start", {
    p_start: start,
  });

/** 확인 줄의 [맞아요] — 확인한 시각만 남긴다 (이슈 #221). */
export const confirmThisSeasonStart = (client: SupabaseClient) =>
  seasonRpc(client, "crop/confirm-start", "confirm_this_season_start");
