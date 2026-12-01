"use client";

import { useState } from "react";

import { CALC_DURATION } from "@/domain/calc-progress";
import { peakBubble, STAGE_FAO } from "@/domain/crop-settings";
import { koreanClock } from "@/domain/datetime";
import {
  curvePoints,
  curveSegments,
  KC_TICKS,
  type KcCurve,
  kcGeometry,
  type KcPoint,
} from "@/domain/kc-curve";
import { axisWindow, tweenCurve } from "@/domain/kc-preview";
import { stageKcText } from "@/domain/stage-guide";
import type { CropFarmView, KcSet } from "@/services/crop-view";

import { useTween } from "../../ui/use-tween";
import { StageButtons } from "./StageGuide";

export const PROVISIONAL_NOTE =
  "점선: 아직 그 시기가 오지 않아 표준 날씨로 맞춘 값이에요";
export const NO_VERTEX_NOTE = "지역 보정값은 계산 뒤에 보여요";

const updatedText = (at: string | null) => {
  const c = koreanClock(at);
  return c
    ? `${c.month}/${c.day} ${c.hour}:${c.minute} 갱신`
    : "갱신 시각 자료 없음";
};

/**
 * 물 소비 달력의 그래프 · 말풍선 · 출처 (이슈 #219, 결정 0079). **물 계수를 만들지 않는다** —
 * `view.curve`(DB 꼭짓점)가 있으면 그 값, 없으면 저장된 재배 방식의 표값(`crop_kc_sets`)을 다섯 점에 놓고 잇는다.
 * `shown` 은 지금 그리는 선(저장 전이면 미리보기 — 같은 꼭짓점을 새 날짜 경계에, #237), `ghost` 는 바꾸기 전 모양(회색 점선)이다.
 * 저장 전에도 흐리게 하지 않는다. 선이 바뀌면 0.56초(저장 뒤 새 값은 0.7초) 옮겨 그리고, 움직임 줄이기 기기에서는 바로 바뀐다.
 * 「내 농장 설정」(이슈 #235)에서는 그래프만 탭 아래에 붙여 두고(`compact` 358×122 쯤), 범례 · 말풍선 · 출처는
 * `WaterCalendarNotes` 가 아래 칸에 그린다.
 * 단계 단추(#254)를 누르면 그 구간에 바탕색 + 굵은 선 + 선 위 물 계수 하나. 강조는 움직임 없이 바로 바뀐다.
 */
export function WaterCalendar({
  view,
  shown: target,
  savedSet,
  ghost = null,
  preview = false,
  flashStage = null,
  compact = false,
  fit = false,
  chip = preview,
  stage,
  onStage,
}: {
  view: CropFarmView;
  shown: KcCurve;
  savedSet: KcSet;
  /** 바꾸기 전(저장된) 모양 — 저장 전 미리보기일 때만. */
  ghost?: KcCurve | null;
  /** 저장 전 미리보기 중 (그래프 위 칩). */
  preview?: boolean;
  /** 방금 일수를 바꾼 단계 (띠가 연두로 한 번 반짝). */
  flashStage?: number | null;
  compact?: boolean;
  /** PC 2단 카드: 낮은 화면에서는 그래프 높이를 줄여 카드가 화면 안에 다 들어온다 (#252, 칸 안 스크롤 없음). */
  fit?: boolean;
  /** 「저장 전 미리보기」 칩을 그래프 위에 보일지 (PC 카드는 제목 줄에 둔다). */
  chip?: boolean;
  /** 고른 단계 (0 초기 ~ 3 후기). */
  stage: number;
  onStage: (stage: number) => void;
}) {
  const vertex = view.curve;
  // 가로축은 옮겨 그리는 동안 흔들리지 않게 도착할 선(과 이전 모양)으로 정한다
  const axis = axisWindow(ghost ? [target, ghost] : [target]);
  const shown = useTweenedCurve(target, preview ? 560 : 700);
  const points = curvePoints(shown);
  const segments = curveSegments(points, {
    midFinal: vertex?.midFinal ?? true,
    endFinal: vertex?.endFinal ?? true,
  });
  const g = kcGeometry(axis.start, axis.end);
  const path = (ps: readonly KcPoint[]) =>
    ps.map((p, i) => `${i ? "L" : "M"}${g.x(p.date)} ${g.y(p.kc)}`).join("");
  const others = view.kcSets.filter((k) => k.kcSetId !== savedSet.kcSetId);
  const today =
    view.today >= shown.dates.start && view.today <= shown.dates.end
      ? view.today
      : null;
  // 오늘 점은 이미 그은 선 위의 자리일 뿐이다(좌표만 — 숫자를 만들거나 보여 주지 않는다)
  const dotY = (() => {
    if (!today) return null;
    const s = segments.find((x) => today >= x.from.date && today <= x.to.date);
    if (!s) return null;
    const [x0, x1] = [g.x(s.from.date), g.x(s.to.date)];
    const t = x1 === x0 ? 0 : (g.x(today) - x0) / (x1 - x0);
    return g.y(s.from.kc) + t * (g.y(s.to.kc) - g.y(s.from.kc));
  })();
  const marks = [shown.dates.dev, shown.dates.mid, shown.dates.late];
  const bounds = [shown.dates.start, ...marks, shown.dates.end];
  const edges = bounds.map(g.x);
  // 강조 구간의 날짜(읽기용)는 도착할 선의 것, 좌표는 지금 그리는 선의 것
  const targetBounds = [
    target.dates.start,
    target.dates.dev,
    target.dates.mid,
    target.dates.late,
    target.dates.end,
  ];
  // 선 위 물 계수 하나: 고른 구간 가운데, 선 위. 오늘이 그 구간이고 선이 위쪽이면 「오늘」과 겹치지 않게 선 아래
  const selected = segments[stage];
  const capX = Math.min(
    87,
    Math.max(13, (edges[stage] + edges[stage + 1]) / 2),
  );
  const capY = Math.min(g.y(selected.from.kc), g.y(selected.to.kc));
  const capBelow =
    today !== null &&
    today >= selected.from.date &&
    today <= selected.to.date &&
    capY < 50;
  // 반짝(굵기 3 → 4.5 → 3, 띠 연두)은 도착할 선이 바뀔 때마다 한 번 — key 가 바뀌면 CSS 움직임이 다시 돈다
  const flashKey = curveKey(target);
  const [firstKey] = useState(flashKey);
  const flash = flashKey !== firstKey;

  return (
    <div className="relative flex flex-col gap-2.5">
      <div
        data-testid="kc-calendar"
        data-preview={preview ? "true" : "false"}
        data-axis={axis.fixed ? "fixed" : "season"}
        className={`flex flex-col ${compact || fit ? "gap-1" : "gap-2.5"}`}
      >
        {chip && <PreviewChip />}
        <div
          data-testid="kc-plot"
          className={`relative mt-6 ml-7 ${
            compact
              ? "h-19"
              : fit
                ? "h-[clamp(88px,calc(100dvh-712px),150px)]"
                : "h-37.5"
          }`}
        >
          {KC_TICKS.map((v) => (
            <span
              key={v}
              className="text-12 text-ink-2/75 absolute -left-7 -translate-y-1/2"
              style={{ top: `${g.y(v)}%` }}
            >
              {v}
            </span>
          ))}
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            role="img"
            aria-label="물 계수 그래프"
            className="absolute inset-0 size-full overflow-visible [&_path]:[vector-effect:non-scaling-stroke]"
          >
            {KC_TICKS.map((v) => (
              <path
                key={v}
                d={`M0 ${g.y(v)}H100`}
                stroke="color-mix(in oklab, var(--color-ink-2) 14%, transparent)"
                fill="none"
              />
            ))}
            {marks.map((d) => (
              <path
                key={d}
                d={`M${g.x(d)} 0V100`}
                stroke="color-mix(in oklab, var(--color-ink-2) 35%, transparent)"
                strokeDasharray="3 3"
                fill="none"
              />
            ))}
            <path
              d={`${path(points)}L100 100L0 100Z`}
              fill="rgb(55 183 124 / 0.18)"
            />
            <rect
              data-testid="kc-zone"
              data-from={targetBounds[stage]}
              data-to={targetBounds[stage + 1]}
              x={edges[stage]}
              y={0}
              width={edges[stage + 1] - edges[stage]}
              height={100}
              fill="rgb(55 183 124 / 0.22)"
            />
            {others.map((k) => (
              <path
                key={k.kcSetId}
                data-testid="kc-other"
                d={path(
                  curvePoints({
                    ini: k.ini,
                    mid: k.mid,
                    end: k.end,
                    dates: shown.dates,
                  }),
                )}
                stroke="color-mix(in oklab, var(--color-ink-2) 45%, transparent)"
                strokeWidth={1.2}
                fill="none"
              />
            ))}
            {ghost && (
              // 바꾸기 전(저장된) 모양 — 회색 점선
              <path
                data-testid="kc-ghost"
                d={path(curvePoints(ghost))}
                stroke="color-mix(in oklab, var(--color-ink-2) 60%, transparent)"
                strokeWidth={1.6}
                strokeDasharray="4 3"
                fill="none"
              />
            )}
            {segments.map((s, i) => (
              <path
                key={`${i}-${flashKey}`}
                data-testid="kc-segment"
                data-points={`${s.from.date}:${s.from.kc} ${s.to.date}:${s.to.kc}`}
                data-dashed={s.dashed ? "true" : "false"}
                data-selected={i === stage ? "true" : "false"}
                d={path([s.from, s.to])}
                stroke="var(--color-brand-ink)"
                strokeWidth={i === stage ? 5 : 3}
                strokeOpacity={i === stage ? 1 : 0.5}
                strokeDasharray={s.dashed ? "5 4" : undefined}
                fill="none"
                // 고른 구간은 이미 굵다 — 반짝(3 → 4.5 → 3)은 나머지만
                className={
                  flash && i !== stage
                    ? "motion-safe:animate-kc-flash"
                    : undefined
                }
              />
            ))}
            {today && (
              <path
                d={`M${g.x(today)} 0V100`}
                stroke="var(--color-ink)"
                strokeWidth={1.4}
                fill="none"
              />
            )}
          </svg>
          <span
            data-testid="kc-cap"
            className={`bg-brand-ink text-card text-12 absolute -translate-x-1/2 rounded-full px-2 py-0.5 font-bold whitespace-nowrap ${
              capBelow ? "translate-y-1/2" : "-translate-y-[140%]"
            }`}
            style={{ left: `${capX}%`, top: `${capY}%` }}
          >
            {/* 자리는 움직이는 선을 따라가고, 글자는 처음부터 도착할 선의 값(사이 값을 숫자로 보이지 않는다, #245 검토) */}
            {stageKcText(target, stage)}
          </span>
          {today && (
            <>
              <span
                data-testid="kc-today"
                className="bg-ink text-card text-12 absolute -top-6 -translate-x-1/2 rounded-full px-2 py-0.5 font-bold whitespace-nowrap"
                style={{ left: `${g.x(today)}%` }}
              >
                오늘
              </span>
              {dotY !== null && (
                <span
                  aria-hidden="true"
                  className="bg-brand-ink ring-card absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2"
                  style={{ left: `${g.x(today)}%`, top: `${dotY}%` }}
                />
              )}
            </>
          )}
        </div>
        <div className="relative ml-7 h-4.5">
          {g.months.map((m) => (
            <span
              key={`${m.label}-${m.left}`}
              className="text-12 text-ink-2/80 absolute top-0 whitespace-nowrap"
              style={{ left: `${m.left}%` }}
            >
              {m.label}
            </span>
          ))}
        </div>
        <StageButtons
          labels={view.season.stageLabels}
          selected={stage}
          onSelect={onStage}
          edges={compact ? undefined : edges}
          flashStage={flashStage}
          flashKey={flash ? flashKey : null}
        />
      </div>
    </div>
  );
}

/** 「저장 전 미리보기」 — 그래프 위(휴대폰) 또는 PC 카드 제목 줄. */
export function PreviewChip() {
  return (
    <span
      data-testid="kc-preview-chip"
      className="bg-lime/30 text-brand-ink text-12 fz-cap flex items-center gap-1.5 self-end rounded-full px-2.5 py-0.5 font-bold"
    >
      <span
        aria-hidden="true"
        className="bg-brand-ink motion-safe:animate-kc-blink size-1.75 rounded-full"
      />
      저장 전 미리보기
    </span>
  );
}

/** 곡선을 글자 하나로 (같은 선인지 가르기 · 반짝 key). */
const curveKey = (c: KcCurve) =>
  `${c.ini}|${c.mid}|${c.end}|${c.dates.start}|${c.dates.dev}|${c.dates.mid}|${c.dates.late}|${c.dates.end}`;

/** 도착할 선이 바뀌면 옮겨 그린다 — 움직임 규칙은 물그릇과 같은 `useTween` 한 곳 (#238). */
const useTweenedCurve = (target: KcCurve, ms: number) =>
  useTween(target, curveKey, tweenCurve, ms);

/**
 * 중기의 지역 보정 한 줄 — 표준(저장된 재배 방식) · 보정(DB 꼭짓점) 두 값을 글자로. 꼭짓점이 없으면 그 말.
 * 저장 전에 다른 재배 방식을 골랐으면(`otherKc`) 선은 그 방식의 표값이라, 이 줄은 「저장된 값」의 것이라고 붙인다.
 */
export function peakCorrection(
  view: CropFarmView,
  savedSet: KcSet,
  otherKc: boolean,
): string {
  const bubble = peakBubbleOf(view, savedSet);
  if (bubble === null) return noVertexText(view);
  const text =
    bubble.kind === "same" ? bubble.text : `${bubble.line} · ${bubble.text}`;
  if (!otherKc) return text;
  // 미리보기에는 「표준값으로 먼저 그려요」 문장이 따로 있어, 두 값만 짧게 (1280×800 에서 카드가 다 보이게)
  return `저장된 값: ${bubble.kind === "same" ? bubble.text : bubble.line}`;
}

const peakBubbleOf = (view: CropFarmView, savedSet: KcSet) =>
  view.curve
    ? peakBubble(
        savedSet.mid,
        view.curve.mid,
        view.season.stageLabels[2] ?? STAGE_FAO[2],
      )
    : null;

const noVertexText = (view: CropFarmView) =>
  view.calcPhase === "pending"
    ? `${NO_VERTEX_NOTE} · ${CALC_DURATION}`
    : NO_VERTEX_NOTE;

/**
 * 물 소비 달력의 범례 · 바꿈 칩 · 잠정 안내 · 말풍선 · 출처 (프로젝트 규칙 6). 그래프와 떨어져 있어도 같은 값을 말한다.
 * 저장 전 미리보기면 범례가 「지금 고른 값 (미리보기)」 + 「저장된 값 (바꾸기 전)」 점선이 되고, 바꿈 칩 · 표준값 말이 붙는다 (#237).
 */
export function WaterCalendarNotes({
  view,
  savedSet,
  preview = false,
  chips = [],
  kcNote = null,
  dense = false,
}: {
  view: CropFarmView;
  savedSet: KcSet;
  preview?: boolean;
  chips?: readonly string[];
  /** 저장하지 않은 재배 방식을 고르면 「미리보기는 표준값으로 먼저 그려요 …」. */
  kcNote?: string | null;
  /** PC 2단 카드: 범례를 가로로 놓고 사이를 좁힌다 (#252). 말풍선은 중기 설명 칸에 있다 (#254). */
  dense?: boolean;
}) {
  const vertex = view.curve;
  const others = view.kcSets.filter((k) => k.kcSetId !== savedSet.kcSetId);
  const bubble = peakBubbleOf(view, savedSet);
  const provisional = vertex !== null && (!vertex.midFinal || !vertex.endFinal);
  return (
    <div
      data-testid="kc-notes"
      className={`flex flex-col ${dense ? "gap-2" : "gap-2.5"}`}
    >
      <div
        className={`text-13 text-ink-2/88 flex gap-1 ${dense ? "flex-row flex-wrap gap-x-4" : "flex-col"}`}
      >
        <span className="flex items-center gap-2">
          <span aria-hidden="true" className="bg-brand-ink h-0.75 w-4.5" />
          {preview ? "지금 고른 값 (미리보기)" : `${savedSet.name} (저장된 값)`}
        </span>
        {preview && (
          <span className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="border-ink-2/60 h-0 w-4.5 border-t-2 border-dashed"
            />
            저장된 값 (바꾸기 전)
          </span>
        )}
        {others.length > 0 && (
          <span className="flex items-center gap-2">
            <span aria-hidden="true" className="bg-ink-2/45 h-0.5 w-4.5" />
            다른 재배 방식 (비교)
          </span>
        )}
      </div>
      {chips.length > 0 && (
        <ul
          aria-label="바꾼 것"
          data-testid="kc-chips"
          className="m-0 flex list-none flex-wrap gap-1.5 p-0"
        >
          {chips.map((c) => (
            <li
              key={c}
              className="bg-lime/30 text-brand-ink text-13 rounded-full px-2.5 py-1 font-bold"
            >
              {c}
            </li>
          ))}
        </ul>
      )}
      {kcNote && (
        <p className="text-13 text-ink-2/85 m-0 leading-snug">{kcNote}</p>
      )}
      {provisional && (
        <p className="text-13 text-ink-2/80 m-0 leading-snug">
          {PROVISIONAL_NOTE}
        </p>
      )}
      {!dense && (
        <div className="rounded-box bg-tile flex flex-col gap-0.5 px-3.5 py-3">
          {bubble === null ? (
            <span className="text-14 text-ink-2/85">{noVertexText(view)}</span>
          ) : bubble.kind === "same" ? (
            <span className="text-14 text-ink-2/85">{bubble.text}</span>
          ) : (
            <>
              <span className="text-14 text-ink-2/85 font-bold">
                {bubble.title}
              </span>
              <b className="text-17 tabular-nums">{bubble.line}</b>
              <span className="text-14 text-ink-2/85">{bubble.text}</span>
            </>
          )}
        </div>
      )}
      <p className="text-13 text-ink-2/75 m-0">
        {vertex
          ? `FAO-56 · ${view.stationLabel} 기상 보정 · ${updatedText(view.updated)}`
          : "FAO-56 표준값"}
      </p>
    </div>
  );
}
