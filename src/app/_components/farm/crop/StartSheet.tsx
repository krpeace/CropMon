"use client";

import { type ReactNode, useState } from "react";

import {
  daysInMonth,
  startInYearOf,
  type StartChoice,
} from "@/domain/crop-settings";
import { monthDay } from "@/domain/datetime";
import { topicParticle } from "@/domain/selection";

import { PickerSheet } from "../settings/PickerSheet";

const pad = (n: number) => String(n).padStart(2, "0");
const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"] as const;
const NAV =
  "bg-tile text-brand-ink text-20 flex size-11 flex-none cursor-pointer items-center justify-center rounded-full font-bold disabled:cursor-default disabled:opacity-35";

type PickerProps = {
  yearlyMmdd: string | null;
  /** 처음 보여 줄 달 · (있으면) 골라 둘 날과 [올해만 | 매년]. */
  initial: { month: number; day?: number; scope: StartChoice["scope"] };
  /** 물 화면: `date`(오늘)까지만 고른다. `base` 는 지금 작기 시작일(고른 달 · 날의 연도를 정한다). */
  latest?: { date: string; base: string };
  /** 요일 자리를 맞출 날짜(그 해). 없으면 `latest.base`, 그것도 없으면 요일 줄 없이. */
  yearOf?: string;
};

/**
 * 시작일 달력 본문 (이슈 #235 · #236): 한 달 날짜(앞 달 / 다음 달, 요일 자리) · 올해만/매년.
 * - `confirm`(시트): 날을 눌러도 닫히지 않고 [○월 ○일로 고르기] 로 정한다.
 * - `live`(PC 카드 안, #236): 날을 누르거나 올해만/매년을 바꾸면 바로 `onPick` — 저장 전 값이 된다.
 * 2월은 28일까지다(연도를 받지 않는 "MM-DD"). 범위(기본 ±60일)는 저장할 때 DB 가 검사한다.
 */
export function StartPicker({
  yearlyMmdd,
  initial,
  latest,
  yearOf,
  mode,
  onPick,
}: PickerProps & {
  mode: "confirm" | "live";
  onPick: (choice: StartChoice) => void;
}) {
  const [month, setMonth] = useState(initial.month);
  const [picked, setPicked] = useState<{ m: number; d: number } | null>(
    initial.day ? { m: initial.month, d: initial.day } : null,
  );
  const [scope, setScope] = useState<StartChoice["scope"]>(initial.scope);
  const yearly = yearlyMmdd ? monthDay(`2000-${yearlyMmdd}`) : null;
  const tooLate = (m: number, d: number) =>
    latest !== undefined &&
    startInYearOf(`${pad(m)}-${pad(d)}`, latest.base) > latest.date;
  const base = yearOf ?? latest?.base;
  // 요일 자리: 그 해 그 달 1일의 요일만큼 비운다 (날짜 더하기 없음)
  const lead = base
    ? new Date(
        Date.UTC(
          Number(startInYearOf(`${pad(month)}-01`, base).slice(0, 4)),
          month - 1,
          1,
        ),
      ).getUTCDay()
    : 0;
  const mmddOf = (p: { m: number; d: number }) => `${pad(p.m)}-${pad(p.d)}`;
  const live = mode === "live";

  const pickDay = (d: number) => {
    const p = { m: month, d };
    setPicked(p);
    if (live) onPick({ scope, mmdd: mmddOf(p) });
  };
  const pickScope = (s: StartChoice["scope"]) => {
    setScope(s);
    if (live && picked) onPick({ scope: s, mmdd: mmddOf(picked) });
  };

  return (
    <div className="flex flex-col">
      <div className="mb-1 flex items-center gap-2">
        <button
          type="button"
          aria-label="앞 달"
          disabled={month <= 1}
          onClick={() => setMonth((m) => m - 1)}
          className={NAV}
        >
          ‹
        </button>
        <b className="text-19 flex-1 text-center">{month}월</b>
        <button
          type="button"
          aria-label="다음 달"
          disabled={month >= 12 || tooLate(month + 1, 1)}
          onClick={() => setMonth((m) => m + 1)}
          className={NAV}
        >
          ›
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1">
        {base &&
          WEEKDAYS.map((w) => (
            <span
              key={w}
              aria-hidden="true"
              className="text-12 text-ink-2/70 text-center"
            >
              {w}
            </span>
          ))}
        {Array.from({ length: lead }, (_, i) => (
          <span key={`lead-${i}`} aria-hidden="true" />
        ))}
        {Array.from({ length: daysInMonth(month) }, (_, i) => i + 1).map(
          (d) => {
            const on = picked?.m === month && picked.d === d;
            return (
              <button
                key={d}
                type="button"
                aria-label={`${month}월 ${d}일`}
                aria-pressed={on}
                disabled={tooLate(month, d)}
                onClick={() => pickDay(d)}
                className={`rounded-row text-17 flex h-10 cursor-pointer items-center justify-center font-bold tabular-nums disabled:cursor-default disabled:opacity-35 ${
                  on ? "bg-brand-ink text-card" : "text-ink"
                }`}
              >
                {d}
              </button>
            );
          },
        )}
      </div>
      <div
        role="group"
        aria-label="언제부터"
        className="bg-fill/14 mt-2 flex gap-0.5 rounded-[14px] p-0.75"
      >
        {(["this", "yearly"] as const).map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={scope === s}
            onClick={() => pickScope(s)}
            className={`text-15 min-h-11 flex-1 cursor-pointer rounded-[11px] font-bold ${
              scope === s ? "bg-seg text-ink shadow-segment" : "text-ink-2/80"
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
      <p className="text-13 text-ink-2/80 m-0 mt-1 min-h-5 leading-snug">
        {scope === "this"
          ? yearly && `내년에는 다시 ${yearly}로 시작해요`
          : "내년부터도 이 날로 시작해요"}
      </p>
      {!live && (
        <button
          type="button"
          disabled={picked === null}
          onClick={() => picked && onPick({ scope, mmdd: mmddOf(picked) })}
          className="bg-brand-ink text-card text-18 fh-52 mt-1 w-full cursor-pointer rounded-full font-bold disabled:cursor-default disabled:opacity-45"
        >
          {picked ? `${picked.m}월 ${picked.d}일로 고르기` : "날을 골라 주세요"}
        </button>
      )}
    </div>
  );
}

/**
 * 올해 작기 시작일 시트 — **한 시트** (이슈 #235, 시안 v0.4.8 13절. 예전 #219 의 ① 달 → ② 날 두 단계를 합침):
 * 제목 · (있으면) 작은 그래프 · 시작일 달력(`StartPicker` confirm). 물 화면 확인 줄도 이 시트를 쓴다(오늘까지만).
 */
export function StartSheet({
  cropName,
  startEvent,
  graph,
  onPick,
  onClose,
  ...picker
}: PickerProps & {
  cropName: string;
  startEvent: string;
  /** 시트 위의 작은 물 소비 달력. */
  graph?: ReactNode;
  onPick: (choice: StartChoice) => void;
  onClose: () => void;
}) {
  const yearly = picker.yearlyMmdd
    ? monthDay(`2000-${picker.yearlyMmdd}`)
    : null;
  return (
    <PickerSheet title="올해 작기 시작일" onClose={onClose}>
      <p className="text-14 text-ink-2/85 m-0 mb-1.5 leading-snug">
        {cropName}
        {topicParticle(cropName)} {startEvent}부터 작기를 세요
        {yearly && ` · 매년 기본 ${yearly}`}
      </p>
      {graph && <div className="rounded-box bg-tile mb-2 p-2">{graph}</div>}
      <StartPicker {...picker} mode="confirm" onPick={onPick} />
    </PickerSheet>
  );
}
