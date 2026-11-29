import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LEGAL_DOCS } from "@/domain/legal";
import { readUserFromClaims } from "@/infra/supabase/current-user";
import { readMyFarm } from "@/infra/supabase/farm";
import { readMyConsent } from "@/infra/supabase/member-consent";
import { readFarmWater } from "@/services/farm-water-read";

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
vi.mock("@/infra/supabase/farm", () => ({ readMyFarm: vi.fn() }));
vi.mock("@/services/farm-water-read", () => ({ readFarmWater: vi.fn() }));

const user = vi.mocked(readUserFromClaims);
const consent = vi.mocked(readMyConsent);
const mine = vi.mocked(readMyFarm);
const water = vi.mocked(readFarmWater);

const DONE = {
  ok: true as const,
  termsVersion: LEGAL_DOCS.terms.version,
  privacyVersion: LEGAL_DOCS.privacy.version,
};
const SAVED = { farmId: "f1", startMmdd: "04-01", input: {} } as never;
const PAYLOAD = { state: "farm" } as never;

const get = (query = "") =>
  GET(new Request(`http://localhost:3000/auth/farm/water${query}`));

beforeEach(() => {
  vi.stubEnv("MEMBERS_ENABLED", "true");
  user.mockResolvedValue({ id: "u1" } as never);
  consent.mockResolvedValue(DONE);
  mine.mockResolvedValue({ ok: true, farm: SAVED });
  water.mockResolvedValue(PAYLOAD);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("GET /auth/farm/water", () => {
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
    const res = await get();
    expect(res.status).toBe(code);
    expect(mine).not.toHaveBeenCalled();
    expect(water).not.toHaveBeenCalled();
  });

  it("내 농장 값을 그대로 돌려주고 저장해 두지 않는다 (no-store)", async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(await res.json()).toEqual({ farm: PAYLOAD });
  });

  it("주소의 날짜 · 회차만 받는다 (농장 번호 · 지점은 받지 않는다)", async () => {
    await get("?d=2026-08-10&run=17&farm=other&st=108");
    expect(water).toHaveBeenCalledWith(expect.anything(), SAVED, {
      d: "2026-08-10",
      run: "17",
    });
  });

  it("미등록 · 화면에 없는 작목 · 작물 공통 → farm: null", async () => {
    water.mockResolvedValue(null);
    expect(await (await get()).json()).toEqual({ farm: null });
    mine.mockResolvedValue({ ok: true, farm: null });
    water.mockClear();
    expect(await (await get()).json()).toEqual({ farm: null });
    expect(water).not.toHaveBeenCalled();
  });

  it("DB 를 읽지 못하면 502, 기록에는 개인 값이 없다", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    water.mockRejectedValue(new Error("farm_water_daily 읽기 실패: x"));
    expect((await get()).status).toBe(502);
    expect(JSON.stringify(log.mock.calls)).not.toContain("f1");
    mine.mockResolvedValue({ ok: false });
    expect((await get()).status).toBe(502);
    log.mockRestore();
  });
});
