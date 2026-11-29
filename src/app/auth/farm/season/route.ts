import { NextResponse } from "next/server";

import {
  consentedMember,
  isCrossSite,
  NO_STORE,
} from "@/app/_lib/consented-member";
import { membersEnabledNow } from "@/app/_lib/members";
import {
  buildCropSave,
  SAVE_FAILED_TEXT,
  seasonStartError,
  startInYearOf,
} from "@/domain/crop-settings";
import { parseSeasonAction, TOO_LATE_TEXT } from "@/domain/season-action";
import { koreanDate } from "@/domain/water-outlook";
import {
  confirmThisSeasonStart,
  readCropFarm,
  readCurrentSeason,
  setThisSeasonStart,
  type SeasonRpcResult,
} from "@/infra/supabase/crop";
import { updateFarm } from "@/infra/supabase/farm";

const MAX_BODY = 1024;

const status = (code: number) =>
  new NextResponse(null, { status: code, headers: NO_STORE });
const refused = (startError: string) =>
  NextResponse.json({ startError }, { status: 422, headers: NO_STORE });

const answer = (result: SeasonRpcResult) =>
  result.ok
    ? status(204)
    : refused(seasonStartError(result.code, result.message));

/**
 * `POST /auth/farm/season` — 물 화면의 올해 시작일 확인 줄 (이슈 #221, 결정 0081). 성공 204.
 * - `{ action: "confirm" }` [맞아요] → `confirm_this_season_start()`.
 * - `{ action: "start", scope: "this" | "yearly", mmdd }` [다른 날이었어요] — **오늘까지만**.
 *   "올해만"은 `set_this_season_start`, "매년"은 `farms` 의 매년 날짜만 바꾸고 확인까지 남긴다.
 * - 검사 순서는 `/auth/farm` 과 같다. DB 가 거절하면 422 `{ startError }`. 다시 계산 요청은 DB 트리거가 한다.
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
  const action = parseSeasonAction(body);
  if (!action) return status(400);

  if (action.action === "confirm") {
    return answer(await confirmThisSeasonStart(member.supabase));
  }

  const read = await readCropFarm(member.supabase);
  if (!read.ok) return status(502);
  const farm = read.farm;
  if (!farm || farm.cropId === "common") return status(409);
  const today = koreanDate(new Date().toISOString());
  const current = await readCurrentSeason(member.supabase, farm.farmId, today);
  if (!current) {
    return refused(seasonStartError("P0002", "no current season"));
  }
  const date = startInYearOf(action.mmdd, current.start);
  if (date > today) return refused(TOO_LATE_TEXT);

  if (action.scope === "this") {
    return answer(await setThisSeasonStart(member.supabase, date));
  }
  const save = buildCropSave(
    farm,
    {
      kcSetId: farm.kcSetId,
      stageDays: farm.stageDays,
      start: { scope: "yearly", mmdd: action.mmdd },
    },
    current.start,
  );
  const written = await updateFarm(member.supabase, farm.farmId, save.farm!);
  if (written === "error") return status(502);
  if (written !== "ok") return refused(SAVE_FAILED_TEXT);
  // 방금 고른 날이라 다시 묻지 않는다. 확인 남기기가 실패해도 저장은 성공이다(확인 줄이 한 번 더 보일 뿐)
  await confirmThisSeasonStart(member.supabase);
  return status(204);
}
