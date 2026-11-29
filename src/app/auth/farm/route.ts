import { NextResponse } from "next/server";

import {
  consentedMember,
  isCrossSite,
  NO_STORE,
} from "@/app/_lib/consented-member";
import { membersEnabledNow } from "@/app/_lib/members";
import {
  buildInsert,
  buildUpdates,
  type FarmInput,
  validateFarmInput,
} from "@/domain/farm-settings";
import { koreanDate } from "@/domain/water-outlook";
import { STATIONS } from "@/infra/stations";
import {
  insertFarm,
  readMyFarm,
  type SavedFarm,
  updateFarm,
  type WriteResult,
} from "@/infra/supabase/farm";
import { readFarmSeasons } from "@/infra/supabase/farm-dictionary";
import { readFarmContext } from "@/services/farm-context";

const MAX_BODY = 8 * 1024;

const status = (code: number) =>
  new NextResponse(null, { status: code, headers: NO_STORE });
const json = (code: number, body: unknown) =>
  NextResponse.json(body, { status: code, headers: NO_STORE });

const CODE: Record<WriteResult, number> = {
  ok: 204,
  exists: 409,
  "no-row": 409,
  rejected: 422,
  error: 502,
};

/**
 * `GET /auth/farm` — 미등록 `{ registered: false }`, 등록 `{ registered: true, farm }` (이슈 #218 · #220, 결정 0078 · 0080).
 * "농장 등록 권하기" 카드와 "내 농장 맥락"(칩 · 시트 · 기본값)이 읽는다. `farm` 은 화면에 쓰는 값만이고(좌표 · 면적 없음),
 * 기본값을 잡을 수 없는 농장이면 null. **본인 것만**(쿠키 세션 + RLS), 캐시하지 않는다.
 * 스위치 끔 404 · 비로그인 401 · 동의 전 403 · DB 오류 502.
 */
export async function GET(): Promise<Response> {
  if (!(await membersEnabledNow())) {
    return new NextResponse(null, { status: 404 });
  }
  const member = await consentedMember();
  if (member.status !== 200) return status(member.status);
  const read = await readMyFarm(member.supabase);
  if (!read.ok) return status(502);
  if (!read.farm) return json(200, { registered: false });
  return json(200, {
    registered: true,
    farm: await readFarmContext(
      member.supabase,
      read.farm,
      koreanDate(new Date().toISOString()),
    ),
  });
}

/** 고른 지점 · 작형이 농장에서 쓸 수 있는 것인지. 틀리면 칸 이름. DB 도 작형을 다시 검사한다. */
function wrongChoice(
  input: FarmInput,
  saved: SavedFarm | null,
  seasons: readonly { seasonTypeId: string; cropId: string }[],
): string | null {
  const station = STATIONS.find((s) => String(s.id) === input.stnId);
  if (!station?.isActive) return "stnId";
  if (input.cropId === "common") return null;
  // 작형을 그대로 두는 저장은 그 작형이 그새 닫혀도 막지 않는다 (DB 도 바꿀 때만 검사)
  const unchanged =
    saved?.input.cropId === input.cropId &&
    saved.input.seasonTypeId === input.seasonTypeId;
  const open = seasons.some(
    (s) => s.seasonTypeId === input.seasonTypeId && s.cropId === input.cropId,
  );
  return unchanged || open ? null : "seasonTypeId";
}

/**
 * `POST /auth/farm` — 농장 설정 한 벌(`FarmInput`)을 받아 넣거나 고친다. 성공 204.
 * - 순서: 스위치 끔 404 → 다른 사이트 403 → 비로그인 401 → 동의 전 403 → JSON 아님 400 · 8KB 넘음 413 → 칸 검사 400 `{ field }`.
 * - 고칠 때는 바뀐 칸만. **작목 · 작형이 바뀌면 두 번**(작물 → 뿌리 깊이, 결정 0076-7). 첫 번째가 실패하면 멈춘다.
 *   두 번째만 실패해도 다시 저장하면 남은 것만 간다.
 * - DB 가 거절 422 · 이미 있음/줄 없음 409 · 그 밖의 DB 오류 502. 서버 기록에는 단계와 오류 코드만.
 * - 다시 계산 요청은 DB 트리거가 한다(화면은 저장만).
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
  const checked = validateFarmInput(body);
  if (!checked.ok) return json(400, { field: checked.field });
  const input = checked.value;

  const [read, dictionary] = await Promise.all([
    readMyFarm(member.supabase),
    readFarmSeasons(member.supabase),
  ]);
  if (!read.ok || !dictionary.ok) return status(502);
  const field = wrongChoice(input, read.farm, dictionary.seasons);
  if (field) return json(400, { field });

  const season = {
    startMmdd:
      dictionary.seasons.find((s) => s.seasonTypeId === input.seasonTypeId)
        ?.startMmdd ?? null,
  };
  if (!read.farm) {
    return status(
      CODE[await insertFarm(member.supabase, buildInsert(input, season))],
    );
  }
  for (const row of buildUpdates(read.farm.input, input, season)) {
    const result = await updateFarm(member.supabase, read.farm.farmId, row);
    if (result !== "ok") return status(CODE[result]);
  }
  return status(204);
}
