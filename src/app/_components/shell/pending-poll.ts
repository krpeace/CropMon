"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { calcDoneNotice, type CalcPhase } from "@/domain/calc-progress";

import { refreshNotices } from "../notifications/notices-store";
import { showToast } from "../ui/Toast";

/**
 * 계산 반영 중일 때만: 30초마다 10번(5분) → 60초마다 10번(총 15분) → 멈춤 + 늦어짐 알림.
 * 탭으로 돌아오면 한 번 더 (이슈 #221 승인 8, #230, #239 — 4분부터 「늦어짐」이 뜨므로 5분 뒤에도 더 읽는다).
 */
const STEPS: readonly { ms: number; times: number }[] = [
  { ms: 30_000, times: 10 },
  { ms: 60_000, times: 10 },
];

/** 탭 보임만 쓴다(시험에서 흉내 낼 수 있게 좁게). */
type TabDocument = {
  readonly visibilityState: DocumentVisibilityState;
  addEventListener(type: "visibilitychange", listener: () => void): void;
  removeEventListener(type: "visibilitychange", listener: () => void): void;
};

/** 다시 읽기 규칙 한 곳. 돌려주는 함수를 부르면 그만둔다. 15분을 다 읽으면 `onStall` 을 한 번 부른다. */
export function startPendingPoll(
  read: () => void,
  doc: TabDocument = document,
  onStall?: () => void,
): () => void {
  let step = 0;
  let count = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const next = () => {
    const s = STEPS[step];
    if (!s) {
      onStall?.();
      return;
    }
    timer = setTimeout(() => {
      count += 1;
      if (count >= s.times) {
        step += 1;
        count = 0;
      }
      read();
      next();
    }, s.ms);
  };
  next();
  const onVisible = () => {
    if (doc.visibilityState === "visible") read();
  };
  doc.addEventListener("visibilitychange", onVisible);
  return () => {
    clearTimeout(timer);
    doc.removeEventListener("visibilitychange", onVisible);
  };
}

/** 반영 중일 때만 다시 읽는다. 15분을 다 읽고도 반영 중이면 `true`(늦어짐 — 화면은 「잠시 뒤 다시 열어 보세요」). */
export function usePendingPoll(pending: boolean, read: () => void): boolean {
  const [stalled, setStalled] = useState(false);
  useEffect(() => {
    if (!pending) return;
    return startPendingPoll(
      () => void read(),
      document,
      () => setStalled(true),
    );
  }, [pending, read]);
  return pending && stalled;
}

/**
 * 반영 중 → 끝남이 되면 알림 한 번. `phase` 가 null 이면(아직 못 읽음) 아무것도 하지 않는다.
 * 화면을 떠나면 본 것을 잊는다 — 화면 상태가 남아 있어도(`cacheComponents`) 다시 온 때는 "처음 연 것"이다.
 */
export function useCalcDoneToast(phase: CalcPhase | null, hasValue: boolean) {
  const before = useRef<CalcPhase | null>(null);
  useEffect(
    () => () => {
      before.current = null;
    },
    [],
  );
  useEffect(() => {
    if (phase === null || phase === "unknown") return;
    const notice = calcDoneNotice(before.current, phase, hasValue);
    before.current = phase;
    if (!notice) return;
    showToast(notice);
    refreshNotices(); // 벨 · 알림 센터의 결과 한 줄 (#240)
  }, [phase, hasValue]);
}

/**
 * 설정 화면의 자동 갱신 (이슈 #230): 반영 중일 때만 가벼운 `GET /auth/farm/calc` 로 묻고,
 * 끝난 것을 확인하면 그때 화면을 다시 그린다(저장 전에 고르던 값은 남는다). 못 읽으면 그대로 둔다.
 */
export function useSettingsCalcRefresh(phase: CalcPhase, hasValue: boolean) {
  const router = useRouter();
  // 다시 그리다가 상태를 못 읽으면(모름) 마지막으로 안 상태를 둔다
  const [known, setKnown] = useState(phase);
  if (phase !== "unknown" && phase !== known) setKnown(phase);

  const read = useCallback(async () => {
    try {
      const res = await fetch("/auth/farm/calc", { cache: "no-store" });
      if (!res.ok) return;
      const body = (await res.json()) as { pending?: boolean };
      if (body.pending === false) router.refresh();
    } catch {
      // 다음 차례에 다시 묻는다
    }
  }, [router]);

  const stalled = usePendingPoll(known === "pending", read);
  useCalcDoneToast(known, hasValue);
  return { stalled };
}
