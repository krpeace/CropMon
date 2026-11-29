import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LEGAL_DOCS } from "@/domain/legal";
import {
  confirmThisSeasonStart,
  readCropFarm,
  readCurrentSeason,
  setThisSeasonStart,
} from "@/infra/supabase/crop";
import { readUserFromClaims } from "@/infra/supabase/current-user";
import { updateFarm } from "@/infra/supabase/farm";
import { readMyConsent } from "@/infra/supabase/member-consent";

import { POST } from "./route";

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
vi.mock("@/infra/supabase/farm", () => ({ updateFarm: vi.fn() }));
vi.mock("@/infra/supabase/crop", () => ({
  readCropFarm: vi.fn(),
  readCurrentSeason: vi.fn(),
  setThisSeasonStart: vi.fn(),
  confirmThisSeasonStart: vi.fn(),
}));

const user = vi.mocked(readUserFromClaims);
const consent = vi.mocked(readMyConsent);
const farm = vi.mocked(readCropFarm);
const current = vi.mocked(readCurrentSeason);
const set = vi.mocked(setThisSeasonStart);
const confirm = vi.mocked(confirmThisSeasonStart);
const update = vi.mocked(updateFarm);

const ORIGIN = "http://localhost:3000";
const DONE = {
  ok: true as const,
  termsVersion: LEGAL_DOCS.terms.version,
  privacyVersion: LEGAL_DOCS.privacy.version,
};
const FARM = {
  farmId: "f1",
  cropId: "apple",
  seasonTypeId: "apple-main",
  stnId: "101",
  kcSetId: "apple-k1",
  stageDays: [30, 60, 90, 40] as [number, number, number, number],
  yearlyMmdd: "04-01",
};

const post = (
  body: unknown,
  headers: Record<string, string> = { "content-type": "application/json" },
) =>
  POST(
    new Request(`${ORIGIN}/auth/farm/season`, {
      method: "POST",
      headers,
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
const START = { action: "start", scope: "this", mmdd: "04-10" };

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-04-15T09:00:00+09:00") });
  vi.stubEnv("MEMBERS_ENABLED", "true");
  user.mockResolvedValue({ id: "u1" } as never);
  consent.mockResolvedValue(DONE);
  farm.mockResolvedValue({ ok: true, farm: FARM });
  current.mockResolvedValue({
    seasonId: "s1",
    start: "2026-04-01",
    end: "2026-11-11",
    source: "default",
  } as never);
  set.mockResolvedValue({ ok: true });
  confirm.mockResolvedValue({ ok: true });
  update.mockResolvedValue("ok");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("POST /auth/farm/season — 검사 순서", () => {
  it("스위치 끔 404 · 다른 사이트 403 · 비로그인 401 · 동의 전 403", async () => {
    vi.stubEnv("MEMBERS_ENABLED", "false");
    expect((await post({ action: "confirm" })).status).toBe(404);
    vi.stubEnv("MEMBERS_ENABLED", "true");
    expect(
      (
        await post(
          { action: "confirm" },
          { "content-type": "application/json", origin: "https://evil.test" },
        )
      ).status,
    ).toBe(403);
    user.mockResolvedValueOnce(null);
    expect((await post({ action: "confirm" })).status).toBe(401);
    consent.mockResolvedValueOnce({ ...DONE, termsVersion: null } as never);
    expect((await post({ action: "confirm" })).status).toBe(403);
    expect(confirm).not.toHaveBeenCalled();
    expect(set).not.toHaveBeenCalled();
  });

  it.each([
    ["JSON 아님", "x"],
    ["모르는 동작", { action: "delete" }],
    ["모르는 칸", { action: "confirm", farmId: "other" }],
    ["날짜 모양", { ...START, mmdd: "4-10" }],
    ["없는 날", { ...START, mmdd: "02-30" }],
    ["모르는 범위", { ...START, scope: "forever" }],
  ])("%s → 400", async (_, body) => {
    expect((await post(body)).status).toBe(400);
    expect(set).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });
});

describe("[맞아요]", () => {
  it("confirm_this_season_start 만 부른다 → 204", async () => {
    expect((await post({ action: "confirm" })).status).toBe(204);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(set).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });
  it("DB 가 거절하면 422 + 쉬운 말", async () => {
    confirm.mockResolvedValue({
      ok: false,
      code: "P0002",
      message: "no current season",
    });
    const res = await post({ action: "confirm" });
    expect(res.status).toBe(422);
    expect((await res.json()).startError).toBeTruthy();
  });
});

describe("[다른 날이었어요]", () => {
  it("올해만: 지금 작기 해의 날짜로 set_this_season_start", async () => {
    expect((await post(START)).status).toBe(204);
    expect(set).toHaveBeenCalledWith(expect.anything(), "2026-04-10");
    expect(update).not.toHaveBeenCalled();
  });

  it("오늘까지만: 오늘은 되고 내일은 422, DB 를 부르지 않는다", async () => {
    expect((await post({ ...START, mmdd: "04-15" })).status).toBe(204);
    set.mockClear();
    const res = await post({ ...START, mmdd: "04-16" });
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({
      startError: "오늘까지만 고를 수 있어요",
    });
    expect(set).not.toHaveBeenCalled();
  });

  it("매년: 농장의 매년 날짜만 바꾸고(다른 설정은 그대로) 확인까지 남긴다", async () => {
    expect((await post({ ...START, scope: "yearly" })).status).toBe(204);
    expect(update).toHaveBeenCalledWith(expect.anything(), "f1", {
      season_start_mmdd: "04-10",
      season_start_source: "user",
    });
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(set).not.toHaveBeenCalled();
  });

  it("DB 거절 422 · 농장 없음/작물 공통 409 · 지금 작기 줄 없음 422", async () => {
    set.mockResolvedValueOnce({
      ok: false,
      code: "22023",
      message: "start date out of range",
    });
    expect((await post(START)).status).toBe(422);
    farm.mockResolvedValueOnce({ ok: true, farm: null });
    expect((await post(START)).status).toBe(409);
    farm.mockResolvedValueOnce({
      ok: true,
      farm: { ...FARM, cropId: "common" },
    });
    expect((await post(START)).status).toBe(409);
    current.mockResolvedValueOnce(null);
    expect((await post(START)).status).toBe(422);
    farm.mockResolvedValueOnce({ ok: false });
    expect((await post(START)).status).toBe(502);
  });
});
