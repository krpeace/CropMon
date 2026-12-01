import { describe, expect, it } from "vitest";

import { previewCurve } from "./kc-preview";
import {
  initialStage,
  STAGE_NOTES,
  stageKcText,
  stagePeriodText,
  stageShortText,
  stageSpan,
  stageTitle,
} from "./stage-guide";

// 사과 4/1 시작, 30 · 60 · 90 · 45일 (끝 날짜는 끝 포함)
const DATES = {
  start: "2026-04-01",
  dev: "2026-05-01",
  mid: "2026-06-30",
  late: "2026-09-28",
  end: "2026-11-11",
};
const CURVE = { ini: 0.4321, mid: 1.1717, end: 0.9393, dates: DATES };

describe("initialStage — 처음 고른 단계는 오늘이 속한 단계, 작기 밖이면 중기", () => {
  it.each([
    ["2026-04-01", 0], // 작기 첫날
    ["2026-04-30", 0],
    ["2026-05-01", 1], // 경계일은 새 단계
    ["2026-06-29", 1],
    ["2026-06-30", 2],
    ["2026-09-27", 2],
    ["2026-09-28", 3],
    ["2026-11-11", 3], // 작기 끝 날도 후기
    ["2026-03-31", 2], // 작기 앞
    ["2026-11-12", 2], // 작기 뒤
  ])("%s → %i", (today, stage) => {
    expect(initialStage(today, DATES)).toBe(stage);
  });
});

describe("stageSpan — 기간 · 일수는 곡선의 날짜 경계 그대로", () => {
  it("끝은 다음 경계 전날, 후기는 작기 끝(끝 포함). 일수는 단계 일수와 같다", () => {
    expect([0, 1, 2, 3].map((i) => stageSpan(DATES, i))).toEqual([
      { from: "2026-04-01", to: "2026-04-30", days: 30 },
      { from: "2026-05-01", to: "2026-06-29", days: 60 },
      { from: "2026-06-30", to: "2026-09-27", days: 90 },
      { from: "2026-09-28", to: "2026-11-11", days: 45 },
    ]);
  });

  it("저장 전 미리보기는 미리보기 경계 — 고친 단계 일수와 늘 같다", () => {
    const days = [31, 62, 88, 47] as [number, number, number, number];
    const shown = previewCurve({
      saved: CURVE,
      kc: null,
      start: "2026-04-10",
      days,
    });
    expect([0, 1, 2, 3].map((i) => stageSpan(shown.dates, i).days)).toEqual(
      days,
    );
    expect(stageSpan(shown.dates, 0).from).toBe("2026-04-10");
  });
});

describe("설명 글 — 물 계수는 꼭짓점을 글자로만 (사이 값 없음)", () => {
  it("초기 = ini, 발육기 = ini → mid, 중기 = mid, 후기 = mid → end", () => {
    expect([0, 1, 2, 3].map((i) => stageKcText(CURVE, i))).toEqual([
      "0.43",
      "0.43 → 1.17",
      "1.17",
      "1.17 → 0.94",
    ]);
  });

  it("이름 · 기간 글: 작물 단계 이름이 있으면 함께", () => {
    expect(stageTitle(2, ["발아·개화기", "신초·유과기", "과실 비대기"])).toBe(
      "중기 · 과실 비대기",
    );
    expect(stageTitle(3, [])).toBe("후기");
    expect(stageTitle(0, ["초기"])).toBe("초기");
    // 중기 = 중기 시작 ~ 후기 시작 전날 (「물을 가장 많이 쓰는 때」였던 날짜)
    expect(stagePeriodText(stageSpan(DATES, 2))).toBe(
      "6월 30일 ~ 9월 27일 · 90일",
    );
    expect(stageShortText(stageSpan(DATES, 2))).toBe("6/30 ~ 9/27");
  });

  it("한 줄 풀이는 확정된 네 문구", () => {
    expect(STAGE_NOTES).toEqual([
      "싹이 트고 잎이 아직 적어서 물을 적게 써요",
      "잎과 가지가 자라면서 물 쓰는 양이 날마다 늘어요",
      "잎이 다 자라서 같은 날씨에도 물을 가장 많이 써요",
      "거둘 때가 가까워지면서 물 쓰는 양이 줄어요",
    ]);
  });
});
