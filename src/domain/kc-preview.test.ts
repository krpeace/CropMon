import { describe, expect, it } from "vitest";

import type { KcCurve } from "./kc-curve";
import {
  axisWindow,
  changeChips,
  easeOutCubic,
  previewCurve,
  tweenCurve,
} from "./kc-preview";

/** DB 꼭짓점 (드문 숫자). 사과 2027 · 4/1 시작 30·60·90·45. */
const SAVED: KcCurve = {
  ini: 0.4321,
  mid: 1.1717,
  end: 0.9393,
  dates: {
    start: "2027-04-01",
    dev: "2027-05-01",
    mid: "2027-06-30",
    late: "2027-09-28",
    end: "2027-11-11",
  },
};
const K1 = { ini: 0.45, mid: 0.95, end: 0.7 };

describe("previewCurve — 같은 꼭짓점을 새 날짜 경계에 (값을 만들지 않는다)", () => {
  it("바꾼 것이 없으면 저장된 곡선 그대로 (DB 날짜)", () => {
    expect(
      previewCurve({
        saved: SAVED,
        kc: null,
        start: null,
        days: null,
      }),
    ).toBe(SAVED);
  });

  it("시작일만 바꾸면 값은 그대로, 날짜만 옮긴다", () => {
    const c = previewCurve({
      saved: SAVED,
      kc: null,
      start: "2027-04-10",
      days: [30, 60, 90, 45],
    });
    expect([c.ini, c.mid, c.end]).toEqual([0.4321, 1.1717, 0.9393]);
    expect(c.dates).toEqual({
      start: "2027-04-10",
      dev: "2027-05-10",
      mid: "2027-07-09",
      late: "2027-10-07",
      end: "2027-11-20",
    });
  });

  it("단계 일수를 바꾸면 경계가 옮겨 간다", () => {
    const c = previewCurve({
      saved: SAVED,
      kc: null,
      start: "2027-04-01",
      days: [30, 63, 90, 45],
    });
    expect(c.dates.mid).toBe("2027-07-03");
    expect(c.mid).toBe(1.1717);
  });

  it("재배 방식을 바꾸면 그 방식의 표값", () => {
    const c = previewCurve({
      saved: SAVED,
      kc: K1,
      start: "2027-04-01",
      days: [30, 60, 90, 45],
    });
    expect([c.ini, c.mid, c.end]).toEqual([0.45, 0.95, 0.7]);
  });
});

describe("axisWindow — 가로축", () => {
  it("둘 다 3/15 ~ 12/15 안이면 그 해의 고정 창", () => {
    expect(
      axisWindow([
        SAVED,
        { ...SAVED, dates: { ...SAVED.dates, end: "2027-12-01" } },
      ]),
    ).toEqual({ start: "2027-03-15", end: "2027-12-15", fixed: true });
  });

  it("하나라도 창 밖이면 지금 규칙(작기 길이 — 둘을 덮는 폭)", () => {
    const late = {
      ...SAVED,
      dates: { ...SAVED.dates, start: "2027-03-01" },
    };
    expect(axisWindow([SAVED, late])).toEqual({
      start: "2027-03-01",
      end: "2027-11-11",
      fixed: false,
    });
    const over = {
      ...SAVED,
      dates: { ...SAVED.dates, start: "2026-08-20", end: "2027-04-01" },
    };
    expect(axisWindow([over])).toEqual({
      start: "2026-08-20",
      end: "2027-04-01",
      fixed: false,
    });
  });
});

describe("changeChips — 바꿈 칩", () => {
  const names = ["발아·개화기", "신초·유과기", "과실 비대기", "성숙·수확기"];
  it("시작 늦춤/앞당김 · 단계 ± · 재배 방식", () => {
    expect(
      changeChips({
        savedStart: "2027-04-01",
        start: "2027-04-10",
        savedDays: [30, 60, 90, 45],
        days: [33, 60, 88, 45],
        stageNames: names,
        kcName: "청경 재배, 서리 지역",
      }),
    ).toEqual([
      "시작 9일 늦춤",
      "발아·개화기 +3일",
      "과실 비대기 −2일",
      "청경 재배, 서리 지역",
    ]);
    expect(
      changeChips({
        savedStart: "2027-04-10",
        start: "2027-04-01",
        savedDays: [30, 60, 90, 45],
        days: [30, 60, 90, 45],
        stageNames: names,
        kcName: null,
      }),
    ).toEqual(["시작 9일 앞당김"]);
  });
  it("바꾼 것이 없으면 빈 목록", () => {
    expect(
      changeChips({
        savedStart: "2027-04-01",
        start: "2027-04-01",
        savedDays: [30, 60, 90, 45],
        days: [30, 60, 90, 45],
        stageNames: names,
        kcName: null,
      }),
    ).toEqual([]);
  });
});

describe("tweenCurve · easeOutCubic — 움직임 한 칸", () => {
  const B = previewCurve({
    saved: SAVED,
    kc: K1,
    start: "2027-04-11",
    days: [30, 60, 90, 45],
  });
  it("0 이면 처음, 1 이면 끝 그대로", () => {
    expect(tweenCurve(SAVED, B, 0)).toEqual(SAVED);
    expect(tweenCurve(SAVED, B, 1)).toBe(B);
  });
  it("가운데는 값 · 날짜가 사이에", () => {
    const m = tweenCurve(SAVED, B, 0.5);
    expect(m.mid).toBeCloseTo((1.1717 + 0.95) / 2, 6);
    expect(Date.parse(m.dates.start)).toBe(Date.parse("2027-04-06"));
  });
  it("easeOutCubic", () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(0.5)).toBeCloseTo(0.875, 6);
  });
});
