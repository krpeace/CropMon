/**
 * 해를 넘는 작기의 돌아보기 축 규칙 (이슈 #221, 결정 0081). 날짜만 다룬다.
 * 가로축 = 작기(시작 ~ 끝). 오늘 뒤는 비워 두고, 연도는 첫 달과 해가 바뀌는 자리에만 적는다.
 * 한 해 안의 작기는 지금 화면(자료가 있는 날까지)을 그대로 둔다.
 */
import { monthDay } from "./datetime";
import { addDays } from "./water-outlook";

export type SeasonSpan = { start: string; end: string };

export const crossesYear = (span: SeasonSpan | undefined): boolean =>
  span !== undefined && span.start.slice(0, 4) !== span.end.slice(0, 4);

/** 돌아보기 제목의 해: "2026–2027" · "2026". */
export function seasonYearLabel(
  span: SeasonSpan | undefined,
  firstRow: string,
): string {
  return span && crossesYear(span)
    ? `${span.start.slice(0, 4)}–${span.end.slice(0, 4)}`
    : firstRow.slice(0, 4);
}

/** `lastRow` 다음 날부터 `end` 까지의 날짜들 (작기 전체 · 남은 날). */
export function emptyDaysUntil(lastRow: string, end: string): string[] {
  const days: string[] = [];
  for (let d = addDays(lastRow, 1); d <= end; d = addDays(d, 1)) days.push(d);
  return days;
}

export const tenDaysName = (day: number): "초순" | "중순" | "하순" =>
  day <= 10 ? "초순" : day <= 20 ? "중순" : "하순";

export function futureNote(today: string, end: string): string {
  const [year, month, day] = end.split("-").map(Number);
  return `오늘(${monthDay(today, { tied: true })}) 뒤는 아직 비어 있어요. 작기가 끝나는 ${year}년 ${month}월 ${tenDaysName(day)}까지 채워져요.`;
}

/** 달 눈금(그 달의 첫 칸 날짜)마다 적을 연도. 첫 칸과 해가 바뀌는 자리만. */
export function yearMarks(monthStarts: readonly string[]): (string | null)[] {
  return monthStarts.map((date, i) =>
    i === 0 || date.slice(0, 4) !== monthStarts[i - 1].slice(0, 4)
      ? `${date.slice(0, 4)}년`
      : null,
  );
}
