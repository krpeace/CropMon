import { NextResponse } from "next/server";

import {
  consentedMember,
  isCrossSite,
  NO_STORE,
} from "@/app/_lib/consented-member";
import { membersEnabledNow } from "@/app/_lib/members";
import {
  buildCropSave,
  type CropInput,
  sameDays,
  seasonStartError,
  validateCropInput,
} from "@/domain/crop-settings";
import { koreanDate } from "@/domain/water-outlook";
import {
  readCropFarm,
  readCurrentSeason,
  setThisSeasonStart,
} from "@/infra/supabase/crop";
import { readCropDictionary } from "@/infra/supabase/crop-dictionary";
import { updateFarm } from "@/infra/supabase/farm";

const MAX_BODY = 2 * 1024;

const status = (code: number) =>
  new NextResponse(null, { status: code, headers: NO_STORE });
const json = (code: number, body: unknown) =>
  NextResponse.json(body, { status: code, headers: NO_STORE });

/**
 * `POST /auth/farm/crop` — 작물 설정 저장 `{ kcSetId, stageDays, start }` (이슈 #219, 결정 0079). 성공 204.
 * - 검사 순서는 `/auth/farm` 과 같다: 스위치 끔 404 → 다른 사이트 403 → 401 → 403 → 400.
 *   농장이 없거나 작물 공통이면 409. 이 작물의 재배 방식이 아니거나, 고칠 수 없는 작형의 일수면 400 `{ field }`.
 * - **① `farms` 한 번 update → ② "올해만"이면 `set_this_season_start`** (①에서 매년 날짜가 바뀌면 올해만이 풀리므로 순서가 중요).
 *   ①이 실패하면 ②를 부르지 않는다. ②만 거절되면 422 `{ savedOther, startError }` — 앞의 저장은 남는다.
 * - 다시 계산 요청은 DB 트리거가 한다.
 */
export async function POST(request: Request): Promise<Response> {
  if (!(await membersEnabledNow())) {
    return new NextResponse(null, { status: 404 });
  }
  if (isCrossSite(request)) return status(403);
  const member = await consentedMember();
  if (member.status !== 200) return status(member.status);

  if (
    !(request.headers.get("content-type") ?? "").includes("application/json")
  ) {
    return status(400);
  }
  const text = await request.text();
  if (text.length > MAX_BODY) return status(413);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return status(400);
  }
  const checked = validateCropInput(body);
  if (!checked.ok) return json(400, { field: checked.field });

  const [read, dictionary] = await Promise.all([
    readCropFarm(member.supabase),
    readCropDictionary(member.supabase),
  ]);
  if (!read.ok || !dictionary.ok) return status(502);
  const farm = read.farm;
  if (!farm || farm.cropId === "common") return status(409);
  const season = dictionary.dictionary.seasons.find(
    (s) => s.seasonTypeId === farm.seasonTypeId,
  );
  if (!season) return status(502);

  // 작물 기본을 고른 것은 빈칸으로 저장한다
  const sets = dictionary.dictionary.kcSets.filter(
    (k) => k.cropId === farm.cropId,
  );
  const picked = sets.find((k) => k.kcSetId === checked.value.kcSetId);
  if (checked.value.kcSetId !== null && !picked) {
    return json(400, { field: "kcSetId" });
  }
  const days = checked.value.stageDays;
  const defaultDays = days === null || sameDays(days, season.days);
  if (!defaultDays && !season.stageEditable) {
    return json(400, { field: "stageDays" });
  }
  const input: CropInput = {
    kcSetId: picked && !picked.isDefault ? picked.kcSetId : null,
    stageDays: defaultDays ? null : days,
    start: checked.value.start,
  };

  const today = koreanDate(new Date().toISOString());
  const current = await readCurrentSeason(member.supabase, farm.farmId, today);
  if (input.start?.scope === "this" && !current) {
    return json(422, {
      savedOther: false,
      startError: seasonStartError("P0002", "no current season"),
    });
  }
  const save = buildCropSave(farm, input, current?.start ?? today);

  if (save.farm) {
    const result = await updateFarm(member.supabase, farm.farmId, save.farm);
    if (result !== "ok") {
      return status(
        result === "rejected" ? 422 : result === "error" ? 502 : 409,
      );
    }
  }
  if (save.thisYear) {
    const set = await setThisSeasonStart(member.supabase, save.thisYear);
    if (!set.ok) {
      return json(422, {
        savedOther: save.farm !== null,
        startError: seasonStartError(set.code, set.message),
      });
    }
  }
  return status(204);
}
