import type { AddressCandidate, AddressSearchResult } from "@/domain/address";
import { loopbackBase } from "@/infra/loopback-base";
import { logAuthError } from "@/infra/supabase/auth-log";

/**
 * 카카오 로컬 "주소 검색" (이슈 #218, 결정 0078).
 * `GET https://dapi.kakao.com/v2/local/search/address.json`, 머리 `Authorization: KakaoAK ${REST API 키}`.
 * Next.js 를 모른다(결정 0033). **서버에서만 부른다** — 브라우저에서 부르면 회원 IP 가 카카오로 간다.
 *
 * - 카카오로 보내는 것은 **주소 글자뿐**이다(회원 번호 · 이름 · 이메일 없음). 개인정보처리방침의 처리 위탁 조건.
 * - 서버 기록에는 단계와 상태 코드만. **주소 · 응답 원문 · 키는 남기지 않는다.**
 * - 던지지 않는다. 키가 없거나 실패하면 `{ ok: false }` — 화면은 주소를 글로만 두고 지점을 직접 고르게 한다.
 */
export const KAKAO_LOCAL_DEFAULT_BASE = "https://dapi.kakao.com";

const RESULT_SIZE = 10;
const DEFAULT_TIMEOUT_MS = 5000;

const text = (v: unknown): string | null =>
  typeof v === "string" && v.trim() !== "" ? v : null;

function toCandidate(doc: unknown): AddressCandidate | null {
  const d = (doc ?? {}) as Record<string, unknown>;
  const lon = Number(text(d.x) ?? NaN);
  const lat = Number(text(d.y) ?? NaN);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const parcel = (d.address ?? {}) as Record<string, unknown>;
  const street = (d.road_address ?? {}) as Record<string, unknown>;
  const road = text(street.address_name);
  const jibun = text(parcel.address_name) ?? text(d.address_name);
  if (!road && !jibun) return null;
  const code = text(parcel.b_code);
  return {
    road,
    jibun,
    bjdCode: code && /^\d{10}$/.test(code) ? code : null,
    lat,
    lon,
  };
}

export async function searchKakaoAddress(input: {
  query: string;
  restKey: string | undefined | null;
  /** 시험용 주소(이 컴퓨터 주소만 받음). 없으면 카카오 공식 주소. */
  baseUrl?: string | null;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<AddressSearchResult> {
  const key = typeof input.restKey === "string" ? input.restKey.trim() : "";
  if (key === "") return { ok: false };

  const doFetch = input.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    input.timeoutMs ?? DEFAULT_TIMEOUT_MS,
  );
  const url = `${loopbackBase(input.baseUrl, KAKAO_LOCAL_DEFAULT_BASE)}/v2/local/search/address.json?${new URLSearchParams(
    { query: input.query, size: String(RESULT_SIZE) },
  )}`;
  try {
    const res = await doFetch(url, {
      headers: { Authorization: `KakaoAK ${key}` },
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      logAuthError("address/search", String(res.status));
      return { ok: false };
    }
    const body = (await res.json()) as { documents?: unknown };
    if (!Array.isArray(body?.documents)) {
      logAuthError("address/search", "bad_body");
      return { ok: false };
    }
    return {
      ok: true,
      results: body.documents
        .map(toCandidate)
        .filter((c): c is AddressCandidate => c !== null),
    };
  } catch {
    // 오류 객체 · 문장에는 주소가 담길 수 있어 넘기지 않는다
    logAuthError(
      "address/search",
      controller.signal.aborted ? "timeout" : "network",
    );
    return { ok: false };
  } finally {
    clearTimeout(timer);
  }
}
