import { describe, expect, it } from "vitest";

import { flattenNaverProfile } from "./naver-profile";

const OK = {
  resultcode: "00",
  message: "success",
  response: {
    id: "naver-user-id-1",
    email: "farmer@example.com",
    name: "홍길동",
    nickname: "사과농부",
    profile_image: "https://phinf.pstatic.net/a.png",
  },
};

describe("flattenNaverProfile — 네이버 /v1/nid/me 응답을 평평하게 (이슈 #276)", () => {
  it("response 안의 값을 sub · email · name 으로 꺼낸다", () => {
    expect(flattenNaverProfile(OK)).toEqual({
      sub: "naver-user-id-1",
      email: "farmer@example.com",
      // 네이버 밖 주소는 네이버가 인증 여부를 알려 주지 않으므로 인증된 이메일로 다루지 않는다 — 같은 이메일의 다른 계정에 자동으로 이어 붙지 않게
      email_verified: false,
      name: "홍길동",
      preferred_username: "사과농부",
      picture: "https://phinf.pstatic.net/a.png",
    });
  });

  it("@naver.com 주소는 네이버가 주인을 확인한 주소라 인증됨(true)으로 준다", () => {
    for (const email of ["nong@naver.com", "Nong@NAVER.com"]) {
      const out = flattenNaverProfile({
        ...OK,
        response: { ...OK.response, email },
      });
      expect(out?.email).toBe(email);
      expect(out?.email_verified).toBe(true);
    }
  });

  it("naver.com 비슷한 다른 주소는 인증됨으로 주지 않는다", () => {
    for (const email of [
      "a@naver.com.evil.kr",
      "a@evilnaver.com",
      "a@sub.naver.com",
      "a@naver.co",
    ]) {
      const out = flattenNaverProfile({
        ...OK,
        response: { ...OK.response, email },
      });
      expect(out?.email_verified).toBe(false);
    }
  });

  it("이름이 없으면 별명을 이름으로 쓴다", () => {
    const out = flattenNaverProfile({
      ...OK,
      response: { ...OK.response, name: undefined },
    });
    expect(out?.name).toBe("사과농부");
  });

  it("이메일이 없으면 email 을 빼고 돌려준다(Supabase 가 메일 없는 사용자를 막는 것은 그쪽 설정)", () => {
    const out = flattenNaverProfile({
      ...OK,
      response: { ...OK.response, email: undefined },
    });
    expect(out).not.toBeNull();
    expect(out).not.toHaveProperty("email");
    expect(out).not.toHaveProperty("email_verified");
  });

  it("그림 주소는 https 만 받는다", () => {
    const out = flattenNaverProfile({
      ...OK,
      response: { ...OK.response, profile_image: "http://x.example/a.png" },
    });
    expect(out).not.toHaveProperty("picture");
  });

  it("실패 · 모양이 틀리면 null: resultcode 가 00 이 아님 · response 없음 · id 없음 · 문자열이 아님", () => {
    for (const bad of [
      null,
      undefined,
      "x",
      [],
      {},
      { ...OK, resultcode: "024" },
      { resultcode: "00", message: "success" },
      { ...OK, response: null },
      { ...OK, response: { ...OK.response, id: "" } },
      { ...OK, response: { ...OK.response, id: 123 } },
      { ...OK, response: { ...OK.response, id: " " } },
    ]) {
      expect(flattenNaverProfile(bad), JSON.stringify(bad)).toBeNull();
    }
  });

  it("이메일 모양이 아니면 버린다(공백 · 골뱅이 없음)", () => {
    for (const email of ["", "  ", "no-at-sign", "a b@c.d"]) {
      const out = flattenNaverProfile({
        ...OK,
        response: { ...OK.response, email },
      });
      expect(out, email).not.toHaveProperty("email");
    }
  });
});
