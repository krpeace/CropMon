import Link from "next/link";

import type { Selection } from "@/domain/selection";
import { splitDayLabel, withWaterQuery } from "@/domain/water-outlook";
import type { DayNav as Day } from "@/services/water";

import { Icon } from "../ui/Icon";
import { DayPicker } from "./DayPicker";

const ROUND_BTN =
  "bg-fill/12 flex size-12 flex-none items-center justify-center rounded-full";

/** 기준 날짜 줄. 지역 보기와 내 농장 보기가 같이 쓴다. */
export function DayNav({
  day,
  base,
  selection,
}: {
  day: Day;
  /** 날짜를 뺀 물 화면 주소. */
  base: string;
  selection: Selection;
}) {
  const { date: dayDate, tag: dayTag } = splitDayLabel(day.label, day.isToday);
  const href = (d: string) =>
    withWaterQuery(selection, { date: d >= day.today ? null : d });
  return (
    <nav
      aria-label="기준 날짜"
      className="rounded-card bg-card big:flex-wrap flex items-center gap-2 p-1.5"
    >
      {day.prev ? (
        <Link
          href={href(day.prev)}
          scroll={false}
          aria-label="전날"
          className={ROUND_BTN}
        >
          <Icon
            name="chevron"
            size={20}
            strokeWidth={2.4}
            className="rotate-180"
          />
        </Link>
      ) : (
        <span aria-hidden="true" className={`${ROUND_BTN} opacity-35`}>
          <Icon
            name="chevron"
            size={20}
            strokeWidth={2.4}
            className="rotate-180"
          />
        </span>
      )}
      <div className="relative flex min-w-0 flex-1 flex-col items-center py-0.5">
        <span className="text-13 text-ink-2/80">기준 날짜 · 눌러서 고르기</span>
        {/* 날짜는 한 줄(줄바꿈 금지), 자리가 모자라면 "오늘" 꼬리표만 아래로 (이슈 #172) */}
        <span className="flex flex-wrap justify-center gap-x-1.5">
          <span
            data-testid="day-date"
            className="text-19 font-bold whitespace-nowrap"
          >
            {dayDate}
          </span>
          {dayTag && <span className="text-19 font-bold">{dayTag}</span>}
        </span>
        <DayPicker
          base={base}
          value={day.date}
          min={day.min}
          today={day.today}
        />
      </div>
      {!day.isToday && (
        <Link
          href={base}
          scroll={false}
          className="bg-brand text-16 big:order-last big:basis-full big:justify-center flex h-12 flex-none items-center rounded-full px-4 font-bold text-white"
        >
          오늘로
        </Link>
      )}
      {day.next ? (
        <Link
          href={href(day.next)}
          scroll={false}
          aria-label="다음날"
          className={ROUND_BTN}
        >
          <Icon name="chevron" size={20} strokeWidth={2.4} />
        </Link>
      ) : (
        <span aria-hidden="true" className={`${ROUND_BTN} opacity-35`}>
          <Icon name="chevron" size={20} strokeWidth={2.4} />
        </span>
      )}
    </nav>
  );
}
