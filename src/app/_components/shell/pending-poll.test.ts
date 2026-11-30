import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { startPendingPoll } from "./pending-poll";

/** 탭 보임 상태만 흉내 내는 문서. */
function fakeDocument() {
  const listeners = new Set<() => void>();
  const doc = {
    visibilityState: "visible" as DocumentVisibilityState,
    addEventListener: (_: string, fn: () => void) => void listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) =>
      void listeners.delete(fn),
  };
  return {
    doc,
    turn(state: DocumentVisibilityState) {
      doc.visibilityState = state;
      listeners.forEach((fn) => fn());
    },
    listening: () => listeners.size,
  };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("startPendingPoll — 30초 × 10번 → 60초 × 10번(총 15분) → 멈춤, 탭 복귀 때 한 번 (이슈 #221 · #230 · #239)", () => {
  it("30초 전에는 읽지 않고, 30초마다 읽는다", () => {
    const read = vi.fn();
    startPendingPoll(read, fakeDocument().doc);
    vi.advanceTimersByTime(29_999);
    expect(read).toHaveBeenCalledTimes(0);
    vi.advanceTimersByTime(1);
    expect(read).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(30_000);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("5분 뒤에는 60초마다 10번 더, 15분에 멈추고 늦어짐을 한 번 알린다. 탭으로 돌아오면 한 번 더 읽는다", () => {
    const read = vi.fn();
    const stall = vi.fn();
    const tab = fakeDocument();
    startPendingPoll(read, tab.doc, stall);
    vi.advanceTimersByTime(300_000);
    expect(read).toHaveBeenCalledTimes(10);
    vi.advanceTimersByTime(59_999);
    expect(read).toHaveBeenCalledTimes(10);
    vi.advanceTimersByTime(1);
    expect(read).toHaveBeenCalledTimes(11);
    vi.advanceTimersByTime(540_000);
    expect(read).toHaveBeenCalledTimes(20);
    expect(stall).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(600_000);
    expect(read).toHaveBeenCalledTimes(20);
    expect(stall).toHaveBeenCalledTimes(1);
    tab.turn("hidden");
    tab.turn("visible");
    expect(read).toHaveBeenCalledTimes(21);
  });

  it("그만두면 더 읽지 않는다", () => {
    const read = vi.fn();
    const tab = fakeDocument();
    const stop = startPendingPoll(read, tab.doc);
    stop();
    vi.advanceTimersByTime(300_000);
    tab.turn("visible");
    expect(read).not.toHaveBeenCalled();
    expect(tab.listening()).toBe(0);
  });
});
