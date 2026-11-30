import type { SupabaseClient } from "@supabase/supabase-js";

import type { FarmInput } from "@/domain/farm-settings";
import { CROP_LABEL, type Selection } from "@/domain/selection";
import { CROP_DB_ID, koreanDate } from "@/domain/water-outlook";
import {
  readCalcStatus,
  readLatestFarmWater,
  readMyFarm,
} from "@/infra/supabase/farm";
import { readBowlLookup } from "@/infra/supabase/bowl-lookup";
import { readFarmDictionary } from "@/infra/supabase/farm-dictionary";
import { STATIONS } from "@/infra/stations";

import type { FarmSettingsMode, FarmSettingsView } from "./farm-view";

export { monthDayText } from "./farm-view";
export type { FarmSettingsMode, FarmSettingsView } from "./farm-view";

/**
 * 농장 설정 화면에 줄 값 만들기 (이슈 #218, 결정 0078). 숫자(최대 저장량 · 관수 시작점)는 **DB 값 그대로** 옮긴다.
 */

/** 화면 작물(주소창) → 1/1 에 농장에서 여는 작형. */
const SEASON_OF: Partial<Record<Selection["crop"], string>> = {
  apple: "apple-main",
  cabbage: "kimchi_cabbage-summer",
};

export function draftFarm(
  selection: Pick<Selection, "stationId" | "crop">,
  mode: FarmSettingsMode,
): FarmInput {
  const registering = mode === "register";
  const season = SEASON_OF[selection.crop] ?? null;
  // 등록 때 "작물 공통"으로 보던 중이면 작목·작형은 비워 직접 고르게 한다(필수 칸)
  const unset = registering && season === null;
  return {
    name: "",
    address: "",
    bjdCode: null,
    lat: null,
    lon: null,
    // 등록은 주소로 연결하거나 직접 고를 때까지 비운다(보던 지점이 잘못 등록되지 않게)
    stnId: registering ? "" : String(selection.stationId),
    cropId: unset ? "" : CROP_DB_ID[selection.crop],
    seasonTypeId: season,
    areaM2: 0,
    areaUnit: "m2",
    soilCode: "loam",
    soilSource: "default",
    irrigationMethod: "drip",
    zrM: null,
  };
}

export function guestNote(
  selection: Pick<Selection, "stationId" | "crop">,
): string {
  const station = STATIONS.find((s) => s.id === selection.stationId);
  return `지금 보이는 값은 ${station?.name ?? ""} · ${CROP_LABEL[selection.crop]} 기본값이에요`;
}

/**
 * 화면 값. `client` 는 로그인한 사람의 쿠키 세션 클라이언트(비회원이면 세션이 없을 뿐 같은 모양)다.
 * `member` 는 동의한 회원인지 · 동의 전인지 · 비회원인지. 사전이나 내 농장을 못 읽으면 null.
 */
export async function getFarmSettingsView(
  client: SupabaseClient,
  member: "member" | "consent" | "anon",
  selection: Selection,
  today: string,
): Promise<FarmSettingsView | null> {
  const [dictionary, bowlLookup] = await Promise.all([
    readFarmDictionary(client, Number(today.slice(0, 4))),
    readBowlLookup(client),
  ]);
  if (!dictionary.ok) return null;
  const base = {
    dictionary: dictionary.dictionary,
    bowlLookup,
    saved: null,
    startMmdd: null,
    farmValue: null,
    farmCalculated: null,
    calcPending: false,
    calcPhase: "unknown" as const,
    calcTimes: null,
    calcOk: false,
    guestNote: null,
  };
  if (member !== "member") {
    const mode = member === "anon" ? "preview" : "consent";
    return {
      ...base,
      mode,
      draft: draftFarm(selection, mode),
      guestNote: guestNote(selection),
    };
  }
  const read = await readMyFarm(client);
  if (!read.ok) return null;
  if (!read.farm) {
    return {
      ...base,
      mode: "register",
      draft: draftFarm(selection, "register"),
    };
  }
  const [water, status] = await Promise.all([
    readLatestFarmWater(client, read.farm.farmId, today),
    readCalcStatus(client, read.farm.farmId),
  ]);
  // 성공한 계산이 끝난 날, 없으면(실패 · 기록 없음) 읽은 숫자 줄의 날짜
  const calculated = status.calculatedAt
    ? koreanDate(status.calculatedAt)
    : water?.date;
  return {
    ...base,
    mode: "edit",
    draft: read.farm.input,
    saved: read.farm.input,
    startMmdd: read.farm.startMmdd,
    farmValue: water ? { taw: water.taw, raw: water.raw } : null,
    farmCalculated: water ? (calculated ?? null) : null,
    calcPending: status.phase === "pending",
    calcPhase: status.phase,
    calcTimes: status.times,
    calcOk: status.calculatedAt !== null,
  };
}
