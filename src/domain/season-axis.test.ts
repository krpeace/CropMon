import { describe, expect, it } from "vitest";

import {
  crossesYear,
  emptyDaysUntil,
  futureNote,
  seasonYearLabel,
  tenDaysName,
  yearMarks,
} from "./season-axis";

const plain = (text: string) => text.replace(/ /g, " ");

/** 해를 넘는 작기 시험의 기준일 (이슈 #221). */
const TODAY = "2027-02-10";
const SPAN = { start: "2026-12-01", end: "2027-06-08" };

describe("해를 넘는 작기", () => {
  it("시작 해와 끝 해가 다르면 해를 넘는 작기", () => {
    expect(crossesYear(SPAN)).toBe(true);
    expect(crossesYear({ start: "2026-04-01", end: "2026-11-11" })).toBe(false);
    expect(crossesYear(undefined)).toBe(false);
  });
  it("제목의 해: 2026–2027 / 한 해 작기는 자료 첫 줄의 해", () => {
    expect(seasonYearLabel(SPAN, "2026-12-01")).toBe("2026–2027");
    expect(
      seasonYearLabel({ start: "2026-04-01", end: "2026-11-11" }, "2026-04-01"),
    ).toBe("2026");
    expect(seasonYearLabel(undefined, "2026-01-01")).toBe("2026");
  });
  it("가로축 = 작기: 마지막 자료 다음 날부터 작기 끝까지 빈 날", () => {
    const days = emptyDaysUntil("2027-02-09", SPAN.end);
    expect(days[0]).toBe("2027-02-10");
    expect(days.at(-1)).toBe("2027-06-08");
    expect(days).toHaveLength(119);
    expect(emptyDaysUntil("2027-06-08", SPAN.end)).toEqual([]);
    expect(emptyDaysUntil("2027-06-09", SPAN.end)).toEqual([]);
  });
  it("오늘 뒤 안내: 끝나는 때는 순 단위로", () => {
    expect(plain(futureNote(TODAY, SPAN.end))).toBe(
      "오늘(2월 10일) 뒤는 아직 비어 있어요. 작기가 끝나는 2027년 6월 초순까지 채워져요.",
    );
    expect(tenDaysName(10)).toBe("초순");
    expect(tenDaysName(11)).toBe("중순");
    expect(tenDaysName(20)).toBe("중순");
    expect(tenDaysName(21)).toBe("하순");
  });
  it("연도 줄은 첫 달과 해가 바뀌는 자리에만", () => {
    expect(
      yearMarks(["2026-12-01", "2027-01-01", "2027-02-01", "2027-03-01"]),
    ).toEqual(["2026년", "2027년", null, null]);
    expect(yearMarks([])).toEqual([]);
  });
});
