import { afterEach, describe, expect, it, vi } from "vitest";

import { fetchNaverProfile, NAVER_API_DEFAULT_BASE } from "./userinfo";

let errorLog: ReturnType<typeof vi.spyOn>;
const logged = () => JSON.stringify(errorLog.mock.calls);
const spy = () => {
  errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
};
afterEach(() => vi.restoreAllMocks());

const TOKEN = "SECRET-NAVER-ACCESS-TOKEN";
const OK_BODY = {
  resultcode: "00",
  message: "success",
  response: { id: "n-1", email: "a@naver.com", name: "홍길동" },
};
const respond = (status = 200, body: unknown = OK_BODY) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

describe("fetchNaverProfile (이슈 #276)", () => {
  it("GET {공식 주소}/v1/nid/me · 토큰은 Authorization 머리글로만", async () => {
    spy();
    const fetchImpl = vi.fn(() => respond());
    const r = await fetchNaverProfile({
      token: TOKEN,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(r).toEqual({
      sub: "n-1",
      email: "a@naver.com",
      email_verified: true,
      name: "홍길동",
    });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(NAVER_API_DEFAULT_BASE).toBe("https://openapi.naver.com");
    expect(url).toBe("https://openapi.naver.com/v1/nid/me");
    expect(url).not.toContain(TOKEN); // 주소에 토큰을 넣지 않는다
    expect((init.headers as Record<string, string>).Authorization).toBe(
      `Bearer ${TOKEN}`,
    );
    expect(logged()).not.toContain(TOKEN);
  });

  it("시험 전용 주소는 이 컴퓨터(고리) 주소만 받는다", async () => {
    spy();
    const fetchImpl = vi.fn(() => respond());
    await fetchNaverProfile({
      token: TOKEN,
      baseUrl: "http://127.0.0.1:54321",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect((fetchImpl.mock.calls[0] as unknown as [string])[0]).toBe(
      "http://127.0.0.1:54321/v1/nid/me",
    );
    await fetchNaverProfile({
      token: TOKEN,
      baseUrl: "https://evil.example",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect((fetchImpl.mock.calls[1] as unknown as [string])[0]).toBe(
      "https://openapi.naver.com/v1/nid/me",
    );
  });

  it("토큰이 비었으면 네이버를 부르지 않는다", async () => {
    const fetchImpl = vi.fn(() => respond());
    for (const token of ["", "   ", undefined, null]) {
      expect(
        await fetchNaverProfile({
          token,
          fetchImpl: fetchImpl as unknown as typeof fetch,
        }),
      ).toBeNull();
    }
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("실패는 던지지 않고 null · 기록에는 단계와 상태만(토큰 · 이메일 · 응답 없음)", async () => {
    spy();
    for (const make of [
      () =>
        respond(401, { resultcode: "024", message: "Authentication failed" }),
      () => respond(500, "x"),
      () => respond(200, { resultcode: "00", message: "success" }),
      () => Promise.reject(new Error(`boom ${TOKEN} a@b.co`)),
    ]) {
      const r = await fetchNaverProfile({
        token: TOKEN,
        fetchImpl: vi.fn(make) as unknown as typeof fetch,
      });
      expect(r).toBeNull();
    }
    const log = logged();
    expect(log).toContain("naver-userinfo");
    expect(log).not.toContain(TOKEN);
    expect(log).not.toContain("a@b.co");
    expect(log).not.toContain("a@naver.com");
  });

  it("성공해도 어떤 이메일이 왔는지 종류만 기록한다(naver · external · none) — 주소 · 이름 · 토큰은 없음", async () => {
    for (const [email, kind] of [
      ["a@naver.com", "ok_naver"],
      ["secret.person@gmail.com", "ok_external"],
      [undefined, "ok_none"],
    ] as const) {
      spy();
      await fetchNaverProfile({
        token: TOKEN,
        fetchImpl: vi.fn(() =>
          respond(200, {
            ...OK_BODY,
            response: { id: "n-1", email, name: "홍길동" },
          }),
        ) as unknown as typeof fetch,
      });
      const log = logged();
      expect(log, kind).toContain("naver-userinfo");
      expect(log, kind).toContain(kind);
      for (const secret of [TOKEN, "gmail", "secret.person", "홍길동", "n-1"]) {
        expect(log, `${kind}:${secret}`).not.toContain(secret);
      }
      vi.restoreAllMocks();
    }
  });
});
