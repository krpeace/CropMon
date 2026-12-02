import { describe, expect, it } from "vitest";

import { HELP_COPY, HELP_KEYS, helpTip, safeMore } from "./help-copy";

describe("툴팁 문구 한 파일 (이슈 #274, 결정 0092)", () => {
  it("열쇠는 제안 문서 3장의 19개 용어", () => {
    expect(HELP_KEYS).toEqual([
      "maxStorage",
      "remaining",
      "shortage",
      "irrigationStart",
      "statusWord",
      "soilStatusWord",
      "evapDemand",
      "kc",
      "fieldCapacity",
      "wiltingPoint",
      "soilType",
      "rootDepth",
      "irrigationEfficiency",
      "station",
      "irrigatedArea",
      "season",
      "gdd",
      "anomaly",
      "solarSum",
    ]);
    for (const key of HELP_KEYS) {
      expect(HELP_COPY[key].term.length, key).toBeGreaterThan(0);
    }
  });

  it("지금은 문구를 넣지 않았다 — 열쇠마다 비어 있어 ⓘ 가 하나도 그려지지 않는다", () => {
    for (const key of HELP_KEYS) {
      expect(HELP_COPY[key].text, key).toBe("");
      expect(HELP_COPY[key].more, key).toBe("");
      expect(helpTip(key), key).toBeNull();
    }
  });

  it("문구가 비면 null, 공백뿐이어도 null", () => {
    expect(helpTip("kc", { kc: { text: "" } })).toBeNull();
    expect(helpTip("kc", { kc: { text: "   " } })).toBeNull();
  });

  it("문구를 채우면 보이고, 자세히 링크는 비어 있으면 없다", () => {
    expect(helpTip("kc", { kc: { text: "물 계수 설명" } })).toEqual({
      term: "물 계수",
      text: "물 계수 설명",
      more: null,
    });
    expect(
      helpTip("kc", { kc: { text: "설명", more: "/help#kc" } })?.more,
    ).toBe("/help#kc");
  });

  it("자세히 링크는 사이트 안 주소만 — 바깥 주소 · 스킴 · 경로 겹침은 버린다", () => {
    expect(safeMore("/help#kc")).toBe("/help#kc");
    expect(safeMore("/help")).toBe("/help");
    for (const bad of [
      "https://evil.example/x",
      "//evil.example/x",
      "/\\evil.example",
      "javascript:alert(1)",
      "help#kc",
      "",
      " /help",
    ]) {
      expect(safeMore(bad), bad).toBeNull();
    }
  });
});
