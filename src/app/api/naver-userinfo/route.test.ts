import { beforeEach, describe, expect, it, vi } from "vitest";

const members = vi.hoisted(() => ({ on: true }));
const naver = vi.hoisted(() => ({ fetchNaverProfile: vi.fn() }));

vi.mock("@/app/_lib/members", () => ({
  membersEnabledNow: async () => members.on,
}));
vi.mock("@/infra/naver/userinfo", () => naver);

import * as route from "./route";

const PROFILE = {
  sub: "n-1",
  email: "a@b.co",
  email_verified: false,
  name: "홍길동",
};
const call = (authorization?: string) =>
  route.GET(
    new Request("https://cropmon.kr/api/naver-userinfo", {
      headers:
        authorization === undefined ? {} : { Authorization: authorization },
    }),
  );

beforeEach(() => {
  members.on = true;
  naver.fetchNaverProfile.mockReset();
  naver.fetchNaverProfile.mockResolvedValue(PROFILE);
});

describe("GET /api/naver-userinfo (이슈 #276)", () => {
  it("회원제 스위치가 꺼져 있으면 404 · 네이버를 부르지 않는다", async () => {
    members.on = false;
    const res = await call("Bearer abc");
    expect(res.status).toBe(404);
    expect(naver.fetchNaverProfile).not.toHaveBeenCalled();
  });

  it("Authorization 이 없거나 모양이 틀리면 401 · 빈 본문 · 네이버를 부르지 않는다", async () => {
    for (const header of [
      undefined,
      "",
      "Basic abc",
      "Bearer ",
      "Bearer a b",
    ]) {
      const res = await call(header);
      expect(res.status).toBe(401);
      expect(await res.text()).toBe("");
    }
    expect(naver.fetchNaverProfile).not.toHaveBeenCalled();
  });

  it("성공하면 평평한 프로필을 JSON 으로 · 저장하지 않는다", async () => {
    const res = await call("Bearer abc.def-1_2~3+/=");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(await res.json()).toEqual(PROFILE);
    expect(naver.fetchNaverProfile).toHaveBeenCalledWith({
      token: "abc.def-1_2~3+/=",
      baseUrl: process.env.NAVER_API_BASE,
    });
  });

  it("네이버가 거절하면 401 · 빈 본문", async () => {
    naver.fetchNaverProfile.mockResolvedValue(null);
    const res = await call("Bearer abc");
    expect(res.status).toBe(401);
    expect(await res.text()).toBe("");
  });

  it("GET 만 있다", () => {
    for (const m of ["POST", "PUT", "PATCH", "DELETE"]) {
      expect(m in route).toBe(false);
    }
  });
});
