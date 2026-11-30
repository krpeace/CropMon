import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LEGAL_DOCS } from "@/domain/legal";
import { EMPTY_NOTICE_STATE, DEFAULT_NOTIFY } from "@/domain/notifications";
import { readUserFromClaims } from "@/infra/supabase/current-user";
import { readMyConsent } from "@/infra/supabase/member-consent";
import {
  markNoticeRowsRead,
  readMyNotice,
  writeMyNotice,
} from "@/infra/supabase/notifications";
import { readNotifications } from "@/services/notifications";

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
vi.mock("@/infra/supabase/notifications", () => ({
  readMyNotice: vi.fn(),
  writeMyNotice: vi.fn(),
  markNoticeRowsRead: vi.fn(),
}));
vi.mock("@/services/notifications", () => ({ readNotifications: vi.fn() }));

const user = vi.mocked(readUserFromClaims);
const consent = vi.mocked(readMyConsent);
const feed = vi.mocked(readNotifications);
const mine = vi.mocked(readMyNotice);
const write = vi.mocked(writeMyNotice);
const mark = vi.mocked(markNoticeRowsRead);

const DONE = {
  ok: true as const,
  termsVersion: LEGAL_DOCS.terms.version,
  privacyVersion: LEGAL_DOCS.privacy.version,
};
const DATA = {
  settings: DEFAULT_NOTIFY,
  state: EMPTY_NOTICE_STATE,
  rows: [],
  calc: null,
  registered: false,
  startConfirm: null,
};
const ROW = "99999999-2222-3333-4444-555555555555";

const post = (body: unknown, headers: Record<string, string> = {}) =>
  POST(
    new Request("http://localhost:3000/auth/notifications", {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );

beforeEach(() => {
  vi.stubEnv("MEMBERS_ENABLED", "true");
  user.mockResolvedValue({ id: "u1" } as never);
  consent.mockResolvedValue(DONE);
  feed.mockResolvedValue(DATA);
  mine.mockResolvedValue({ ok: true, settings: null, state: null });
  write.mockResolvedValue("ok");
  mark.mockResolvedValue("ok");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("GET /auth/notifications", () => {
  it.each([
    ["스위치 끔", () => vi.stubEnv("MEMBERS_ENABLED", "false"), 404],
    ["비로그인", () => user.mockResolvedValue(null), 401],
    [
      "동의 전",
      () => consent.mockResolvedValue({ ...DONE, termsVersion: null } as never),
      403,
    ],
  ])("%s → %s, 아무것도 읽지 않는다", async (_, arrange, code) => {
    arrange();
    expect((await GET()).status).toBe(code);
    expect(feed).not.toHaveBeenCalled();
  });

  it("본인 값을 캐시 없이 돌려준다", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(await res.json()).toEqual(DATA);
  });

  it("읽지 못하면 502", async () => {
    feed.mockResolvedValue(null);
    expect((await GET()).status).toBe(502);
  });
});

describe("POST /auth/notifications", () => {
  it.each([
    ["스위치 끔", () => vi.stubEnv("MEMBERS_ENABLED", "false"), 404, {}],
    ["다른 사이트", () => {}, 403, { origin: "https://evil.example" }],
    ["비로그인", () => user.mockResolvedValue(null), 401, {}],
    [
      "동의 전",
      () => consent.mockResolvedValue({ ...DONE, termsVersion: null } as never),
      403,
      {},
    ],
  ])("%s → %s, 쓰지 않는다", async (_, arrange, code, headers) => {
    arrange();
    const res = await post(
      { action: "read", keys: [`row:${ROW}`] },
      headers as Record<string, string>,
    );
    expect(res.status).toBe(code);
    expect(write).not.toHaveBeenCalled();
    expect(mark).not.toHaveBeenCalled();
  });

  it("틀린 값 400 · 8KB 초과 413 — 쓰지 않는다", async () => {
    for (const body of [
      { action: "read", keys: [] },
      { action: "settings", settings: { farmCalc: false } },
      { action: "merge", guides: { fontSize: { since: "x", read: true } } },
      { action: "nope" },
      "{not json",
    ]) {
      expect((await post(body)).status, JSON.stringify(body)).toBe(400);
    }
    expect(
      (await post({ action: "read", keys: ["x".repeat(9000)] })).status,
    ).toBe(413);
    expect((await post("a=1", { "content-type": "text/plain" })).status).toBe(
      400,
    );
    expect(write).not.toHaveBeenCalled();
    expect(mark).not.toHaveBeenCalled();
  });

  it("알림 줄 읽음은 표만, 안내 읽음은 내 줄의 notice_state 만 쓴다", async () => {
    expect((await post({ action: "read", keys: [`row:${ROW}`] })).status).toBe(
      204,
    );
    expect(mark).toHaveBeenCalledWith(
      expect.anything(),
      [ROW],
      expect.any(String),
    );
    expect(mine).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();

    mark.mockClear();
    expect(
      (await post({ action: "read", keys: ["guide:fontSize"] })).status,
    ).toBe(204);
    expect(mark).not.toHaveBeenCalled();
    expect(write).toHaveBeenCalledWith(expect.anything(), "u1", {
      notice_state: {
        v: 1,
        guides: { fontSize: { since: expect.any(String), read: true } },
        startRead: {},
      },
    });
  });

  it("합치기: 계정에 있던 읽음이 우선이고 처음 본 때는 이른 것", async () => {
    mine.mockResolvedValue({
      ok: true,
      settings: null,
      state: {
        v: 1,
        guides: {
          fontSize: { since: "2026-11-20T00:00:00Z", read: true },
        },
      },
    });
    const res = await post({
      action: "merge",
      guides: {
        fontSize: { since: "2026-11-25T00:00:00Z", read: false },
        farmRegister: { since: "2026-11-21T00:00:00Z", read: true },
      },
    });
    expect(res.status).toBe(204);
    expect(write).toHaveBeenCalledWith(expect.anything(), "u1", {
      notice_state: {
        v: 1,
        guides: {
          fontSize: { since: "2026-11-20T00:00:00Z", read: true },
          farmRegister: { since: "2026-11-21T00:00:00Z", read: true },
        },
        startRead: {},
      },
    });
  });

  it("설정은 notify_settings 만 쓴다", async () => {
    const settings = { farmCalc: false, todo: true, tips: false };
    expect((await post({ action: "settings", settings })).status).toBe(204);
    expect(write).toHaveBeenCalledWith(expect.anything(), "u1", {
      notify_settings: settings,
    });
  });

  it("내 줄을 못 읽으면 덮어쓰지 않고 502 · 줄이 없으면 409 · DB 오류 502", async () => {
    mine.mockResolvedValue({ ok: false });
    expect(
      (await post({ action: "read", keys: ["guide:fontSize"] })).status,
    ).toBe(502);
    expect(write).not.toHaveBeenCalled();

    mine.mockResolvedValue({ ok: true, settings: null, state: null });
    write.mockResolvedValueOnce("no-row");
    expect(
      (await post({ action: "read", keys: ["guide:fontSize"] })).status,
    ).toBe(409);
    mark.mockResolvedValueOnce("error");
    expect((await post({ action: "read", keys: [`row:${ROW}`] })).status).toBe(
      502,
    );
  });
});
