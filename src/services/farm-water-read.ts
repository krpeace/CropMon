/**
 * `GET /auth/farm/water` 가 읽는 묶음 (이슈 #221). 로그인 · 동의한 회원 **본인 것만** — 회원의 쿠키 세션 클라이언트를 받는다.
 * 내 농장 보기가 따로 없는 농장(작물 공통 · 화면에 없는 작목 · 닫힌 지점)은 null. 읽지 못하면 던진다.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { koreanDate, parseWaterQuery } from "@/domain/water-outlook";
import { DEFAULT_SOIL, isSoilCode, SOIL_LABEL } from "@/domain/selection";
import { readCropFarm } from "@/infra/supabase/crop";
import { readCropDictionary } from "@/infra/supabase/crop-dictionary";
import type { SavedFarm } from "@/infra/supabase/farm";
import { createFarmWaterSource } from "@/infra/supabase/farm-water";

import { selectionOfFarm } from "./farm-context";
import { buildFarmWater, type FarmWaterPayload } from "./farm-water";
import { getStation } from "./shell";

export async function readFarmWater(
  client: SupabaseClient,
  saved: SavedFarm,
  query: { d?: string; run?: string },
  now: () => Date = () => new Date(),
): Promise<FarmWaterPayload | null> {
  const [read, dictionary] = await Promise.all([
    readCropFarm(client),
    readCropDictionary(client),
  ]);
  if (!read.ok || !dictionary.ok)
    throw new Error("[farm-water] 농장 읽기 실패");
  const farm = read.farm;
  if (!farm) return null;
  const soilCode = isSoilCode(saved.input.soilCode)
    ? saved.input.soilCode
    : DEFAULT_SOIL;
  const picked = selectionOfFarm(farm, soilCode, dictionary.dictionary.kcSets);
  const crop = picked?.selection.crop;
  const station = picked ? getStation(picked.selection.stationId) : undefined;
  const season = dictionary.dictionary.seasons.find(
    (s) => s.seasonTypeId === farm.seasonTypeId,
  );
  if (!picked || !crop || crop === "common" || !station || !season) return null;

  return buildFarmWater(
    {
      selection: { ...picked.selection, crop },
      station,
      query: parseWaterQuery(query, koreanDate(now().toISOString())),
      soilName: SOIL_LABEL[soilCode],
      areaM2: saved.input.areaM2 > 0 ? saved.input.areaM2 : null,
      startEvent: season.startEvent,
      yearlyMmdd: farm.yearlyMmdd,
      stageDays: farm.stageDays ?? season.days,
      stageLabels: season.stageLabels,
    },
    { farm: createFarmWaterSource(client, farm.farmId), now },
  );
}
