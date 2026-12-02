import { describe, expect, it } from "vitest";

import { flattenNaverProfile, naverEmailKind } from "./naver-profile";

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
  it("response 안의 값을 sub · name · picture 로 꺼내고, @naver.com 이메일은 인증됨으로 준다", () => {
    expect(
      flattenNaverProfile({
        ...OK,
        response: { ...OK.response, email: "farmer@naver.com" },
      }),
    ).toEqual({
      sub: "naver-user-id-1",
      email: "farmer@naver.com",
      email_verified: true,
      name: "홍길동",
      preferred_username: "사과농부",
      picture: "https://phinf.pstatic.net/a.png",
    });
  });

  it("@naver.com 은 대소문자와 상관없이 인증됨", () => {
    for (const email of ["nong@naver.com", "Nong@NAVER.com"]) {
      const out = flattenNaverProfile({
        ...OK,
        response: { ...OK.response, email },
      });
      expect(out?.email).toBe(email);
      expect(out?.email_verified).toBe(true);
    }
  });

  // 외부 주소(연락처 이메일)는 네이버가 인증 여부를 알려 주지 않는다. 인증됨으로 주면 같은 메일의 카카오 · 구글 계정에 저절로 합쳐지고,
  // 인증 안 됨으로 주면 Supabase 가 로그인을 막는다 → 메일 없는 회원으로 만든다(Supabase 의 「이메일 없는 사용자 허용」을 켠다).
  it("외부 주소 · naver.com 비슷한 주소는 이메일을 빼고 준다(메일 없는 회원)", () => {
    for (const email of [
      "farmer@example.com",
      "a@naver.com.evil.kr",
      "a@evilnaver.com",
      "a@sub.naver.com",
      "a@naver.co",
    ]) {
      const out = flattenNaverProfile({
        ...OK,
        response: { ...OK.response, email },
      });
      expect(out, email).not.toBeNull();
      expect(out, email).not.toHaveProperty("email");
      expect(out, email).not.toHaveProperty("email_verified");
      expect(out?.sub).toBe("naver-user-id-1");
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

describe("naverEmailKind — 기록용 분류(주소 자체는 안 남긴다)", () => {
  const make = (email: unknown) => ({
    resultcode: "00",
    response: { id: "x", email },
  });
  it("naver · external · none", () => {
    expect(naverEmailKind(make("a@naver.com"))).toBe("naver");
    expect(naverEmailKind(make("a@gmail.com"))).toBe("external");
    expect(naverEmailKind(make("a@naver.com.evil.kr"))).toBe("external");
    for (const e of [undefined, "", "no-at", "a b@c.d", 5]) {
      expect(naverEmailKind(make(e)), String(e)).toBe("none");
    }
    expect(naverEmailKind(null)).toBe("none");
    expect(naverEmailKind({ resultcode: "00" })).toBe("none");
  });
});
