"use client";

import { useState } from "react";

import {
  daysInMonth,
  startInYearOf,
  type StartChoice,
} from "@/domain/crop-settings";
import { monthDay } from "@/domain/datetime";
import { topicParticle } from "@/domain/selection";

import { PickerSheet } from "../settings/PickerSheet";

const pad = (n: number) => String(n).padStart(2, "0");
const TILE =
  "rounded-row flex cursor-pointer items-center justify-center font-bold tabular-nums";
const tile = (on: boolean) =>
  `${TILE} ${on ? "bg-brand-ink text-card" : "bg-tile text-ink"}`;

/**
 * 올해 작기 시작일 시트 (이슈 #219): ① 달 12칸 → ② 날 칸 → "올해만 이 날로 / 매년 이 날로" + [○월 ○일로 고르기].
 * 날을 눌러도 닫히지 않는다. 연도는 받지 않고 2월은 28일까지다. 범위(기본 ±60일)는 저장할 때 DB 가 검사한다.
 * 150% 에서도 한 화면에 들어가게 칸 높이는 글씨를 따라 크게 늘리지 않는다.
 */
export function StartSheet({
  cropName,
  startEvent,
  yearlyMmdd,
  initial,
  latest,
  onPick,
  onClose,
}: {
  cropName: string;
  startEvent: string;
  yearlyMmdd: string | null;
  /** 처음 골라 둘 달과 [올해만 | 매년]. */
  initial: { month: number; scope: StartChoice["scope"] };
  /** 물 화면: `date`(오늘)까지만 고른다. `base` 는 지금 작기 시작일(고른 달 · 날의 연도를 정한다). */
  latest?: { date: string; base: string };
  onPick: (choice: StartChoice) => void;
  onClose: () => void;
}) {
  const [month, setMonth] = useState(initial.month);
  const [step, setStep] = useState<"month" | "day">("month");
  const [day, setDay] = useState<number | null>(null);
  const [scope, setScope] = useState<StartChoice["scope"]>(initial.scope);
  const yearly = yearlyMmdd ? monthDay(`2000-${yearlyMmdd}`) : null;
  const mmdd = day === null ? null : `${pad(month)}-${pad(day)}`;
  const tooLate = (m: number, d: number) =>
    latest !== undefined &&
    startInYearOf(`${pad(m)}-${pad(d)}`, latest.base) > latest.date;

  return (
    <PickerSheet title="올해 작기 시작일" onClose={onClose}>
      <p className="text-14 text-ink-2/85 m-0 mb-2 leading-snug">
        {cropName}
        {topicParticle(cropName)} {startEvent}부터 작기를 세요
        {yearly && ` · 매년 기본 ${yearly}`}
      </p>
      {step === "month" ? (
        <>
          <p className="text-15 text-ink-2/85 m-0 mb-1.5 font-bold">
            ① 달을 골라요
          </p>
          <div className="grid grid-cols-3 gap-2">
            {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={m === month}
                disabled={tooLate(m, 1)}
                onClick={() => {
                  setMonth(m);
                  setDay(null);
                  setStep("day");
                }}
                className={`${tile(m === month)} text-20 h-15 disabled:cursor-default disabled:opacity-35`}
              >
                {m}월
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <p className="text-15 text-ink-2/85 m-0 mb-1.5 flex items-center gap-2 font-bold">
            <button
              type="button"
              onClick={() => setStep("month")}
              className="text-brand-ink hit-44 cursor-pointer font-bold"
            >
              ‹ {month}월
            </button>
            ② 날을 골라요
          </p>
          <div className="grid grid-cols-6 gap-1.5">
            {Array.from({ length: daysInMonth(month) }, (_, i) => i + 1).map(
              (d) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={d === day}
                  disabled={tooLate(month, d)}
                  onClick={() => setDay(d)}
                  className={`${tile(d === day)} text-18 h-11 disabled:cursor-default disabled:opacity-35`}
                >
                  {d}
                </button>
              ),
            )}
          </div>
          <div
            role="group"
            aria-label="언제부터"
            className="bg-fill/14 mt-2.5 flex gap-0.5 rounded-[14px] p-0.75"
          >
            {(["this", "yearly"] as const).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={scope === s}
                onClick={() => setScope(s)}
                className={`text-15 min-h-11 flex-1 cursor-pointer rounded-[11px] font-bold ${
                  scope === s
                    ? "bg-seg text-ink shadow-segment"
                    : "text-ink-2/80"
                }`}
              >
                {s === "this" ? "올해만 이 날로" : "매년 이 날로"}
              </button>
            ))}
          </div>
          {latest && (
            <p className="text-13 text-ink-2/80 m-0 mt-1.5 leading-snug">
              오늘까지만 고를 수 있어요
            </p>
          )}
          <p className="text-13 text-ink-2/80 m-0 mt-1.5 min-h-5 leading-snug">
            {scope === "this"
              ? yearly && `내년에는 다시 ${yearly}로 시작해요`
              : "내년부터도 이 날로 시작해요"}
          </p>
          <button
            type="button"
            disabled={mmdd === null}
            onClick={() => mmdd && onPick({ scope, mmdd })}
            className="bg-brand-ink text-card text-18 fh-52 mt-1.5 w-full cursor-pointer rounded-full font-bold disabled:cursor-default disabled:opacity-45"
          >
            {day === null ? "날을 골라 주세요" : `${month}월 ${day}일로 고르기`}
          </button>
        </>
      )}
    </PickerSheet>
  );
}
