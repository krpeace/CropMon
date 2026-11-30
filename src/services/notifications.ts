/**
 * `GET /auth/notifications` 가 읽는 묶음 (이슈 #240, 결정 0085). 로그인 · 동의한 회원 **본인 것만**.
 * 저장된 알림(계산 끝 · 실패)과, 저장하지 않고 그때 보여 주는 것의 재료(① 진행 중 · ④ 시작일 확인 · ⑳ 농장 등록 여부)를 모은다.
 * **계산하지 않는다**: DB 값을 날짜 · 시각으로 고르기만 한다.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import type { CalcTimes } from "@/domain/calc-progress";
import { confirmCopy, showStartConfirm } from "@/domain/farm-water";
import {
  KEEP_DAYS,
  parseNoticeState,
  parseNotifySettings,
  type NoticeState,
  type NotifySettings,
  type StartNotice,
  type StoredNotice,
} from "@/domain/notifications";
import { koreanDate } from "@/domain/water-outlook";
import { readCropFarm, type CropFarm } from "@/infra/supabase/crop";
import { readCropDictionary } from "@/infra/supabase/crop-dictionary";
import { readCalcStatus } from "@/infra/supabase/farm";
import { createFarmWaterSource } from "@/infra/supabase/farm-water";
import { readMyNotice, readNoticeRows } from "@/infra/supabase/notifications";

export type NotificationsData = {
  settings: NotifySettings;
  state: NoticeState;
  rows: StoredNotice[];
  /** 내 농장의 계산 상태. 농장이 없으면 null. */
  calc: { pending: boolean; times: CalcTimes | null } | null;
  registered: boolean;
  startConfirm: StartNotice | null;
};

/** ④ — 물 화면 확인 줄과 같은 조건(`showStartConfirm`). 못 읽으면 보이지 않는다. */
async function readStartNotice(
  client: SupabaseClient,
  farm: CropFarm,
  today: string,
): Promise<StartNotice | null> {
  if (farm.cropId === "common") return null;
  try {
    const season = await createFarmWaterSource(
      client,
      farm.farmId,
    ).currentSeason(today);
    if (!season || !showStartConfirm({ crop: farm.cropId, season, today })) {
      return null;
    }
    const dictionary = await readCropDictionary(client);
    const event = dictionary.ok
      ? dictionary.dictionary.seasons.find(
          (s) => s.seasonTypeId === farm.seasonTypeId,
        )?.startEvent
      : undefined;
    return event
      ? {
          seasonId: season.seasonId,
          start: season.start,
          title: confirmCopy(event, season.start).title,
        }
      : null;
  } catch {
    return null;
  }
}

/** 알림 줄 · 내 줄 · 농장 중 하나라도 못 읽으면 null (빈 목록을 "알림 없음"으로 보이지 않게). */
export async function readNotifications(
  client: SupabaseClient,
  now: () => Date = () => new Date(),
): Promise<NotificationsData | null> {
  const at = now();
  const since = new Date(at.getTime() - KEEP_DAYS * 86_400_000).toISOString();
  const [rows, mine, read] = await Promise.all([
    readNoticeRows(client, since),
    readMyNotice(client),
    readCropFarm(client),
  ]);
  if (!rows.ok || !mine.ok || !read.ok) return null;
  const farm = read.farm;
  const [status, startConfirm] = farm
    ? await Promise.all([
        readCalcStatus(client, farm.farmId),
        readStartNotice(client, farm, koreanDate(at.toISOString())),
      ])
    : [null, null];
  return {
    settings: parseNotifySettings(mine.settings),
    state: parseNoticeState(mine.state),
    rows: rows.rows,
    calc: status && {
      pending: status.phase === "pending",
      times: status.times,
    },
    registered: farm !== null,
    startConfirm,
  };
}
