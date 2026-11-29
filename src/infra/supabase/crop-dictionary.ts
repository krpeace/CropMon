import type { SupabaseClient } from "@supabase/supabase-js";

import type { StageDays } from "@/domain/crop-settings";

/** 작물 설정이 읽는 **공개 사전** (이슈 #219, 결정 0079). 단계 일수가 모두 있는 작형만. */
export type CropSeason = {
  seasonTypeId: string;
  cropId: string;
  name: string;
  startMmdd: string | null;
  days: StageDays;
  stageLabels: string[];
  /** 시작 사건 이름 ("싹 튼 날" …). */
  startEvent: string;
  stageEditable: boolean;
};

export type KcSet = {
  kcSetId: string;
  /** 주소창 `?kc=` 번호 (DB `set_no`). */
  setNo: number;
  cropId: string;
  name: string;
  note: string;
  isDefault: boolean;
  ini: number;
  mid: number;
  end: number;
};

export type CropDictionary = { seasons: CropSeason[]; kcSets: KcSet[] };

type Row = Record<string, unknown>;

const DAYS = ["l_ini_d", "l_dev_d", "l_mid_d", "l_late_d"] as const;

export async function readCropDictionary(
  client: SupabaseClient,
): Promise<{ ok: true; dictionary: CropDictionary } | { ok: false }> {
  try {
    const [seasons, kcSets] = await Promise.all([
      client
        .from("crop_seasons")
        .select(
          `season_type_id, crop_id, name_ko, start_mmdd, ${DAYS.join(", ")}, stage_labels, start_event_label, stage_editable`,
        )
        .order("season_type_id"),
      client
        .from("crop_kc_sets")
        .select(
          "kc_set_id, crop_id, set_no, name_ko, note, is_default, kc_ini, kc_mid, kc_end",
        )
        .order("set_no"),
    ]);
    if (seasons.error || kcSets.error) {
      throw new Error((seasons.error ?? kcSets.error)?.code ?? "?");
    }
    return {
      ok: true,
      dictionary: {
        seasons: ((seasons.data ?? []) as unknown as Row[])
          .filter((r) => DAYS.every((k) => r[k] != null))
          .map((r) => ({
            seasonTypeId: String(r.season_type_id),
            cropId: String(r.crop_id),
            name: String(r.name_ko),
            startMmdd: typeof r.start_mmdd === "string" ? r.start_mmdd : null,
            days: DAYS.map((k) => Number(r[k])) as StageDays,
            stageLabels: Array.isArray(r.stage_labels)
              ? r.stage_labels.map(String)
              : [],
            startEvent:
              typeof r.start_event_label === "string"
                ? r.start_event_label
                : "시작한 날",
            stageEditable: r.stage_editable === true,
          })),
        kcSets: ((kcSets.data ?? []) as Row[]).map((r) => ({
          kcSetId: String(r.kc_set_id),
          setNo: Number(r.set_no),
          cropId: String(r.crop_id),
          name: String(r.name_ko),
          note: typeof r.note === "string" ? r.note : "",
          isDefault: r.is_default === true,
          ini: Number(r.kc_ini),
          mid: Number(r.kc_mid),
          end: Number(r.kc_end),
        })),
      },
    };
  } catch (error) {
    console.error("[crop] 사전 읽기 실패:", error);
    return { ok: false };
  }
}
