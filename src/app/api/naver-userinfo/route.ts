import { NextResponse } from "next/server";

import { NO_STORE } from "@/app/_lib/consented-member";
import { membersEnabledNow } from "@/app/_lib/members";
import { fetchNaverProfile } from "@/infra/naver/userinfo";

/** `Bearer <토큰>` — 토큰은 공백 없는 한 덩어리, 4KB 까지. */
const BEARER = /^Bearer ([^\s]{1,4096})$/;

const unauthorized = () =>
  new NextResponse(null, { status: 401, headers: NO_STORE });

/**
 * `GET /api/naver-userinfo` — 네이버 사용자 정보 중계 (이슈 #276, 결정 0092).
 * Supabase 의 네이버 로그인 설정(Userinfo URL)이 이 주소를 부른다. 받은 `Authorization: Bearer <네이버 토큰>` 으로
 * 네이버 `/v1/nid/me` 를 불러, 겹으로 감싼 응답을 평평하게 펴서 돌려준다(Supabase 가 겹 안의 값을 못 읽음).
 * 순서: 스위치 끔 404 → 머리글 모양 틀림 · 네이버 거절 401(빈 본문).
 * 토큰은 머리글로만 받고 저장 · 기록하지 않는다. 응답도 저장하지 않는다(no-store). GET 만 만든다.
 */
export async function GET(request: Request): Promise<Response> {
  if (!(await membersEnabledNow())) {
    return new NextResponse(null, { status: 404 });
  }
  const match = BEARER.exec(request.headers.get("authorization") ?? "");
  if (match === null) return unauthorized();
  const profile = await fetchNaverProfile({
    token: match[1],
    baseUrl: process.env.NAVER_API_BASE,
  });
  if (profile === null) return unauthorized();
  return NextResponse.json(profile, { headers: NO_STORE });
}
