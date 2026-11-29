import type { SupabaseClient } from "@supabase/supabase-js";

import type { TawRaw } from "@/domain/farm-settings";

/**
 * 농장 설정 화면이 읽는 **공개 사전** (이슈 #218, 결정 0078). 값은 DB 그대로다.
 * 실패하면 `{ ok: false }` — 던지지 않는다.
 */
export type FarmSeason = {
  seasonTypeId: string;
  cropId: string;
  name: string;
  /** 작형 기본 시작일 "MM-DD" (없을 수 있다). */
  startMmdd: string | null;
};

export type FarmDictionary = {
  seasons: FarmSeason[];
  crops: Record<string, { name: string; zrM: number; p: number }>;
  soils: { code: string; name: string; fc: number; wp: number }[];
  methods: {
    code: string;
    name: string;
    note: string;
    efficiency: number;
    isDefault: boolean;
  }[];
  /** 올해 기본 계산 조건의 최대 저장량 · 관수 시작점. 키 `${stn_id}|${season_type_id}`. */
  base: Record<string, TawRaw>;
};

type Row = Record<string, unknown>;

async function rows(
  query: PromiseLike<{ data: unknown; error: { code?: string } | null }>,
  table: string,
): Promise<Row[]> {
  const { data, error } = await query;
  if (error) throw new Error(`${table} 읽기 실패 (${error.code ?? "?"})`);
  return (data ?? []) as Row[];
}

const SEASON_DAYS = ["l_ini_d", "l_dev_d", "l_mid_d", "l_late_d"] as const;

async function seasonsOf(client: SupabaseClient): Promise<FarmSeason[]> {
  const all = await rows(
    client
      .from("crop_seasons")
      .select(
        `season_type_id, crop_id, name_ko, start_mmdd, farm_open, ${SEASON_DAYS.join(", ")}`,
      )
      .order("season_type_id"),
    "crop_seasons",
  );
  // 농장에서 열려 있고(`farm_open`) 단계 일수 넷이 모두 있는 작형만
  return all
    .filter(
      (r) => r.farm_open === true && SEASON_DAYS.every((k) => r[k] != null),
    )
    .map((r) => ({
      seasonTypeId: String(r.season_type_id),
      cropId: String(r.crop_id),
      name: String(r.name_ko),
      startMmdd: typeof r.start_mmdd === "string" ? r.start_mmdd : null,
    }));
}

export async function readFarmSeasons(
  client: SupabaseClient,
): Promise<{ ok: true; seasons: FarmSeason[] } | { ok: false }> {
  try {
    return { ok: true, seasons: await seasonsOf(client) };
  } catch (error) {
    console.error("[farm] 작형 사전 읽기 실패:", error);
    return { ok: false };
  }
}

export async function readFarmDictionary(
  client: SupabaseClient,
  year: number,
): Promise<{ ok: true; dictionary: FarmDictionary } | { ok: false }> {
  try {
    const seasons = await seasonsOf(client);
    const [crops, soils, methods, scenarios] = await Promise.all([
      rows(client.from("crops").select("crop_id, name_ko, zr_m, p"), "crops"),
      rows(
        client
          .from("soil_types")
          .select("soil_code, name_ko, fc, wp, sort_order")
          .order("sort_order"),
        "soil_types",
      ),
      rows(
        client
          .from("irrigation_methods")
          .select(
            "method_code, name_ko, note, efficiency, is_default, sort_order",
          )
          .order("sort_order"),
        "irrigation_methods",
      ),
      rows(
        client
          .from("scenarios")
          .select("stn_id, season_type_id, taw_mm, raw_mm")
          .eq("season_year", year)
          .eq("is_default", true)
          .in(
            "season_type_id",
            seasons.map((s) => s.seasonTypeId),
          )
          .limit(1000),
        "scenarios",
      ),
    ]);
    return {
      ok: true,
      dictionary: {
        seasons,
        crops: Object.fromEntries(
          crops.map((r) => [
            String(r.crop_id),
            { name: String(r.name_ko), zrM: Number(r.zr_m), p: Number(r.p) },
          ]),
        ),
        soils: soils.map((r) => ({
          code: String(r.soil_code),
          name: String(r.name_ko),
          fc: Number(r.fc),
          wp: Number(r.wp),
        })),
        methods: methods.map((r) => ({
          code: String(r.method_code),
          name: String(r.name_ko),
          note: String(r.note),
          efficiency: Number(r.efficiency),
          isDefault: r.is_default === true,
        })),
        base: Object.fromEntries(
          scenarios.map((r) => [
            `${r.stn_id}|${r.season_type_id}`,
            { taw: Number(r.taw_mm), raw: Number(r.raw_mm) },
          ]),
        ),
      },
    };
  } catch (error) {
    console.error("[farm] 사전 읽기 실패:", error);
    return { ok: false };
  }
}
