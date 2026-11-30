"use client";

import { useEffect, useId, useState } from "react";

import {
  type CalcPhase,
  type CalcTimes,
  PROGRESS_DONE,
  PROGRESS_FAILED,
  PROGRESS_FAILED_RETRY,
  PROGRESS_LATE,
  PROGRESS_LATE_SUB,
  PROGRESS_RUNNING,
  PROGRESS_STALLED,
  progressAnnounce,
  progressOf,
} from "@/domain/calc-progress";

const STRIPE =
  "repeating-linear-gradient(45deg, rgb(255 255 255 / 0.28) 0 7px, transparent 7px 14px)";

/**
 * 그 화면에서 진행 부품을 보일 단계. 반영 중이면 늘, 끝 · 실패는 **이 화면을 연 채로** 반영 중 → 끝남이 된 때 한 번만
 * (처음 열 때 이미 끝났으면 없음, #230 끝남 알림과 같은 때). 모르면 마지막으로 안 단계.
 */
export function useShownPhase(phase: CalcPhase | null): CalcPhase | null {
  const [state, setState] = useState<{
    last: CalcPhase | null;
    saw: boolean;
  }>({ last: phase, saw: phase === "pending" });
  if (phase !== null && phase !== "unknown" && phase !== state.last) {
    setState({ last: phase, saw: state.saw || phase === "pending" });
  }
  const last = state.last;
  if (last === "pending") return "pending";
  if ((last === "ok" || last === "failed") && state.saw) return last;
  return null;
}

/** 반영 중일 때만 1초마다 지금 시각. */
function useNow(running: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running]);
  return now;
}

/**
 * 진행 부품 (이슈 #239, 시안 v0.4.8 15절) — 한 부품 세 크기.
 * - `s` 작게: 칩 높이 40 · 바닥 3px 줄 (물 화면 · 저장 바 자리)
 * - `m` 가운데: 카드 · 8px 줄 (설정 화면 결과 열)
 * - `l` 크게: 12px 줄 + 눈금 「시작 · 2분 · 4분」 (알림 센터, #240)
 * 흐른 시간 = 지금 − `requested_at` 만 그린다(남은 시간은 약속하지 않음). 4분을 넘으면 늦어짐(주황 · 흐르는 줄무늬).
 * 화면 읽기 프로그램에는 분이 바뀔 때만 달라지는 짧은 글을 준다. 움직임 줄이기에서는 모래 흐름 · 줄무늬가 멈추고 막대만 늘어난다.
 */
export function ProgressChip({
  size,
  phase,
  times,
  stalled = false,
  runningSub = "새 설정으로 다시 계산하고 있어요",
  closeHint = false,
}: {
  size: "s" | "m" | "l";
  phase: CalcPhase;
  times: CalcTimes | null;
  /** 15분 다시 읽은 뒤에도 반영 중 (`startPendingPoll` 의 멈춤). */
  stalled?: boolean;
  runningSub?: string;
  /** 「끝나면 알림으로 알려 드려요」 — 알림 센터에 쌓이는 사람에게만 약속한다 (#240). 작게에는 자리가 없다. */
  closeHint?: boolean;
}) {
  const now = useNow(phase === "pending");
  const p = progressOf(phase, times, now);
  const id = useId().replace(/:/g, "");
  if (!p) return null;
  const late = p.kind === "late";
  const head =
    p.kind === "running"
      ? PROGRESS_RUNNING
      : late
        ? stalled
          ? PROGRESS_STALLED
          : PROGRESS_LATE
        : p.kind === "done"
          ? PROGRESS_DONE
          : PROGRESS_FAILED;
  const sub =
    p.kind === "running"
      ? runningSub
      : late
        ? stalled
          ? null
          : PROGRESS_LATE_SUB
        : p.kind === "failed" && size === "l"
          ? PROGRESS_FAILED_RETRY
          : null;
  const time = p.elapsedText ?? p.tookText;
  const barColor =
    p.kind === "done"
      ? "bg-ok-dot"
      : late || p.kind === "failed"
        ? "bg-need-dot"
        : "bg-brand-ink";
  const announce = stalled && late ? PROGRESS_STALLED : progressAnnounce(p);
  const kind = stalled && late ? "stalled" : p.kind;

  const bar = (h: string) => (
    <div className={`bg-fill/16 relative ${h} overflow-hidden rounded-full`}>
      {/* 2 ~ 4분 「보통」 구간 */}
      <div className="bg-lime/32 absolute inset-y-0 right-0 left-1/2" />
      <div
        data-testid="progress-bar"
        className={`absolute inset-y-0 left-0 rounded-full ${barColor} ${late ? "motion-safe:animate-pc-stripe" : ""}`}
        style={{
          width: `${p.ratio * 100}%`,
          backgroundImage: late ? STRIPE : undefined,
          backgroundSize: late ? "28px 28px" : undefined,
        }}
      />
    </div>
  );

  const iconSize = size === "s" ? 20 : size === "m" ? 30 : 42;
  const icon =
    p.kind === "running" || late ? (
      <Hourglass ratio={p.ratio} size={iconSize} id={id} />
    ) : p.kind === "done" ? (
      <svg
        width={size === "s" ? 20 : 34}
        height={size === "s" ? 20 : 34}
        viewBox="0 0 24 24"
        fill="none"
        stroke="var(--color-ok-dot)"
        strokeWidth={2.4}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className="flex-none"
      >
        {size !== "s" && <circle cx="12" cy="12" r="9.5" />}
        <path
          d={size === "s" ? "M5 12.5l4.5 4.5L19 7.5" : "M7.5 12.5l3 3 6-6.5"}
        />
      </svg>
    ) : (
      <svg
        width={size === "s" ? 20 : 34}
        height={size === "s" ? 20 : 34}
        viewBox="0 0 24 24"
        fill="none"
        stroke="var(--color-warn)"
        strokeWidth={2.3}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className="flex-none"
      >
        <path d="M12 8v5M12 16.5h.01M12 3l9.5 17h-19z" />
      </svg>
    );

  const status = (
    <span role="status" className="sr-only">
      {announce}
    </span>
  );

  if (size === "s") {
    return (
      <div
        data-testid="progress-chip"
        data-size="s"
        data-kind={kind}
        className="bg-fill/14 fh-40 relative inline-flex max-w-full items-center gap-2 overflow-hidden rounded-full pr-4 pl-2.5"
      >
        {status}
        {icon}
        <span
          aria-hidden="true"
          className="fz-cap text-14 leading-snug font-bold"
        >
          {head}
        </span>
        {time && (
          <span
            aria-hidden="true"
            data-testid="progress-time"
            className="fz-cap text-14 text-ink-2/85 whitespace-nowrap"
          >
            · {time}
          </span>
        )}
        <div
          aria-hidden="true"
          className={`absolute bottom-0 left-0 h-0.75 ${barColor}`}
          style={{ width: `${p.ratio * 100}%` }}
        />
      </div>
    );
  }

  return (
    <div
      data-testid="progress-chip"
      data-size={size}
      data-kind={kind}
      className={`flex flex-col ${size === "m" ? "rounded-box bg-tile gap-2.5 p-3.5" : "rounded-card bg-card gap-3.5 p-4.5"}`}
    >
      {status}
      <div aria-hidden="true" className="flex items-center gap-3">
        {icon}
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span
            className={`${size === "m" ? "text-17" : "text-19"} leading-snug font-bold`}
          >
            {head}
          </span>
          {sub && (
            <span className="text-14 text-ink-2/85 leading-snug">{sub}</span>
          )}
        </div>
        {time && (
          <span
            data-testid="progress-time"
            className="text-14 text-ink-2/85 self-start font-bold whitespace-nowrap"
          >
            {time}
          </span>
        )}
      </div>
      {p.kind !== "failed" && (
        <div aria-hidden="true" className="flex flex-col gap-1.5">
          {bar(size === "m" ? "h-2" : "h-3")}
          {size === "l" && (
            <div className="text-13 text-ink-2/70 relative h-4.5">
              <span className="absolute left-0">시작</span>
              <span className="absolute left-1/2 -translate-x-1/2">2분</span>
              <span className="absolute right-0">4분</span>
            </div>
          )}
        </div>
      )}
      {closeHint && p.kind !== "done" && p.kind !== "failed" && (
        <span className="text-14 text-ink-2/85">
          화면을 닫아도 돼요. 끝나면 알림으로 알려 드려요
        </span>
      )}
    </div>
  );
}

/** 모래시계: 위 모래 = 1 − 흐른/4분, 아래 = 흐른/4분, 가운데 줄이 흐른다(움직임 줄이기에서는 멈춤). 뒤집지 않는다. */
function Hourglass({
  ratio,
  size,
  id,
}: {
  ratio: number;
  size: number;
  id: string;
}) {
  const top = 14 * (1 - ratio);
  const bottom = 14 * ratio;
  return (
    <svg
      width={size}
      height={(size * 32) / 24}
      viewBox="0 0 24 32"
      aria-hidden="true"
      className="text-ink-2/85 flex-none"
    >
      <defs>
        <clipPath id={`${id}-t`}>
          <path d="M6.5 2 H17.5 C17.5 10 13 13 12 16 C11 13 6.5 10 6.5 2 Z" />
        </clipPath>
        <clipPath id={`${id}-b`}>
          <path d="M12 16 C13 19 17.5 22 17.5 30 H6.5 C6.5 22 11 19 12 16 Z" />
        </clipPath>
      </defs>
      <rect
        x="6"
        y={2 + 14 - top}
        width="12"
        height={top}
        fill="var(--color-sand)"
        clipPath={`url(#${id}-t)`}
      />
      <rect
        x="6"
        y={30 - bottom}
        width="12"
        height={bottom}
        fill="var(--color-sand)"
        clipPath={`url(#${id}-b)`}
      />
      {ratio < 1 && (
        <path
          d={`M12 16 V${30 - bottom}`}
          stroke="var(--color-sand)"
          strokeWidth={1.5}
          strokeDasharray="1.6 2.4"
          fill="none"
          className="motion-safe:animate-sand-flow"
        />
      )}
      <path
        d="M5 2 H19 M5 30 H19 M6.5 2 C6.5 10 11 13 12 16 C11 19 6.5 22 6.5 30 M17.5 2 C17.5 10 13 13 12 16 C13 19 17.5 22 17.5 30"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
      />
    </svg>
  );
}
