import { describe, expect, it } from "vitest";

import { moveIndex, revealDelta, toggleOpen } from "./inline-select";

describe("toggleOpen — 펼침은 한 번에 하나 (#253)", () => {
  it("닫혀 있으면 열고, 다른 칸을 누르면 앞의 것이 접힌다", () => {
    expect(toggleOpen(null, "흙의 종류")).toBe("흙의 종류");
    expect(toggleOpen("흙의 종류", "관수 방법")).toBe("관수 방법");
  });

  it("열린 칸을 다시 누르면 접힌다", () => {
    expect(toggleOpen("관수 방법", "관수 방법")).toBeNull();
  });
});

describe("moveIndex — ↑↓ · Home · End 로 줄 옮기기", () => {
  it("↑↓ 는 한 줄씩, 끝에서 멈춘다", () => {
    expect(moveIndex(1, "ArrowDown", 3)).toBe(2);
    expect(moveIndex(2, "ArrowDown", 3)).toBe(2);
    expect(moveIndex(1, "ArrowUp", 3)).toBe(0);
    expect(moveIndex(0, "ArrowUp", 3)).toBe(0);
  });

  it("Home · End 는 첫 줄 · 끝 줄, 다른 키는 옮기지 않는다(null)", () => {
    expect(moveIndex(2, "Home", 13)).toBe(0);
    expect(moveIndex(2, "End", 13)).toBe(12);
    expect(moveIndex(2, "a", 13)).toBeNull();
  });
});

describe("revealDelta — 펼친 칸이 위 머리말 · 아래 저장 바에 가리지 않게 내릴 거리", () => {
  const view = { top: 100, bottom: 700 };

  it("다 보이면 움직이지 않는다", () => {
    expect(revealDelta({ top: 200, bottom: 600 }, view)).toBe(0);
  });

  it("아래가 가리면 그만큼 내리되 칸 위가 가려질 만큼은 내리지 않는다", () => {
    expect(revealDelta({ top: 400, bottom: 760 }, view)).toBe(60);
    expect(revealDelta({ top: 130, bottom: 720 }, view)).toBe(20);
  });

  it("보이는 높이보다 크면 칸 위를 맞춘다", () => {
    expect(revealDelta({ top: 500, bottom: 1400 }, view)).toBe(400);
    expect(revealDelta({ top: 40, bottom: 940 }, view)).toBe(-60);
  });

  it("위가 가리면 올린다", () => {
    expect(revealDelta({ top: 20, bottom: 80 }, view)).toBe(-80);
  });
});
