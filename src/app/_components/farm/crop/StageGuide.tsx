"use client";

import { STAGE_FAO } from "@/domain/crop-settings";
import type { KcCurve } from "@/domain/kc-curve";
import {
  PEAK_BADGE,
  PEAK_STAGE,
  STAGE_NOTES,
  stageKcText,
  stagePeriodText,
  stageShortText,
  stageSpan,
  stageTitle,
} from "@/domain/stage-guide";

import { InfoTip } from "../../ui/InfoTip";

/**
 * 물 소비 달력의 단계 단추 · 설명 (이슈 #254, 결정 0084). 숫자는 **지금 그리는 선의 꼭짓점과 날짜 경계를 글자로** 적은 것뿐이다.
 */
export function StageButtons({
  labels,
  selected,
  onSelect,
  edges,
  flashStage,
  flashKey,
}: {
  labels: readonly string[];
  selected: number;
  onSelect: (stage: number) => void;
  /** PC: 그래프의 단계 경계 가로 자리(%) 다섯. 없으면 네 칸 같은 너비(휴대폰, 높이 44). */
  edges?: readonly number[];
  /** 방금 일수를 바꾼 단계 (연두로 한 번 반짝, #237). */
  flashStage: number | null;
  flashKey: string | null;
}) {
  return (
    <div
      role="group"
      aria-label="단계 고르기"
      className={edges ? "relative ml-7 h-10" : "grid grid-cols-4 gap-1"}
    >
      {STAGE_FAO.map((fao, i) => {
        const on = i === selected;
        const flash = flashKey !== null && flashStage === i;
        return (
          <button
            key={flash ? `${fao}-${flashKey}` : fao}
            type="button"
            aria-pressed={on}
            aria-label={`${fao} · ${labels[i] ?? fao}`}
            onClick={() => onSelect(i)}
            className={`fz-cap cursor-pointer overflow-hidden rounded-[10px] font-bold whitespace-nowrap ${
              edges ? "text-12 absolute inset-y-0" : "text-14 fh-44"
            } ${on ? "bg-brand-ink text-card" : "bg-fill/14 text-ink"} ${
              flash ? "motion-safe:animate-kc-band" : ""
            }`}
            style={
              edges
                ? {
                    left: `calc(${edges[i]}% + 1px)`,
                    width: `calc(${edges[i + 1] - edges[i]}% - 2px)`,
                  }
                : undefined
            }
          >
            {fao}
          </button>
        );
      })}
    </div>
  );
}

type Shown = {
  /** 지금 그리는 선 (저장 전이면 미리보기). */
  curve: KcCurve;
  labels: readonly string[];
  stage: number;
};

const Badge = () => (
  <span className="fz-cap bg-lime/30 text-brand-ink text-12 rounded-full px-2 py-0.5 font-bold whitespace-nowrap">
    {PEAK_BADGE}
  </span>
);

const ARROW =
  "text-brand-ink text-22 flex size-11 flex-none cursor-pointer items-center justify-center rounded-full font-bold disabled:cursor-default disabled:opacity-30";

/** PC 카드의 설명 칸: ‹ 이름 · 기간 · 일수 · 물 계수 · 한 줄 풀이 ›. */
export function StageCard({
  curve,
  labels,
  stage,
  onSelect,
  correction,
}: Shown & {
  onSelect: (stage: number) => void;
  /** 중기의 지역 보정 한 줄(DB 값 글자). 중기를 골랐을 때만 보인다. */
  correction: string;
}) {
  const span = stageSpan(curve.dates, stage);
  return (
    // 낮은 PC 화면(1280×800)에도 카드가 다 보이게: ‹ › 는 이름 줄에만 두고, 풀이는 칸 전체 폭을 쓴다
    <div
      data-testid="kc-stage"
      className="rounded-box bg-tile flex flex-col gap-0.5 px-1 py-1.5"
    >
      <div className="flex items-center">
        <button
          type="button"
          aria-label="앞 단계"
          disabled={stage === 0}
          onClick={() => onSelect(stage - 1)}
          className={ARROW}
        >
          ‹
        </button>
        <div className="flex min-w-0 flex-1 flex-col">
          {/* 바뀔 때 읽어 주는 것은 이름 · 기간만 */}
          <span
            aria-live="polite"
            aria-atomic="true"
            className="flex flex-wrap items-center gap-1.5"
          >
            <b className="text-16 leading-snug">{stageTitle(stage, labels)}</b>
            {stage === PEAK_STAGE && <Badge />}
          </span>
          <span className="text-14 flex flex-wrap items-baseline gap-x-1 leading-snug">
            <span
              aria-live="polite"
              aria-atomic="true"
              className="text-ink-2/85"
            >
              {stagePeriodText(span)}
            </span>
            <b className="tabular-nums">
              · 물 계수 {stageKcText(curve, stage)}
            </b>
            <InfoTip k="kc" />
          </span>
        </div>
        <button
          type="button"
          aria-label="다음 단계"
          disabled={stage === 3}
          onClick={() => onSelect(stage + 1)}
          className={ARROW}
        >
          ›
        </button>
      </div>
      <div className="flex flex-col px-2.5">
        <span className="text-14 leading-snug">{STAGE_NOTES[stage]}</span>
        {stage === PEAK_STAGE && (
          <span className="text-13 text-ink-2/85 leading-snug tabular-nums">
            {correction}
          </span>
        )}
      </div>
    </div>
  );
}

/** 휴대폰 작은 달력의 설명 한 줄: 「중기 · 과실 비대기」 + 「6/30 ~ 9/27 · 물 계수 1.20」. */
export function StageLine({ curve, labels, stage }: Shown) {
  return (
    <p
      data-testid="kc-stage-line"
      className="m-0 flex flex-wrap items-baseline gap-x-2 leading-snug"
    >
      <span
        aria-live="polite"
        aria-atomic="true"
        className="flex flex-wrap items-baseline gap-x-1.5"
      >
        <b className="text-15">{stageTitle(stage, labels)}</b>
        {stage === PEAK_STAGE && <Badge />}
      </span>
      <span className="text-14 text-ink-2/85 tabular-nums">
        <span aria-live="polite" aria-atomic="true">
          {stageShortText(stageSpan(curve.dates, stage))}
        </span>
        {` · 물 계수 ${stageKcText(curve, stage)}`}
        <InfoTip k="kc" className="ml-0.5" />
      </span>
    </p>
  );
}
