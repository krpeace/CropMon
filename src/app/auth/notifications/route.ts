import { NextResponse } from "next/server";

import {
  consentedMember,
  isCrossSite,
  NO_STORE,
} from "@/app/_lib/consented-member";
import { membersEnabledNow } from "@/app/_lib/members";
import {
  applyRead,
  mergeGuides,
  parseNoticeAction,
  parseNoticeState,
} from "@/domain/notifications";
import {
  markNoticeRowsRead,
  readMyNotice,
  writeMyNotice,
} from "@/infra/supabase/notifications";
import { readNotifications } from "@/services/notifications";

const MAX_BODY = 8 * 1024;

const status = (code: number) =>
  new NextResponse(null, { status: code, headers: NO_STORE });
const WRITTEN = { ok: 204, "no-row": 409, error: 502 } as const;

/**
 * `GET /auth/notifications` — 알림 센터 · 벨이 읽는 값 (이슈 #240, 결정 0085). **본인 것만**(쿠키 세션 + RLS), 캐시하지 않는다.
 * 스위치 끔 404 · 비로그인 401 · 동의 전 403 · DB 오류 502. 비회원은 이 경로를 부르지 않는다(기기에 저장).
 */
export async function GET(): Promise<Response> {
  if (!(await membersEnabledNow())) {
    return new NextResponse(null, { status: 404 });
  }
  const member = await consentedMember();
  if (member.status !== 200) return status(member.status);
  const data = await readNotifications(member.supabase);
  return data
    ? NextResponse.json(data, { status: 200, headers: NO_STORE })
    : status(502);
}

/**
 * `POST /auth/notifications` — `{ action: "read", keys }` · `{ action: "settings", settings }` · `{ action: "merge", guides }`. 성공 204.
 * - 순서: 스위치 끔 404 → 다른 사이트 403 → 비로그인 401 → 동의 전 403 → JSON 아님 400 · 8KB 넘음 413 → 값 검사 400.
 * - 알림 줄의 읽음은 `read_at` 만. 안내 · 시작일 확인의 읽음과 설정은 내 `members` 줄에 쓴다(DB 도 허용 키만 받는다).
 * - 합치기(비회원 기기 → 계정): **읽음 우선**, 처음 본 때는 이른 것. 내 줄을 못 읽으면 덮어쓰지 않는다.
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
  const now = Date.now();
  const action = parseNoticeAction(body, now);
  if (!action) return status(400);
  const { supabase, userId } = member;

  if (action.action === "settings") {
    const written = await writeMyNotice(supabase, userId, {
      notify_settings: action.settings,
    });
    return status(WRITTEN[written]);
  }

  if (action.action === "read" && action.rows.length > 0) {
    const marked = await markNoticeRowsRead(
      supabase,
      action.rows,
      new Date(now).toISOString(),
    );
    if (marked !== "ok") return status(502);
  }
  if (
    action.action === "read" &&
    action.guides.length === 0 &&
    action.seasons.length === 0
  ) {
    return status(204);
  }

  const mine = await readMyNotice(supabase);
  if (!mine.ok) return status(502);
  const saved = parseNoticeState(mine.state);
  const next =
    action.action === "merge"
      ? { ...saved, guides: mergeGuides(saved.guides, action.guides) }
      : applyRead(saved, action.guides, action.seasons, now);
  return status(
    WRITTEN[await writeMyNotice(supabase, userId, { notice_state: next })],
  );
}
