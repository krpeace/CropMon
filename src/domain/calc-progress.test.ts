import { describe, expect, it } from "vitest";

import {
  CALC_DURATION,
  CALC_SLOW_MS,
  calcDoneNotice,
  durationText,
  progressAnnounce,
  progressOf,
} from "./calc-progress";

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

describe("진행 부품의 값 (이슈 #239) — 흐른 시간 = 지금 − requested_at, 남은 시간은 말하지 않는다", () => {
  const REQ = "2026-11-30T09:00:00.000Z";
  const at = (s: number) => Date.parse(REQ) + s * 1000;
  const times = { requestedAt: REQ, doneAt: null };

  it("durationText: 「35초」 「1분 35초」 「4분」", () => {
    expect(durationText(35_000)).toBe("35초");
    expect(durationText(95_000)).toBe("1분 35초");
    expect(durationText(240_000)).toBe("4분");
    expect(durationText(0)).toBe("0초");
  });

  it("반영 중: 「1분 35초째」, 막대 = 흐른 ÷ 4분", () => {
    expect(progressOf("pending", times, at(95))).toEqual({
      kind: "running",
      ratio: 95 / 240,
      elapsedText: "1분 35초째",
      tookText: null,
    });
  });

  it("4분 경계: 4분까지는 반영 중, 넘으면 늦어짐 (막대는 1로 자름)", () => {
    expect(progressOf("pending", times, at(240))?.kind).toBe("running");
    const late = progressOf("pending", times, at(241));
    expect(late?.kind).toBe("late");
    expect(late?.ratio).toBe(1);
    expect(CALC_SLOW_MS).toBe(240_000);
  });

  it("기기 시계가 뒤로 어긋나 음수면 0", () => {
    expect(progressOf("pending", times, at(-30))).toMatchObject({
      ratio: 0,
      elapsedText: "0초째",
    });
  });

  it("끝: 걸린 시간 = done_at − requested_at, 실패, 모름은 없음", () => {
    expect(
      progressOf(
        "ok",
        { requestedAt: REQ, doneAt: "2026-11-30T09:02:40.000Z" },
        at(999),
      ),
    ).toEqual({
      kind: "done",
      ratio: 1,
      elapsedText: null,
      tookText: "2분 40초 걸렸어요",
    });
    expect(progressOf("failed", times, at(10))?.kind).toBe("failed");
    expect(progressOf("unknown", times, at(10))).toBeNull();
    expect(progressOf("pending", null, at(10))).toBeNull();
  });

  it("읽어 주는 글은 분 단위로만 바뀐다 (초마다 읽지 않게)", () => {
    expect(progressAnnounce(progressOf("pending", times, at(35))!)).toBe(
      "계산 반영 중, 1분 안",
    );
    expect(progressAnnounce(progressOf("pending", times, at(95))!)).toBe(
      "계산 반영 중, 1분째",
    );
    expect(progressAnnounce(progressOf("pending", times, at(300))!)).toBe(
      "조금 늦어지고 있어요",
    );
  });
});
