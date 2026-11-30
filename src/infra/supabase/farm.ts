import type { SupabaseClient } from "@supabase/supabase-js";

import type { CalcPhase, CalcTimes } from "@/domain/calc-progress";
import type {
  AreaUnit,
  FarmInput,
  FarmRow,
  SoilSource,
  TawRaw,
} from "@/domain/farm-settings";
import { calcPhase } from "@/domain/farm-water";

import { logAuthError } from "./auth-log";

/**
 * 회원의 농장 읽기 · 쓰기 (이슈 #218, 결정 0078). Next.js 를 모른다(결정 0033) — **로그인한 사람의 쿠키 세션 클라이언트**를 받는다.
 * 자기 줄만 보이고 쓸 수 있는 것은 DB 의 RLS · 열 권한이 지킨다. `user_id` 는 보내지 않는다(DB 기본값 `auth.uid()`).
 * 서버 기록에는 단계와 오류 코드만 — 주소 · 좌표 · 면적 · 원문 오류는 남기지 않는다.
 */
const FARM_COLUMNS =
  "farm_id, name, address, bjd_code, lat, lon, stn_id, soil_code, soil_source, irrigated_area_m2, area_input_unit, crop_id, season_type_id, season_start_mmdd, irrigation_method, zr_m";

export type SavedFarm = {
  farmId: string;
  input: FarmInput;
  /** 매년 작기 시작일 "MM-DD" (없으면 미정). */
  startMmdd: string | null;
};

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const str = (v: unknown): string | null => (typeof v === "string" ? v : null);

export function farmFromRow(row: Record<string, unknown>): SavedFarm {
  return {
    farmId: String(row.farm_id),
    startMmdd: str(row.season_start_mmdd),
    input: {
      name: str(row.name) ?? "",
      address: str(row.address) ?? "",
      bjdCode: str(row.bjd_code),
      lat: num(row.lat),
      lon: num(row.lon),
      stnId: String(row.stn_id),
      cropId: String(row.crop_id),
      seasonTypeId: str(row.season_type_id),
      areaM2: num(row.irrigated_area_m2) ?? 0,
      areaUnit: (row.area_input_unit as AreaUnit) ?? "m2",
      soilCode: String(row.soil_code),
      soilSource: (row.soil_source as SoilSource) ?? "default",
      irrigationMethod: String(row.irrigation_method),
      zrM: num(row.zr_m),
    },
  };
}

/** 자기 농장 한 줄 (1/1 에는 회원 1명 = 농장 1개). */
export async function readMyFarm(
  client: SupabaseClient,
): Promise<{ ok: true; farm: SavedFarm | null } | { ok: false }> {
  try {
    const { data, error } = await client
      .from("farms")
      .select(FARM_COLUMNS)
      .maybeSingle();
    if (error) {
      logAuthError("farm/read", error.code);
      return { ok: false };
    }
    return {
      ok: true,
      farm: data ? farmFromRow(data as Record<string, unknown>) : null,
    };
  } catch {
    logAuthError("farm/read");
    return { ok: false };
  }
}

export type WriteResult = "ok" | "exists" | "rejected" | "no-row" | "error";

/** DB 가 값 · 권한을 거절한 코드: check · 외래키 · not null · 권한(RLS · 동의 전) · 글자 모양. */
const REJECTED = new Set([
  "23514",
  "23503",
  "23502",
  "42501",
  "22023",
  "22P02",
]);

function failure(step: string, code: string | undefined): WriteResult {
  logAuthError(step, code);
  if (code === "23505") return "exists";
  return code && REJECTED.has(code) ? "rejected" : "error";
}

export async function insertFarm(
  client: SupabaseClient,
  row: FarmRow,
): Promise<WriteResult> {
  try {
    const { error } = await client.from("farms").insert(row).select("farm_id");
    return error ? failure("farm/insert", error.code) : "ok";
  } catch {
    return failure("farm/insert", undefined);
  }
}

export async function updateFarm(
  client: SupabaseClient,
  farmId: string,
  row: FarmRow,
): Promise<WriteResult> {
  try {
    const { data, error } = await client
      .from("farms")
      .update(row)
      .eq("farm_id", farmId)
      .select("farm_id");
    if (error) return failure("farm/update", error.code);
    return Array.isArray(data) && data.length > 0 ? "ok" : "no-row";
  } catch {
    return failure("farm/update", undefined);
  }
}

export type CalcStatus = {
  /** 반영 중 · ok · failed. 읽지 못했거나 알 수 없으면 `unknown` — "끝남"으로 치지 않는다. */
  phase: CalcPhase;
  /** 마지막 **성공한** 계산이 끝난 시각. 실패 · 기록 없음이면 null(실패 회차의 시각은 숫자의 계산 날짜가 아니다). */
  calculatedAt: string | null;
  /** 다시 계산 요청 · 끝난 시각 그대로 (진행 부품의 흐른 · 걸린 시간, #239). 줄이 없으면 null. */
  times: CalcTimes | null;
};

const NO_STATUS: CalcStatus = {
  phase: "unknown",
  calculatedAt: null,
  times: null,
};

export async function readCalcStatus(
  client: SupabaseClient,
  farmId: string,
): Promise<CalcStatus> {
  try {
    const { data, error } = await client
      .from("farm_calc_status")
      .select("requested_at, done_at, result")
      .eq("farm_id", farmId)
      .maybeSingle();
    if (error) {
      logAuthError("farm/calc-status", error.code);
      return NO_STATUS;
    }
    const row = data as {
      requested_at?: string;
      done_at?: string;
      result?: string;
    } | null;
    return {
      phase: calcPhase(
        row && {
          requestedAt: row.requested_at ?? null,
          doneAt: row.done_at ?? null,
          result: row.result ?? null,
        },
      ),
      calculatedAt: row?.result === "ok" ? (row.done_at ?? null) : null,
      times: row
        ? { requestedAt: row.requested_at ?? null, doneAt: row.done_at ?? null }
        : null,
    };
  } catch {
    logAuthError("farm/calc-status");
    return NO_STATUS;
  }
}

/** 오늘 이하에서 값이 있는 가장 최근 줄의 최대 저장량 · 관수 시작점(DB 값 그대로)과 그 줄의 날짜. 없으면 null. */
export async function readLatestFarmWater(
  client: SupabaseClient,
  farmId: string,
  today: string,
): Promise<(TawRaw & { date: string }) | null> {
  try {
    const { data, error } = await client
      .from("farm_water_daily")
      .select("date, taw_mm, raw_mm")
      .eq("farm_id", farmId)
      .lte("date", today)
      .not("taw_mm", "is", null)
      .order("date", { ascending: false })
      .limit(1);
    if (error) {
      logAuthError("farm/water", error.code);
      return null;
    }
    const row = (data ?? [])[0] as
      { date: string; taw_mm: unknown; raw_mm: unknown } | undefined;
    const taw = num(row?.taw_mm);
    const raw = num(row?.raw_mm);
    return !row || taw === null || raw === null
      ? null
      : { taw, raw, date: row.date };
  } catch {
    logAuthError("farm/water");
    return null;
  }
}
