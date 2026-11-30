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

describe("startPendingPoll — 30초마다 최대 10번, 탭 복귀 때 한 번 (이슈 #221 · #230)", () => {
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

  it("10번에서 멈추지만, 탭으로 돌아오면 한 번 더 읽는다", () => {
    const read = vi.fn();
    const tab = fakeDocument();
    startPendingPoll(read, tab.doc);
    vi.advanceTimersByTime(30_000 * 30);
    expect(read).toHaveBeenCalledTimes(10);
    tab.turn("hidden");
    expect(read).toHaveBeenCalledTimes(10);
    tab.turn("visible");
    expect(read).toHaveBeenCalledTimes(11);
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
