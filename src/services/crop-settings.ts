import type { SupabaseClient } from "@supabase/supabase-js";

import { seasonDates } from "@/domain/crop-settings";
import type { Selection } from "@/domain/selection";
import { CROP_DB_ID } from "@/domain/water-outlook";
import {
  type CurrentSeason,
  type FarmCurveRow,
  readCropFarm,
  readCurrentSeason,
  readFarmCurve,
  readIrrigationDates,
} from "@/infra/supabase/crop";
import { readCropDictionary } from "@/infra/supabase/crop-dictionary";
import { STATIONS } from "@/infra/stations";

import type { CropFarmView, CropSettingsView } from "./crop-view";
import { guestNote } from "./farm-settings";

/**
 * 작물 설정 화면에 줄 값 만들기 (이슈 #219, 결정 0079). 물 계수는 **DB 값 그대로** 옮긴다.
 */
const stationLabel = (stnId: string) => {
  const s = STATIONS.find((x) => String(x.id) === stnId);
  return s ? `${s.name}(${s.id})` : `지점 ${stnId}`;
};

/**
 * DB 꼭짓점을 쓸 수 있는 때: **지금 작기 줄의 것**이고, 값 · 날짜가 모두 있고, **계산 반영 중이 아닐 때**.
 * 반영 중의 꼭짓점은 옛 설정의 값이라 새 표준값과 견주면 틀린 말이 된다.
 */
function usableCurve(
  row: FarmCurveRow | null,
  current: CurrentSeason | null,
): CropFarmView["curve"] {
  if (!row || !current || row.pending || row.seasonId !== current.seasonId) {
    return null;
  }
  const { ini, mid, endKc, dev, midStart, late, seasonEnd } = row;
  if (ini === null || mid === null || endKc === null) return null;
  if (!dev || !midStart || !late || !seasonEnd) return null;
  return {
    ini,
    mid,
    end: endKc,
    dates: {
      start: current.start,
      dev,
      mid: midStart,
      late,
      end: seasonEnd,
    },
    midFinal: row.midFinal,
    endFinal: row.endFinal,
  };
}

export async function getCropSettingsView(
  client: SupabaseClient,
  member: "member" | "consent" | "anon",
  selection: Selection,
  today: string,
): Promise<CropSettingsView | null> {
  const dictionary = await readCropDictionary(client);
  if (!dictionary.ok) return null;
  const { seasons, kcSets } = dictionary.dictionary;
  const setsOf = (cropId: string) => kcSets.filter((k) => k.cropId === cropId);

  if (member !== "member") {
    // 잠긴 미리보기: 지금 보는 지점 · 작물의 기본값. 작기는 작형 기본 날짜를 올해에 놓는다(날짜 더하기만)
    const lock = member === "anon" ? "preview" : "consent";
    const note = guestNote(selection);
    const cropId = CROP_DB_ID[selection.crop];
    const season = seasons.find(
      (s) => s.cropId === cropId && s.startMmdd !== null,
    );
    if (!season) return { kind: "common", lock, guestNote: note };
    const start = `${today.slice(0, 4)}-${season.startMmdd}`;
    return {
      kind: "farm",
      lock,
      today,
      stationLabel: stationLabel(String(selection.stationId)),
      season,
      kcSets: setsOf(cropId),
      saved: { kcSetId: null, stageDays: null, yearlyMmdd: season.startMmdd },
      current: {
        start,
        end: seasonDates(start, season.days).end,
        source: "default",
      },
      curve: null,
      updated: null,
      calcPhase: "unknown",
      irrigationDates: [],
      guestNote: note,
    };
  }

  const read = await readCropFarm(client);
  if (!read.ok) return null;
  const farm = read.farm;
  if (!farm) return { kind: "unregistered" };
  if (farm.cropId === "common") return { kind: "common" };
  const season = seasons.find((s) => s.seasonTypeId === farm.seasonTypeId);
  if (!season) return null;

  const [current, curve] = await Promise.all([
    readCurrentSeason(client, farm.farmId, today),
    readFarmCurve(client, farm.farmId),
  ]);
  const irrigationDates = current
    ? await readIrrigationDates(client, farm.farmId, current.start, current.end)
    : [];
  return {
    kind: "farm",
    lock: null,
    today,
    stationLabel: stationLabel(farm.stnId),
    season,
    kcSets: setsOf(farm.cropId),
    saved: {
      kcSetId: farm.kcSetId,
      stageDays: farm.stageDays,
      // 옛 농장(값 없음)만 작형 기본으로 대신한다
      yearlyMmdd: farm.yearlyMmdd ?? season.startMmdd,
    },
    current: current
      ? { start: current.start, end: current.end, source: current.source }
      : null,
    curve: usableCurve(curve, current),
    updated: curve?.calculatedAt ?? null,
    calcPhase: curve?.phase ?? "unknown",
    irrigationDates,
    guestNote: null,
  };
}
