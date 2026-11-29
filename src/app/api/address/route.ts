import { NextResponse } from "next/server";

import {
  consentedMember,
  isCrossSite,
  NO_STORE,
} from "@/app/_lib/consented-member";
import { membersEnabledNow } from "@/app/_lib/members";
import { ADDRESS_QUERY_MAX, ADDRESS_QUERY_MIN } from "@/domain/address";
import { searchKakaoAddress } from "@/infra/kakao/address";

const MAX_BODY = 2 * 1024;

const status = (code: number) =>
  new NextResponse(null, { status: code, headers: NO_STORE });

/**
 * `POST /api/address` `{ query }` — 농장 주소 검색 (이슈 #218, 결정 0078).
 * **GET 은 만들지 않는다** — 주소창 값으로 받으면 서버 접속 기록에 주소가 남는다. 서버에 결과를 저장(캐시)하지도 않는다.
 * 순서: 스위치 끔 404 → 다른 사이트 403 → 비로그인 401 → 동의 전 403 → 입력 2~100자(아니면 400).
 * 성공 `{ ok: true, results }`, 키 없음 · 카카오 실패 `{ ok: false }`(200 — 화면은 지점 직접 고르기로).
 * 카카오 키(`KAKAO_REST_API_KEY`)는 서버 변수이고 응답 · 기록에 넣지 않는다.
 */
export async function POST(request: Request): Promise<Response> {
  if (!(await membersEnabledNow())) {
    return new NextResponse(null, { status: 404 });
  }
  if (isCrossSite(request)) return status(403);
  const member = await consentedMember();
  if (member.status !== 200) return status(member.status);

  const raw = await request.text();
  if (raw.length > MAX_BODY) return status(413);
  let query: unknown;
  try {
    query = (JSON.parse(raw) as { query?: unknown } | null)?.query;
  } catch {
    return status(400);
  }
  const trimmed = typeof query === "string" ? query.trim() : "";
  if (
    trimmed.length < ADDRESS_QUERY_MIN ||
    trimmed.length > ADDRESS_QUERY_MAX
  ) {
    return status(400);
  }

  const result = await searchKakaoAddress({
    query: trimmed,
    restKey: process.env.KAKAO_REST_API_KEY,
    baseUrl: process.env.KAKAO_LOCAL_API_BASE,
  });
  return NextResponse.json(result, { headers: NO_STORE });
}
