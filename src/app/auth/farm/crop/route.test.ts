import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LEGAL_DOCS } from "@/domain/legal";
import {
  readCropFarm,
  readCurrentSeason,
  setThisSeasonStart,
} from "@/infra/supabase/crop";
import { readCropDictionary } from "@/infra/supabase/crop-dictionary";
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
}));
vi.mock("@/infra/supabase/crop-dictionary", () => ({
  readCropDictionary: vi.fn(),
}));

const user = vi.mocked(readUserFromClaims);
const consent = vi.mocked(readMyConsent);
const farm = vi.mocked(readCropFarm);
const current = vi.mocked(readCurrentSeason);
const rpc = vi.mocked(setThisSeasonStart);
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
  kcSetId: null,
  stageDays: null,
  yearlyMmdd: "04-01",
};
const NONE = { kcSetId: null, stageDays: null, start: null };
const season = (id: string, cropId: string, editable: boolean) => ({
  seasonTypeId: id,
  cropId,
  name: id,
  startMmdd: "04-01",
  days: [30, 60, 90, 45] as [number, number, number, number],
  stageLabels: ["a", "b", "c", "d"],
  startEvent: "싹 튼 날",
  stageEditable: editable,
});
const kc = (id: string, cropId: string, isDefault: boolean) => ({
  kcSetId: id,
  setNo: 1,
  cropId,
  name: id,
  note: "",
  isDefault,
  ini: 0.5,
  mid: 1,
  end: 0.7,
});

const post = (body: unknown, headers: Record<string, string> = {}) =>
  POST(
    new Request(`${ORIGIN}/auth/farm/crop`, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    }),
  );

beforeEach(() => {
  vi.stubEnv("MEMBERS_ENABLED", "true");
  user.mockReset().mockResolvedValue({ id: "m" });
  consent.mockReset().mockResolvedValue(DONE);
  farm.mockReset().mockResolvedValue({ ok: true, farm: FARM });
  current.mockReset().mockResolvedValue({
    seasonId: "s1",
    start: "2026-04-01",
    end: "2026-11-11",
    source: "default",
  });
  rpc.mockReset().mockResolvedValue({ ok: true });
  update.mockReset().mockResolvedValue("ok");
  vi.mocked(readCropDictionary).mockResolvedValue({
    ok: true,
    dictionary: {
      seasons: [
        season("apple-main", "apple", true),
        season("kimchi_cabbage-summer", "kimchi_cabbage", false),
      ],
      kcSets: [kc("apple-k3", "apple", true), kc("apple-k1", "apple", false)],
    },
  });
});
afterEach(() => vi.unstubAllEnvs());

const nothing = () => {
  expect(update).not.toHaveBeenCalled();
  expect(rpc).not.toHaveBeenCalled();
};

describe("POST /auth/farm/crop", () => {
  it("스위치 끔 404 · 다른 사이트 403 · 비로그인 401 · 동의 전 403", async () => {
    vi.stubEnv("MEMBERS_ENABLED", "");
    expect((await post(NONE)).status).toBe(404);
    vi.stubEnv("MEMBERS_ENABLED", "true");
    expect((await post(NONE, { origin: "https://evil.example" })).status).toBe(
      403,
    );
    user.mockResolvedValueOnce(null);
    expect((await post(NONE)).status).toBe(401);
    consent.mockResolvedValueOnce({ ok: false });
    expect((await post(NONE)).status).toBe(403);
    nothing();
  });

  it("틀린 모양 400 · 농장 없음/작물 공통 409 · 읽기 실패 502", async () => {
    expect((await post({ ...NONE, extra: 1 })).status).toBe(400);
    farm.mockResolvedValueOnce({ ok: true, farm: null });
    expect((await post(NONE)).status).toBe(409);
    farm.mockResolvedValueOnce({
      ok: true,
      farm: { ...FARM, cropId: "common", seasonTypeId: null },
    });
    expect((await post(NONE)).status).toBe(409);
    farm.mockResolvedValueOnce({ ok: false });
    expect((await post(NONE)).status).toBe(502);
    nothing();
  });

  it("그 작물의 것이 아닌 재배 방식 · 고칠 수 없는 작형의 일수는 400", async () => {
    const bad = await post({ ...NONE, kcSetId: "kimchi_cabbage-k1" });
    expect(bad.status).toBe(400);
    expect(await bad.json()).toEqual({ field: "kcSetId" });
    farm.mockResolvedValueOnce({
      ok: true,
      farm: {
        ...FARM,
        cropId: "kimchi_cabbage",
        seasonTypeId: "kimchi_cabbage-summer",
      },
    });
    const days = await post({ ...NONE, stageDays: [15, 20, 15, 11] });
    expect(await days.json()).toEqual({ field: "stageDays" });
    nothing();
  });

  it("기본 재배 방식 · 기본 일수를 고르면 빈칸으로 본다 (바꾼 것 없음)", async () => {
    expect(
      (
        await post({
          kcSetId: "apple-k3",
          stageDays: [30, 60, 90, 45],
          start: null,
        })
      ).status,
    ).toBe(204);
    nothing();
  });

  it("순서: ① farms 한 번 → ② 올해만 함수", async () => {
    const order: string[] = [];
    update.mockImplementation(async () => {
      order.push("farms");
      return "ok";
    });
    rpc.mockImplementation(async () => {
      order.push("rpc");
      return { ok: true };
    });
    const res = await post({
      kcSetId: "apple-k1",
      stageDays: null,
      start: { scope: "this", mmdd: "04-10" },
    });
    expect(res.status).toBe(204);
    expect(order).toEqual(["farms", "rpc"]);
    expect(update.mock.calls[0]).toEqual([{}, "f1", { kc_set_id: "apple-k1" }]);
    expect(rpc.mock.calls[0][1]).toBe("2026-04-10");
  });

  it("①이 실패하면 ②를 부르지 않는다", async () => {
    update.mockResolvedValueOnce("rejected");
    const res = await post({
      kcSetId: "apple-k1",
      stageDays: null,
      start: { scope: "this", mmdd: "04-10" },
    });
    expect(res.status).toBe(422);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("②가 거절되면 422 와 쉬운 말, 앞의 저장이 남았는지 알려 준다", async () => {
    rpc.mockResolvedValue({
      ok: false,
      code: "22023",
      message: "season would already be over",
    });
    const both = await post({
      kcSetId: "apple-k1",
      stageDays: null,
      start: { scope: "this", mmdd: "01-10" },
    });
    expect(both.status).toBe(422);
    expect(await both.json()).toEqual({
      savedOther: true,
      startError: "이 날로 하면 작기가 이미 끝나요",
    });
    const only = await post({
      ...NONE,
      start: { scope: "this", mmdd: "01-10" },
    });
    expect(await only.json()).toEqual({
      savedOther: false,
      startError: "이 날로 하면 작기가 이미 끝나요",
    });
  });

  it("지금 작기 줄이 없으면 올해만은 못 바꾼다(아무것도 안 부름)", async () => {
    current.mockResolvedValue(null);
    const res = await post({
      ...NONE,
      start: { scope: "this", mmdd: "04-10" },
    });
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({
      savedOther: false,
      startError: "지금 바꿀 작기가 없어요",
    });
    nothing();
  });
});
