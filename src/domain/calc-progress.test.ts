import { describe, expect, it } from "vitest";

import { CALC_DURATION, calcDoneNotice } from "./calc-progress";

describe("걸리는 시간 글 (이슈 #230)", () => {
  it("보통 2~4분", () => {
    expect(CALC_DURATION).toBe("보통 2~4분 걸려요");
  });
});

describe("calcDoneNotice — 열어 둔 화면에서 반영 중 → 끝남일 때만 알림", () => {
  it("반영 중 → ok: 새 값으로 바뀌었어요", () => {
    expect(calcDoneNotice("pending", "ok", true)).toBe("새 값으로 바뀌었어요");
  });
  it("그 화면에 보일 농장 값이 없으면 '계산이 끝났어요'", () => {
    expect(calcDoneNotice("pending", "ok", false)).toBe("계산이 끝났어요");
  });
  it("반영 중 → failed: 다시 한다는 약속 없이", () => {
    for (const hasValue of [true, false]) {
      expect(calcDoneNotice("pending", "failed", hasValue)).toBe(
        "계산하지 못했어요. 설정은 저장돼 있어요",
      );
    }
  });
  it.each([
    [null, "ok"],
    [null, "failed"],
    [null, "pending"],
    ["ok", "ok"],
    ["failed", "ok"],
    ["ok", "pending"],
    ["pending", "pending"],
    ["pending", "unknown"],
    ["unknown", "ok"],
  ] as const)("%s → %s: 알림 없음", (before, after) => {
    expect(calcDoneNotice(before, after, true)).toBeNull();
  });
});
