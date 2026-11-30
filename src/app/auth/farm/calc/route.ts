import { NextResponse } from "next/server";

import type { CalcTimes } from "@/domain/calc-progress";

import { consentedMember, NO_STORE } from "@/app/_lib/consented-member";
import { membersEnabledNow } from "@/app/_lib/members";
import { readCalcStatus, readMyFarm } from "@/infra/supabase/farm";

const status = (code: number) =>
  new NextResponse(null, { status: code, headers: NO_STORE });
const json = (
  pending: boolean,
  result: "ok" | "failed" | null,
  times: CalcTimes | null = null,
) =>
  NextResponse.json(
    {
      pending,
      result,
      requestedAt: times?.requestedAt ?? null,
      doneAt: times?.doneAt ?? null,
    },
    { status: 200, headers: NO_STORE },
  );

/**
 * `GET /auth/farm/calc` — 내 농장 계산이 아직 반영 중인지 (이슈 #230). 농장 · 작물 설정 화면이 반영 중일 때만 묻는다.
 * `{ pending, result }` 두 값뿐이다. **본인 것만**(쿠키 세션 + RLS)이고 농장 번호는 받지 않는다. 캐시하지 않는다.
 * 스위치 끔 404 · 비로그인 401 · 동의 전 403 · DB 오류나 상태를 모름 502(화면은 아무것도 바꾸지 않는다).
 */
export async function GET(): Promise<Response> {
  if (!(await membersEnabledNow())) {
    return new NextResponse(null, { status: 404 });
  }
  const member = await consentedMember();
  if (member.status !== 200) return status(member.status);
  const read = await readMyFarm(member.supabase);
  if (!read.ok) return status(502);
  if (!read.farm) return json(false, null);

  const { phase, times } = await readCalcStatus(
    member.supabase,
    read.farm.farmId,
  );
  if (phase === "unknown") return status(502);
  return json(phase === "pending", phase === "pending" ? null : phase, times);
}
