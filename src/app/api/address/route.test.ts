import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LEGAL_DOCS } from "@/domain/legal";
import { searchKakaoAddress } from "@/infra/kakao/address";
import { readUserFromClaims } from "@/infra/supabase/current-user";
import { readMyConsent } from "@/infra/supabase/member-consent";

import * as route from "./route";

vi.mock("@/app/_lib/members", async () => {
  const { membersEnabled } = await import("@/domain/members-switch");
  return { membersEnabledNow: async () => membersEnabled(process.env) };
});
vi.mock("@/app/_lib/supabase/server-client", () => ({
  createSupabaseServerClient: vi.fn(async () => ({})),
}));
vi.mock("@/infra/supabase/current-user", () => ({
  readUserFromClaims: vi.fn(),
}));
vi.mock("@/infra/supabase/member-consent", () => ({ readMyConsent: vi.fn() }));
vi.mock("@/infra/kakao/address", () => ({ searchKakaoAddress: vi.fn() }));

const user = vi.mocked(readUserFromClaims);
const consent = vi.mocked(readMyConsent);
const search = vi.mocked(searchKakaoAddress);

const ORIGIN = "http://localhost:3000";
const DONE = {
  ok: true as const,
  termsVersion: LEGAL_DOCS.terms.version,
  privacyVersion: LEGAL_DOCS.privacy.version,
};
const post = (body: unknown, headers: Record<string, string> = {}) =>
  route.POST(
    new Request(`${ORIGIN}/api/address`, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );

beforeEach(() => {
  vi.stubEnv("MEMBERS_ENABLED", "true");
  vi.stubEnv("KAKAO_REST_API_KEY", "server-only-key");
  user.mockReset().mockResolvedValue({ id: "member-1" });
  consent.mockReset().mockResolvedValue(DONE);
  search.mockReset().mockResolvedValue({ ok: true, results: [] });
});
afterEach(() => vi.unstubAllEnvs());

describe("POST /api/address", () => {
  it("라. 주소창 값으로 받는 GET 은 없다 (서버 접속 기록에 주소가 남지 않게)", () => {
    expect("GET" in route).toBe(false);
  });

  it("스위치 끔 404", async () => {
    vi.stubEnv("MEMBERS_ENABLED", "");
    expect((await post({ query: "춘천시" })).status).toBe(404);
    expect(search).not.toHaveBeenCalled();
  });

  it("다른 사이트 403 · 비로그인 401 · 동의 전 403 — 카카오를 부르지 않는다", async () => {
    expect(
      (await post({ query: "춘천시" }, { origin: "https://evil.example" }))
        .status,
    ).toBe(403);
    user.mockResolvedValueOnce(null);
    expect((await post({ query: "춘천시" })).status).toBe(401);
    consent.mockResolvedValueOnce({ ok: false });
    expect((await post({ query: "춘천시" })).status).toBe(403);
    expect(search).not.toHaveBeenCalled();
  });

  it.each([
    ["너무 짧음", { query: "춘" }],
    ["너무 김", { query: "가".repeat(101) }],
    ["글이 아님", { query: 1 }],
    ["깨진 JSON", "{"],
  ])("틀린 입력(%s) 400", async (_, body) => {
    expect((await post(body)).status).toBe(400);
    expect(search).not.toHaveBeenCalled();
  });

  it("② 카카오 함수에는 다듬은 주소 · 서버 키 · 시험 주소만 넘긴다", async () => {
    await post({ query: "  춘천시 신북읍  " });
    expect(search).toHaveBeenCalledWith({
      query: "춘천시 신북읍",
      restKey: "server-only-key",
      baseUrl: undefined,
    });
  });

  it("결과를 그대로 돌려주고 캐시하지 않는다. 키는 응답에 없다", async () => {
    const res = await post({ query: "춘천시" });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ ok: true, results: [] });
    expect(text).not.toContain("server-only-key");
  });

  it("키 없음 · 카카오 실패는 200 { ok: false } — 화면이 지점 직접 고르기로 바꾼다", async () => {
    search.mockResolvedValueOnce({ ok: false });
    const res = await post({ query: "춘천시" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: false });
  });
});
