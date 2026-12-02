import {
  flattenNaverProfile,
  naverEmailKind,
  type NaverFlatProfile,
} from "@/domain/naver-profile";
import { loopbackBase } from "@/infra/loopback-base";
import { logAuthError } from "@/infra/supabase/auth-log";

/**
 * 네이버 프로필 조회 (이슈 #276, 결정 0092). `GET https://openapi.naver.com/v1/nid/me` — 토큰은 `Authorization: Bearer` 머리글로만 보낸다.
 * Next.js 를 모른다(결정 0033). 던지지 않고 실패는 `null`. 5초 시간 제한.
 * 서버 기록에는 단계(`naver-userinfo`)와 상태 코드(`401` · `timeout` · `network` · `bad_body`)만 — 토큰 · 이메일 · 응답 원문은 안 남긴다.
 * 성공해도 **이메일 종류**만 남긴다(`ok_naver` · `ok_external` · `ok_none`) — 로그인이 막힐 때 Vercel 기록으로 원인을 가르려는 것이다(주소 · 이름 · ID 는 없음).
 * `NAVER_API_BASE`(시험 전용)는 이 컴퓨터(고리) 주소만 받는다.
 */
export const NAVER_API_DEFAULT_BASE = "https://openapi.naver.com";

const DEFAULT_TIMEOUT_MS = 5000;

export async function fetchNaverProfile(input: {
  token: string | undefined | null;
  baseUrl?: string | null;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<NaverFlatProfile | null> {
  const token = typeof input.token === "string" ? input.token.trim() : "";
  if (token === "") return null;
  const step = "naver-userinfo";
  const doFetch = input.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    input.timeoutMs ?? DEFAULT_TIMEOUT_MS,
  );
  try {
    const res = await doFetch(
      `${loopbackBase(input.baseUrl, NAVER_API_DEFAULT_BASE)}/v1/nid/me`,
      {
        method: "GET",
        headers: { Authorization: `Bearer ${token}` },
        signal: controller.signal,
        cache: "no-store",
      },
    );
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      logAuthError(step, String(res.status));
      return null;
    }
    let json: unknown = null;
    try {
      json = await res.json();
    } catch {
      json = null;
    }
    const profile = flattenNaverProfile(json);
    if (profile === null) {
      logAuthError(step, "bad_body");
    } else {
      logAuthError(step, `ok_${naverEmailKind(json)}`);
    }
    return profile;
  } catch {
    logAuthError(step, controller.signal.aborted ? "timeout" : "network");
    return null;
  } finally {
    clearTimeout(timer);
  }
}
