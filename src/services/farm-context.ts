/**
 * 내 농장 맥락 읽기 (이슈 #220, 결정 0080). `GET /auth/farm` 이 로그인 · 동의한 회원 **본인 것만** 부른다.
 * 값은 DB 그대로이고, 화면에 쓰는 것만 담는다 — 좌표 · 면적 · 주소 원문은 내보내지 않는다.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import {
  farmSelection,
  farmStatusLine,
  shortAddress,
  type FarmContext,
} from "@/domain/farm-context";
import {
  readCropFarm,
  readCurrentSeason,
  readFarmCurve,
  type CropFarm,
} from "@/infra/supabase/crop";
import {
  readCropDictionary,
  type CropSeason,
  type KcSet,
} from "@/infra/supabase/crop-dictionary";
import type { SavedFarm } from "@/infra/supabase/farm";
import { STATIONS } from "@/infra/stations";

const ACTIVE_IDS = STATIONS.filter((s) => s.isActive).map((s) => s.id);

async function statusOf(
  client: SupabaseClient,
  farm: CropFarm,
  season: CropSeason | undefined,
  today: string,
): Promise<string | null> {
  if (!season) return null;
  const [current, curve] = await Promise.all([
    readCurrentSeason(client, farm.farmId, today),
    readFarmCurve(client, farm.farmId),
  ]);
  return farmStatusLine({
    today,
    season: current,
    curve,
    days: farm.stageDays ?? season.days,
    labels: season.stageLabels,
  });
}

/** 농장을 보는 주소 값. 화면에 없는 작목 · 닫힌 지점 · 번호를 모르는 재배 방식은 null. */
export function selectionOfFarm(
  farm: CropFarm,
  soilCode: string,
  kcSets: readonly KcSet[],
) {
  const sets = kcSets.filter((s) => s.cropId === farm.cropId);
  const ownSet = sets.find((s) => s.kcSetId === farm.kcSetId);
  // 고른 재배 방식의 번호를 모르면 다른 방식 화면을 내 농장이라고 부르게 된다
  if (farm.kcSetId !== null && !ownSet) return null;
  const defaultKc = sets.find((s) => s.isDefault)?.setNo ?? null;
  const selection = farmSelection(
    {
      cropId: farm.cropId,
      stnId: farm.stnId,
      soilCode,
      kcSetNo: ownSet?.setNo ?? null,
      defaultKc,
    },
    ACTIVE_IDS,
  );
  return selection ? { selection, defaultKc } : null;
}

/** 기본값을 잡을 수 없는 농장(화면에 없는 작목 · 닫힌 지점 · 읽기 실패)은 null. */
export async function readFarmContext(
  client: SupabaseClient,
  saved: SavedFarm,
  today: string,
): Promise<FarmContext | null> {
  const [read, dictionary] = await Promise.all([
    readCropFarm(client),
    readCropDictionary(client),
  ]);
  if (!read.ok || !read.farm) return null;
  const farm = read.farm;
  const picked = selectionOfFarm(
    farm,
    saved.input.soilCode,
    dictionary.ok ? dictionary.dictionary.kcSets : [],
  );
  if (!picked) return null;
  const { selection, defaultKc } = picked;
  return {
    selection,
    defaultKc,
    addressShort: shortAddress(saved.input.address),
    statusText:
      selection.crop === "common"
        ? null
        : await statusOf(
            client,
            farm,
            dictionary.ok
              ? dictionary.dictionary.seasons.find(
                  (s) => s.seasonTypeId === farm.seasonTypeId,
                )
              : undefined,
            today,
          ),
  };
}
