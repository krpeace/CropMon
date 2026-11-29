"use client";

import { useSyncExternalStore } from "react";

import type { WaterStatus } from "@/domain/water-status";
import type { AnyWaterStatus } from "@/services/station-status";

/**
 * 내 농장 물 화면이 위 칩의 점에 알려 주는 값 (이슈 #221). `pending` = 계산 반영 중(회색), null = 지역 점 그대로.
 * 내 농장 물 화면이 떠 있는 동안만 채워지고, 화면을 떠나면 비운다. 기기에 저장하지 않는다.
 */
export type FarmDot = WaterStatus | "pending" | null;

let dot: FarmDot = null;
const listeners = new Set<() => void>();

export function setFarmDot(next: FarmDot) {
  if (next === dot) return;
  dot = next;
  for (const listener of listeners) listener();
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

/** 칩이 보여 줄 판정. 내 농장을 보는 중(`mine`)일 때만 농장 값이 지역 값을 대신한다. */
export function useChipDot(mine: boolean, region: AnyWaterStatus | null) {
  const farm = useSyncExternalStore(
    subscribe,
    () => dot,
    () => null,
  );
  const own = mine ? farm : null;
  return {
    status: own === "pending" ? null : (own ?? region),
    pending: own === "pending",
  };
}
