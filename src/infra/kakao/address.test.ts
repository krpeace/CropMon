import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { KAKAO_LOCAL_DEFAULT_BASE, searchKakaoAddress } from "./address";

const QUERY = "춘천시 신북읍 천전리 1";
const KEY = "test-rest-key";
const BODY = {
  documents: [
    {
      address_name: "강원특별자치도 춘천시 신북읍 천전리 1",
      x: "127.7501",
      y: "37.9301",
      address: {
        address_name: "강원특별자치도 춘천시 신북읍 천전리 1",
        b_code: "5111025022",
      },
      road_address: { address_name: "강원특별자치도 춘천시 신북읍 천전길 1" },
    },
    {
      address_name: "강원특별자치도 춘천시 신북읍",
      x: "bad",
      y: "37.9",
      address: null,
      road_address: null,
    },
  ],
};

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status });

let logs: string[];
beforeEach(() => {
  logs = [];
  for (const method of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      logs.push(JSON.stringify(args));
    });
  }
});
afterEach(() => vi.restoreAllMocks());

/** 서버 기록에 주소 · 응답 원문 · 키가 없다 (이슈 #218 구현 조건 ③). */
const expectCleanLogs = () => {
  const all = logs.join("\n");
  for (const secret of [QUERY, "천전", "춘천", "127.75", "5111025022", KEY]) {
    expect(all, secret).not.toContain(secret);
  }
};

describe("카카오 주소 검색", () => {
  it("② 카카오로 가는 것은 주소 글자와 키뿐 (회원 값 · 본문 없음)", async () => {
    const calls: [string, RequestInit][] = [];
    await searchKakaoAddress({
      query: QUERY,
      restKey: KEY,
      fetchImpl: (async (url: string, init: RequestInit) => {
        calls.push([url, init]);
        return reply(200, BODY);
      }) as unknown as typeof fetch,
    });
    expect(calls).toHaveLength(1);
    const [url, init] = calls[0];
    const u = new URL(url);
    expect(`${u.origin}${u.pathname}`).toBe(
      `${KAKAO_LOCAL_DEFAULT_BASE}/v2/local/search/address.json`,
    );
    expect([...u.searchParams.keys()].sort()).toEqual(["query", "size"]);
    expect(u.searchParams.get("query")).toBe(QUERY);
    expect(init.headers).toEqual({ Authorization: `KakaoAK ${KEY}` });
    expect(init.method ?? "GET").toBe("GET");
    expect(init.body).toBeUndefined();
    expectCleanLogs();
  });

  it("도로명 · 지번 · 법정동 코드 · 좌표로 옮기고, 좌표를 못 읽는 줄은 버린다", async () => {
    const out = await searchKakaoAddress({
      query: QUERY,
      restKey: KEY,
      fetchImpl: (async () => reply(200, BODY)) as unknown as typeof fetch,
    });
    expect(out).toEqual({
      ok: true,
      results: [
        {
          road: "강원특별자치도 춘천시 신북읍 천전길 1",
          jibun: "강원특별자치도 춘천시 신북읍 천전리 1",
          bjdCode: "5111025022",
          lat: 37.9301,
          lon: 127.7501,
        },
      ],
    });
  });

  it("키가 없으면 부르지 않고 unavailable", async () => {
    const fetchImpl = vi.fn();
    for (const restKey of [undefined, "", "  "]) {
      expect(
        await searchKakaoAddress({ query: QUERY, restKey, fetchImpl }),
      ).toEqual({ ok: false });
    }
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it.each([
    ["401", async () => reply(401, { msg: `${QUERY} 거절` })],
    ["깨진 본문", async () => new Response("<html>춘천</html>")],
    [
      "연결 실패",
      async () => {
        throw new Error(`fetch failed ${QUERY} ${KEY}`);
      },
    ],
  ])(
    "카카오 실패(%s)는 던지지 않고 unavailable, 기록은 깨끗",
    async (_, impl) => {
      const out = await searchKakaoAddress({
        query: QUERY,
        restKey: KEY,
        fetchImpl: impl as unknown as typeof fetch,
      });
      expect(out).toEqual({ ok: false });
      expectCleanLogs();
    },
  );

  it("시험용 주소는 이 컴퓨터 주소만 받는다", async () => {
    const seen: string[] = [];
    const fetchImpl = (async (url: string) => {
      seen.push(new URL(url).origin);
      return reply(200, { documents: [] });
    }) as unknown as typeof fetch;
    for (const baseUrl of ["http://127.0.0.1:54321", "https://evil.example"]) {
      await searchKakaoAddress({
        query: QUERY,
        restKey: KEY,
        baseUrl,
        fetchImpl,
      });
    }
    expect(seen).toEqual(["http://127.0.0.1:54321", KAKAO_LOCAL_DEFAULT_BASE]);
  });
});
