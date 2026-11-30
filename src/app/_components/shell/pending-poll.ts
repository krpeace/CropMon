"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { calcDoneNotice, type CalcPhase } from "@/domain/calc-progress";

import { showToast } from "../ui/Toast";

/** 계산 반영 중일 때만: 30초마다, 최대 5분(10번). 탭으로 돌아오면 한 번 더 (이슈 #221 승인 8, #230). */
const POLL_MS = 30_000;
const POLL_MAX = 10;

/** 탭 보임만 쓴다(시험에서 흉내 낼 수 있게 좁게). */
type TabDocument = {
  readonly visibilityState: DocumentVisibilityState;
  addEventListener(type: "visibilitychange", listener: () => void): void;
  removeEventListener(type: "visibilitychange", listener: () => void): void;
};

/** 다시 읽기 규칙 한 곳. 돌려주는 함수를 부르면 그만둔다. */
export function startPendingPoll(
  read: () => void,
  doc: TabDocument = document,
): () => void {
  let count = 0;
  const timer = setInterval(() => {
    count += 1;
    if (count >= POLL_MAX) clearInterval(timer);
    read();
  }, POLL_MS);
  const onVisible = () => {
    if (doc.visibilityState === "visible") read();
  };
  doc.addEventListener("visibilitychange", onVisible);
  return () => {
    clearInterval(timer);
    doc.removeEventListener("visibilitychange", onVisible);
  };
}

export function usePendingPoll(pending: boolean, read: () => void) {
  useEffect(() => {
    if (!pending) return;
    return startPendingPoll(() => void read());
  }, [pending, read]);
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
    if (notice) showToast(notice);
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

  usePendingPoll(known === "pending", read);
  useCalcDoneToast(known, hasValue);
}
