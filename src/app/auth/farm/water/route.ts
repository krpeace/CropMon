import { NextResponse } from "next/server";

import { consentedMember, NO_STORE } from "@/app/_lib/consented-member";
import { membersEnabledNow } from "@/app/_lib/members";
import { readMyFarm } from "@/infra/supabase/farm";
import { readFarmWater } from "@/services/farm-water-read";

const status = (code: number) =>
  new NextResponse(null, { status: code, headers: NO_STORE });
const json = (body: unknown) =>
  NextResponse.json(body, { status: 200, headers: NO_STORE });

/**
 * `GET /auth/farm/water?d=&run=` — 내 농장 물 화면의 값 (이슈 #221, 결정 0081).
 * `{ farm: FarmWaterPayload | null }` — null 은 미등록 · 내 농장 물 보기가 없는 농장(작물 공통 · 화면에 없는 작목).
 * **본인 것만**(쿠키 세션 + RLS)이고 농장 번호 · 지점은 받지 않는다. 화면에 쓰는 값만 담는다(좌표 · 면적 · 주소 · 농장 번호 없음).
 * 스위치 끔 404 · 비로그인 401 · 동의 전 403 · DB 오류 502. 캐시하지 않는다.
 */
export async function GET(request: Request): Promise<Response> {
  if (!(await membersEnabledNow())) {
    return new NextResponse(null, { status: 404 });
  }
  const member = await consentedMember();
  if (member.status !== 200) return status(member.status);
  const read = await readMyFarm(member.supabase);
  if (!read.ok) return status(502);
  if (!read.farm) return json({ farm: null });

  const params = new URL(request.url).searchParams;
  const query = Object.fromEntries(
    ["d", "run"].flatMap((key) => {
      const value = params.get(key);
      return value === null ? [] : [[key, value]];
    }),
  );
  try {
    return json({
      farm: await readFarmWater(member.supabase, read.farm, query),
    });
  } catch (error) {
    console.error(
      "[farm-water] 읽기 실패:",
      error instanceof Error ? error.message : "?",
    );
    return status(502);
  }
}
