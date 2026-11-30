import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LEGAL_DOCS } from "@/domain/legal";
import { readUserFromClaims } from "@/infra/supabase/current-user";
import { readCalcStatus, readMyFarm } from "@/infra/supabase/farm";
import { readMyConsent } from "@/infra/supabase/member-consent";

import { GET } from "./route";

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
vi.mock("@/infra/supabase/farm", () => ({
  readMyFarm: vi.fn(),
  readCalcStatus: vi.fn(),
}));

const user = vi.mocked(readUserFromClaims);
const consent = vi.mocked(readMyConsent);
const mine = vi.mocked(readMyFarm);
const calc = vi.mocked(readCalcStatus);

const DONE = {
  ok: true as const,
  termsVersion: LEGAL_DOCS.terms.version,
  privacyVersion: LEGAL_DOCS.privacy.version,
};
const SAVED = { farmId: "f1", startMmdd: "04-01", input: {} } as never;

/** 다시 계산 요청 시각 — 응답에 그대로 실어 진행 부품이 흐른 시간을 그린다 (#239). */
const REQ = "2026-11-30T09:00:00Z";

beforeEach(() => {
  vi.stubEnv("MEMBERS_ENABLED", "true");
  user.mockResolvedValue({ id: "u1" } as never);
  consent.mockResolvedValue(DONE);
  mine.mockResolvedValue({ ok: true, farm: SAVED });
  calc.mockResolvedValue({
    phase: "pending",
    calculatedAt: null,
    times: { requestedAt: REQ, doneAt: null },
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("GET /auth/farm/calc (이슈 #230)", () => {
  it.each([
    ["스위치 끔", () => vi.stubEnv("MEMBERS_ENABLED", "false"), 404],
    ["비로그인", () => user.mockResolvedValue(null), 401],
    [
      "동의 전",
      () => consent.mockResolvedValue({ ...DONE, termsVersion: null } as never),
      403,
    ],
  ])("%s → %s, 농장을 읽지 않는다", async (_, arrange, code) => {
    arrange();
    expect((await GET()).status).toBe(code);
    expect(mine).not.toHaveBeenCalled();
    expect(calc).not.toHaveBeenCalled();
  });

  it.each([
    [
      "pending",
      { pending: true, result: null, requestedAt: REQ, doneAt: null },
    ],
    ["ok", { pending: false, result: "ok", requestedAt: REQ, doneAt: null }],
    [
      "failed",
      { pending: false, result: "failed", requestedAt: REQ, doneAt: null },
    ],
  ] as const)("%s → 반영 중 여부와 결과만, no-store", async (phase, answer) => {
    calc.mockResolvedValue({
      phase,
      calculatedAt: phase === "ok" ? "2026-11-30T00:00:00Z" : null,
      times: { requestedAt: REQ, doneAt: null },
    });
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(await res.json()).toEqual(answer);
    expect(calc).toHaveBeenCalledWith(expect.anything(), "f1");
  });

  it("미등록은 반영 중이 아니다", async () => {
    mine.mockResolvedValue({ ok: true, farm: null });
    expect(await (await GET()).json()).toEqual({
      pending: false,
      result: null,
      requestedAt: null,
      doneAt: null,
    });
    expect(calc).not.toHaveBeenCalled();
  });

  it("상태를 모르면(읽기 실패 · 줄 없음) 502 — '끝남'으로 답하지 않는다", async () => {
    calc.mockResolvedValue({
      phase: "unknown",
      calculatedAt: null,
      times: null,
    });
    expect((await GET()).status).toBe(502);
    mine.mockResolvedValue({ ok: false });
    expect((await GET()).status).toBe(502);
  });
});
