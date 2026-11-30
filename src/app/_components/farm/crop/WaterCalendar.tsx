"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { CALC_DURATION } from "@/domain/calc-progress";
import { peakBubble, STAGE_FAO } from "@/domain/crop-settings";
import { koreanClock } from "@/domain/datetime";
import {
  curvePoints,
  curveSegments,
  KC_TICKS,
  type KcCurve,
  kcGeometry,
  kcText,
  type KcPoint,
} from "@/domain/kc-curve";
import { axisWindow, easeOutCubic, tweenCurve } from "@/domain/kc-preview";
import type { CropFarmView, KcSet } from "@/services/crop-view";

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
 */
export function WaterCalendar({
  view,
  shown: target,
  savedSet,
  ghost = null,
  preview = false,
  flashStage = null,
  compact = false,
  chip = preview,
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
  /** 「저장 전 미리보기」 칩을 보일지 (시작일 시트의 작은 그래프는 자리를 아끼려고 뺀다). */
  chip?: boolean;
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
  const edges = [shown.dates.start, ...marks, shown.dates.end].map(g.x);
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
        className={`flex flex-col ${compact ? "gap-1" : "gap-2.5"}`}
      >
        {chip && (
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
        )}
        <div className={`relative mt-6 ml-7 ${compact ? "h-19" : "h-37.5"}`}>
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
                d={path([s.from, s.to])}
                stroke="var(--color-brand-ink)"
                strokeWidth={3}
                strokeDasharray={s.dashed ? "5 4" : undefined}
                fill="none"
                className={flash ? "motion-safe:animate-kc-flash" : undefined}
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
            data-testid="kc-peak"
            className="bg-brand-ink text-card text-12 absolute -translate-y-[150%] rounded-full px-2 py-0.5 font-bold"
            style={{
              left: `${g.x(shown.dates.mid)}%`,
              top: `${g.y(shown.mid)}%`,
            }}
          >
            {/* 자리는 움직이는 선을 따라가고, 글자는 처음부터 도착할 선의 값(사이 값을 숫자로 보이지 않는다, #245 검토) */}
            {kcText(target.mid)}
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
        {!compact && (
          <>
            <div className="bg-fill/10 relative ml-7 h-7 overflow-hidden rounded-[9px]">
              {STAGE_FAO.map((name, i) => (
                <span
                  key={flash && flashStage === i ? `${name}-${flashKey}` : name}
                  className={`fz-cap text-12 border-card absolute inset-y-0 flex items-center justify-center overflow-hidden border-l font-bold whitespace-nowrap ${
                    i === 2 ? "bg-emerald/20" : ""
                  } ${flash && flashStage === i ? "motion-safe:animate-kc-band" : ""}`}
                  style={{
                    left: `${edges[i]}%`,
                    width: `${edges[i + 1] - edges[i]}%`,
                  }}
                >
                  {name}
                </span>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

const REDUCE = "(prefers-reduced-motion: reduce)";

/** 곡선을 글자 하나로 (같은 선인지 가르기 · 반짝 key). */
const curveKey = (c: KcCurve) =>
  `${c.ini}|${c.mid}|${c.end}|${c.dates.start}|${c.dates.dev}|${c.dates.mid}|${c.dates.late}|${c.dates.end}`;

/**
 * 도착할 선이 바뀌면 지금 그린 선에서 그 선까지 `ms` 동안 easeOutCubic 으로 옮겨 그린다 (이슈 #237).
 * 처음 그릴 때는 움직이지 않고, 움직임 줄이기 기기에서는 바로 바뀐다. 값은 두 선 사이로만 옮긴다(새 값 없음).
 */
function useTweenedCurve(target: KcCurve, ms: number): KcCurve {
  const key = curveKey(target);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- 같은 선이면 같은 것으로 본다
  const stable = useMemo(() => target, [key]);
  const [drawn, setDrawn] = useState(stable);
  const last = useRef(stable);
  useEffect(() => {
    const from = last.current;
    if (curveKey(from) === curveKey(stable)) return;
    const reduce = window.matchMedia(REDUCE).matches;
    const t0 = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const p = reduce ? 1 : Math.min(1, (now - t0) / ms);
      const next = tweenCurve(from, stable, easeOutCubic(p));
      last.current = next;
      setDrawn(next);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [stable, ms]);
  return drawn;
}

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
}: {
  view: CropFarmView;
  savedSet: KcSet;
  preview?: boolean;
  chips?: readonly string[];
  /** 저장하지 않은 재배 방식을 고르면 「미리보기는 표준값으로 먼저 그려요 …」. */
  kcNote?: string | null;
}) {
  const vertex = view.curve;
  const others = view.kcSets.filter((k) => k.kcSetId !== savedSet.kcSetId);
  const bubble = vertex
    ? peakBubble(
        savedSet.mid,
        vertex.mid,
        view.season.stageLabels[2] ?? STAGE_FAO[2],
      )
    : null;
  const provisional = vertex !== null && (!vertex.midFinal || !vertex.endFinal);
  return (
    <div data-testid="kc-notes" className="flex flex-col gap-2.5">
      <div className="text-13 text-ink-2/88 flex flex-col gap-1">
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
      <div className="rounded-box bg-tile flex flex-col gap-0.5 px-3.5 py-3">
        {bubble === null ? (
          <span className="text-14 text-ink-2/85">
            {view.calcPhase === "pending"
              ? `${NO_VERTEX_NOTE} · ${CALC_DURATION}`
              : NO_VERTEX_NOTE}
          </span>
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
      <p className="text-13 text-ink-2/75 m-0">
        {vertex
          ? `FAO-56 · ${view.stationLabel} 기상 보정 · ${updatedText(view.updated)}`
          : "FAO-56 표준값"}
      </p>
    </div>
  );
}
