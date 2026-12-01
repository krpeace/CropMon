import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

/**
 * 로그인 공식 심볼 파일 (docs/SOCIAL_LOGIN.md 9장).
 * 각 회사 공식 배포 파일을 그대로 쓴다 — 직접 그리거나 바꾸지 않는다(심사 조건).
 * 파일이 바뀌면 이 시험이 알려 준다.
 */
const root = process.cwd();
const read = (rel: string) => readFileSync(path.join(root, rel));

describe("카카오 공식 심볼", () => {
  const file = "public/brand/login/kakao-icon.png";

  it("공식 파일(kakao_login_light.png 192×192) 그대로다", () => {
    const bytes = read(file);
    expect(createHash("sha256").update(bytes).digest("hex").slice(0, 12)).toBe(
      "52530053de4b",
    );
    // PNG 머리말: 서명 8바이트 뒤 IHDR 의 너비 · 높이
    expect(bytes.subarray(1, 4).toString("ascii")).toBe("PNG");
    expect(bytes.readUInt32BE(16)).toBe(192);
    expect(bytes.readUInt32BE(20)).toBe(192);
  });

  it("로그인 시트의 카카오 버튼이 이 파일을 쓴다", () => {
    const sheets = read("src/app/_components/shell/Sheets.tsx").toString(
      "utf-8",
    );
    expect(sheets).toContain("/brand/login/kakao-icon.png");
  });
});

/** 구글 · 네이버 공식 아이콘(2026-12-01 사용자가 받아 올림). 이름 · 크기 · 해시가 문서(SOCIAL_LOGIN.md 9장)와 같아야 한다. */
describe.each([
  {
    file: "public/brand/login/google-neutral.png",
    hash: "b03f752dce9e",
    size: 160, // ThemeNeutral · Show text=No · Shape=Square · 4x (G만, 테두리 없음)
  },
  {
    file: "public/brand/login/naver-icon-light.png",
    hash: "83eeef830bee",
    size: 224, // NAVER_login_Light_KR_green_icon_H56
  },
  {
    file: "public/brand/login/naver-icon-dark.png",
    hash: "24c798d869bf",
    size: 224, // NAVER_login_Dark_KR_green_icon_H56
  },
])("공식 아이콘 $file", ({ file, hash, size }) => {
  it("공식 파일 그대로다", () => {
    const bytes = read(file);
    expect(createHash("sha256").update(bytes).digest("hex").slice(0, 12)).toBe(
      hash,
    );
    expect(bytes.readUInt32BE(16)).toBe(size);
    expect(bytes.readUInt32BE(20)).toBe(size);
  });

  it("로그인 시트가 이 파일을 쓴다", () => {
    const sheets = read("src/app/_components/shell/Sheets.tsx").toString(
      "utf-8",
    );
    expect(sheets).toContain(file.replace("public", ""));
  });
});

it("옛 구글 SVG · 네이버 흰 아이콘은 지웠다", () => {
  for (const old of ["google-light.svg", "google-dark.svg", "naver-icon.png"]) {
    expect(() => read(`public/brand/login/${old}`)).toThrow();
  }
});
