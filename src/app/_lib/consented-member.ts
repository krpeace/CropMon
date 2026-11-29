import { createSupabaseServerClient } from "@/app/_lib/supabase/server-client";
import { needsConsent } from "@/domain/legal";
import { readUserFromClaims } from "@/infra/supabase/current-user";
import { readMyConsent } from "@/infra/supabase/member-consent";

/**
 * 회원 경로(`/auth/farm` · `/api/address`)의 공통 확인 (이슈 #218). `/auth/settings` 와 같은 순서다:
 * 비로그인 401 → **동의 전(읽기 실패 포함) 403**. 통과하면 그 사람의 쿠키 세션 클라이언트를 돌려준다.
 * 진짜 막이는 DB 의 RLS 다.
 */
type Client = Awaited<ReturnType<typeof createSupabaseServerClient>>;

export type ConsentedMember =
  | { status: 401 | 403; supabase?: undefined; userId?: undefined }
  | { status: 200; supabase: Client; userId: string };

export async function consentedMember(): Promise<ConsentedMember> {
  const supabase = await createSupabaseServerClient();
  const user = await readUserFromClaims(supabase);
  if (!user) return { status: 401 };
  const consent = await readMyConsent(supabase);
  if (!consent.ok || needsConsent(consent)) return { status: 403 };
  return { status: 200, supabase, userId: user.id };
}

/** `Origin` 이 있고 이 사이트가 아니면 참 (`/auth/settings` 와 같은 규칙). */
export function isCrossSite(request: Request): boolean {
  const origin = request.headers.get("origin");
  return origin !== null && origin !== new URL(request.url).origin;
}

export const NO_STORE = { "Cache-Control": "no-store, max-age=0" } as const;
