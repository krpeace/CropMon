import { describe, expect, it } from "vitest";

import { curvePoints, curveSegments, kcGeometry, kcText } from "./kc-curve";

/** DB 가 준 값(일부러 드문 숫자 — 화면이 새 값을 만들면 드러난다). */
const CURVE = {
  ini: 0.4321,
  mid: 1.1717,
  end: 0.9393,
  dates: {
    start: "2026-04-01",
    dev: "2026-05-03",
    mid: "2026-07-07",
    late: "2026-10-02",
    end: "2026-11-11",
  },
};

describe("물 계수 곡선 — DB 의 다섯 점을 옮기기만 한다 (화면은 물 계수를 새로 만들지 않는다)", () => {
  it("시작 ini → 발육 시작 ini → 중기 시작 mid → 후기 시작 mid → 끝 end, 값 · 날짜 그대로", () => {
    expect(curvePoints(CURVE)).toEqual([
      { date: "2026-04-01", kc: 0.4321 },
      { date: "2026-05-03", kc: 0.4321 },
      { date: "2026-07-07", kc: 1.1717 },
      { date: "2026-10-02", kc: 1.1717 },
      { date: "2026-11-11", kc: 0.9393 },
    ]);
    // 곡선의 값은 받은 셋 밖의 수가 하나도 없다
    expect(new Set(curvePoints(CURVE).map((p) => p.kc))).toEqual(
      new Set([0.4321, 1.1717, 0.9393]),
    );
  });

  it("잠정 구간: 중기가 미확정이면 중기 평평한 구간, 후기가 미확정이면 후기 내려가는 구간을 점선", () => {
    const dashed = (midFinal: boolean, endFinal: boolean) =>
      curveSegments(curvePoints(CURVE), { midFinal, endFinal }).map(
        (s) => s.dashed,
      );
    expect(dashed(true, true)).toEqual([false, false, false, false]);
    expect(dashed(false, true)).toEqual([false, false, true, false]);
    expect(dashed(false, false)).toEqual([false, false, true, true]);
  });

  it("좌표: 가로는 날짜 순서(시작 0 → 끝 100), 세로는 값이 클수록 위. 점은 다섯 개 그대로", () => {
    const g = kcGeometry(CURVE.dates.start, CURVE.dates.end);
    const xy = curvePoints(CURVE).map((p) => [g.x(p.date), g.y(p.kc)]);
    expect(xy[0][0]).toBe(0);
    expect(xy[4][0]).toBe(100);
    expect(xy[1][0]).toBeGreaterThan(xy[0][0]);
    expect(xy[2][1]).toBeLessThan(xy[0][1]);
    expect(g.months.map((m) => m.label)).toEqual([
      "4월",
      "5월",
      "6월",
      "7월",
      "8월",
      "9월",
      "10월",
      "11월",
    ]);
  });
});

describe("월 눈금이 겹치거나 밖으로 나가지 않게", () => {
  const labels = (start: string, end: string) =>
    kcGeometry(start, end).months.map((m) => m.label);

  it("월말에 시작하면 시작 달 글자를 뺀다 (8/21 시작 — '8월'과 '9월'이 겹침)", () => {
    expect(labels("2026-08-21", "2027-04-02").slice(0, 2)).toEqual([
      "9월",
      "10월",
    ]);
  });

  it("오른쪽 끝에 붙는 달 글자는 뺀다", () => {
    expect(labels("2026-08-21", "2027-04-02").at(-1)).toBe("3월");
  });
});

describe("물 계수 글자: 소수 둘째 자리, 표시 함수 하나 (croplib-dp 는 반올림하지 않은 값을 준다, #141)", () => {
  it.each([
    [1.17345678, "1.17"],
    [1.005, "1.01"],
    [1.175, "1.18"],
    [1.2, "1.20"],
    [0.4321, "0.43"],
  ])("%s → %s", (value, text) => {
    expect(kcText(value)).toBe(text);
  });
});
