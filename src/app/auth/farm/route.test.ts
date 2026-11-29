import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { FarmInput } from "@/domain/farm-settings";
import { LEGAL_DOCS } from "@/domain/legal";
import { readUserFromClaims } from "@/infra/supabase/current-user";
import { insertFarm, readMyFarm, updateFarm } from "@/infra/supabase/farm";
import { readFarmSeasons } from "@/infra/supabase/farm-dictionary";
import { readMyConsent } from "@/infra/supabase/member-consent";
import { readFarmContext } from "@/services/farm-context";

import { GET, POST } from "./route";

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
  insertFarm: vi.fn(),
  updateFarm: vi.fn(),
}));
vi.mock("@/infra/supabase/farm-dictionary", () => ({
  readFarmSeasons: vi.fn(),
}));
vi.mock("@/services/farm-context", () => ({ readFarmContext: vi.fn() }));

const user = vi.mocked(readUserFromClaims);
const consent = vi.mocked(readMyConsent);
const read = vi.mocked(readMyFarm);
const insert = vi.mocked(insertFarm);
const update = vi.mocked(updateFarm);
const seasons = vi.mocked(readFarmSeasons);
const context = vi.mocked(readFarmContext);

const ORIGIN = "http://localhost:3000";
const DONE = {
  ok: true as const,
  termsVersion: LEGAL_DOCS.terms.version,
  privacyVersion: LEGAL_DOCS.privacy.version,
};
const FARM: FarmInput = {
  name: "윗밭",
  address: "춘천시 신북읍",
  bjdCode: null,
  lat: null,
  lon: null,
  stnId: "101",
  cropId: "apple",
  seasonTypeId: "apple-main",
  areaM2: 3300,
  areaUnit: "m2",
  soilCode: "loam",
  soilSource: "default",
  irrigationMethod: "drip",
  zrM: null,
};
const season = (id: string, cropId: string, startMmdd: string) => ({
  seasonTypeId: id,
  cropId,
  name: id,
  startMmdd,
});

const post = (
  body: unknown,
  headers: Record<string, string> = { "content-type": "application/json" },
) =>
  POST(
    new Request(`${ORIGIN}/auth/farm`, {
      method: "POST",
      headers,
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );

beforeEach(() => {
  vi.stubEnv("MEMBERS_ENABLED", "true");
  user.mockReset().mockResolvedValue({ id: "member-1" });
  consent.mockReset().mockResolvedValue(DONE);
  read.mockReset().mockResolvedValue({ ok: true, farm: null });
  insert.mockReset().mockResolvedValue("ok");
  update.mockReset().mockResolvedValue("ok");
  context.mockReset().mockResolvedValue(null);
  seasons.mockReset().mockResolvedValue({
    ok: true,
    seasons: [
      season("apple-main", "apple", "04-01"),
      season("kimchi_cabbage-summer", "kimchi_cabbage", "07-01"),
    ],
  });
});
afterEach(() => vi.unstubAllEnvs());

const nothingWritten = () => {
  expect(insert).not.toHaveBeenCalled();
  expect(update).not.toHaveBeenCalled();
};

describe("공통 확인", () => {
  it("스위치 끔 404 (GET · POST)", async () => {
    vi.stubEnv("MEMBERS_ENABLED", "");
    expect((await GET()).status).toBe(404);
    expect((await post(FARM)).status).toBe(404);
    nothingWritten();
  });

  it("다른 사이트 403 · 비로그인 401 · 동의 전 403 — 아무것도 안 쓴다", async () => {
    expect(
      (
        await post(FARM, {
          "content-type": "application/json",
          origin: "https://evil.example",
        })
      ).status,
    ).toBe(403);
    user.mockResolvedValueOnce(null);
    expect((await post(FARM)).status).toBe(401);
    consent.mockResolvedValueOnce({ ok: false });
    expect((await post(FARM)).status).toBe(403);
    nothingWritten();
  });

  it("JSON 이 아니면 400 · 너무 크면 413", async () => {
    expect((await post(FARM, { "content-type": "text/plain" })).status).toBe(
      400,
    );
    expect((await post("{")).status).toBe(400);
    expect((await post("x".repeat(9000))).status).toBe(413);
    nothingWritten();
  });
});

describe("GET /auth/farm — 권하기 카드용", () => {
  it("미등록이면 등록 여부만 돌려주고 캐시하지 않는다", async () => {
    const none = await GET();
    expect(await none.json()).toEqual({ registered: false });
    expect(none.headers.get("cache-control")).toContain("no-store");
    expect(context).not.toHaveBeenCalled();
  });

  it("등록했으면 내 농장 맥락(화면에 쓰는 값)을 함께 돌려준다", async () => {
    const saved = { farmId: "f1", input: FARM, startMmdd: "04-01" };
    read.mockResolvedValueOnce({ ok: true, farm: saved });
    const mine = {
      selection: { stationId: 101, crop: "apple" as const },
      defaultKc: 3,
      addressShort: "신북읍",
      statusText: null,
    };
    context.mockResolvedValueOnce(mine);
    const res = await GET();
    expect(await res.json()).toEqual({ registered: true, farm: mine });
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(context.mock.calls[0][1]).toEqual(saved);
    // 한국 날짜 "YYYY-MM-DD"
    expect(context.mock.calls[0][2]).toMatch(/^\d{4}-\d\d-\d\d$/);
  });

  it("맥락을 만들 수 없는 농장(포도 등)은 farm: null", async () => {
    read.mockResolvedValueOnce({
      ok: true,
      farm: { farmId: "f1", input: FARM, startMmdd: "04-01" },
    });
    context.mockResolvedValueOnce(null);
    expect(await (await GET()).json()).toEqual({
      registered: true,
      farm: null,
    });
  });

  it("읽기 실패 502, 비로그인 401, 동의 전 403 — 맥락을 읽지 않는다", async () => {
    read.mockResolvedValueOnce({ ok: false });
    expect((await GET()).status).toBe(502);
    user.mockResolvedValueOnce(null);
    expect((await GET()).status).toBe(401);
    consent.mockResolvedValueOnce({ ok: false });
    expect((await GET()).status).toBe(403);
    expect(context).not.toHaveBeenCalled();
  });
});

describe("POST /auth/farm — 저장", () => {
  it("틀린 칸은 400 과 칸 이름", async () => {
    const res = await post({ ...FARM, areaM2: 0 });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ field: "areaM2" });
    nothingWritten();
  });

  it("운영 중이 아닌 지점 · 농장에서 닫힌 작형 · 작목과 안 맞는 작형은 400", async () => {
    for (const [patch, field] of [
      [{ stnId: "9999" }, "stnId"],
      [{ cropId: "grape", seasonTypeId: "grape-rainshelter" }, "seasonTypeId"],
      [{ seasonTypeId: "kimchi_cabbage-summer" }, "seasonTypeId"],
    ] as const) {
      const res = await post({ ...FARM, ...patch });
      expect(res.status, field).toBe(400);
      expect(await res.json()).toEqual({ field });
    }
    nothingWritten();
  });

  it("농장이 없으면 넣기: 작형 기본 시작일 'default' 와 함께, user_id 는 보내지 않는다", async () => {
    expect((await post(FARM)).status).toBe(204);
    expect(insert).toHaveBeenCalledTimes(1);
    const row = insert.mock.calls[0][1];
    expect(row).toMatchObject({
      season_start_mmdd: "04-01",
      season_start_source: "default",
    });
    expect(row).not.toHaveProperty("user_id");
    expect(update).not.toHaveBeenCalled();
  });

  it("있으면 고치기: 작형과 뿌리 깊이를 함께 바꾸면 ① 작물 → ② 뿌리 깊이 차례로", async () => {
    read.mockResolvedValue({
      ok: true,
      farm: { farmId: "f1", input: FARM, startMmdd: "04-01" },
    });
    const next = {
      ...FARM,
      cropId: "kimchi_cabbage",
      seasonTypeId: "kimchi_cabbage-summer",
      zrM: 0.5,
    };
    expect((await post(next)).status).toBe(204);
    expect(update.mock.calls.map((c) => [c[1], Object.keys(c[2])])).toEqual([
      [
        "f1",
        [
          "crop_id",
          "season_type_id",
          "kc_set_id",
          "season_start_mmdd",
          "season_start_source",
          "season_end_mmdd",
        ],
      ],
      ["f1", ["zr_m"]],
    ]);
    expect(insert).not.toHaveBeenCalled();
  });

  it("①이 실패하면 ②를 보내지 않는다", async () => {
    read.mockResolvedValue({
      ok: true,
      farm: { farmId: "f1", input: FARM, startMmdd: "04-01" },
    });
    update.mockResolvedValueOnce("error");
    const res = await post({
      ...FARM,
      cropId: "kimchi_cabbage",
      seasonTypeId: "kimchi_cabbage-summer",
      zrM: 0.5,
    });
    expect(res.status).toBe(502);
    expect(update).toHaveBeenCalledTimes(1);
  });

  it("바뀐 것이 없으면 쓰지 않고 204", async () => {
    read.mockResolvedValue({
      ok: true,
      farm: { farmId: "f1", input: FARM, startMmdd: "04-01" },
    });
    expect((await post(FARM)).status).toBe(204);
    nothingWritten();
  });

  it.each([
    ["exists", 409],
    ["rejected", 422],
    ["no-row", 409],
    ["error", 502],
  ] as const)("DB 결과 %s → %s", async (result, code) => {
    insert.mockResolvedValueOnce(result);
    expect((await post(FARM)).status).toBe(code);
  });

  it("농장 · 작형 사전을 못 읽으면 502, 아무것도 안 쓴다", async () => {
    read.mockResolvedValueOnce({ ok: false });
    expect((await post(FARM)).status).toBe(502);
    seasons.mockResolvedValueOnce({ ok: false });
    expect((await post(FARM)).status).toBe(502);
    nothingWritten();
  });
});
