"use client";

import { useSyncExternalStore } from "react";

import {
  BOWL_BASIS_KEY,
  type BowlBasis,
  parseBowlBasis,
} from "@/domain/farm-settings";

/**
 * 「흙과 뿌리」 큰 숫자 기준(관수 면적 기준 / 1,000㎡ 기준)을 **이 기기에만** 기억한다 (이슈 #271, DB 없음).
 * 서버 그림 · 첫 그림은 기본(관수 면적 기준)이고, 기억한 값이 다르면 바로 바꾼다 — 그릇 움직임은 mm 값이 같아 돌지 않는다.
 */
const listeners = new Set<() => void>();

function read(): BowlBasis {
  try {
    return parseBowlBasis(localStorage.getItem(BOWL_BASIS_KEY));
  } catch {
    return "farm";
  }
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function setBowlBasis(basis: BowlBasis) {
  try {
    localStorage.setItem(BOWL_BASIS_KEY, basis);
  } catch {
    // 저장소가 막혀도 이번 화면은 바뀌게 한다
    memory = basis;
  }
  for (const listener of listeners) listener();
}

/** 저장소를 못 쓰는 기기에서 이 화면이 열려 있는 동안만 기억. */
let memory: BowlBasis | null = null;

const snapshot = (): BowlBasis => memory ?? read();

export function useBowlBasis(): BowlBasis {
  return useSyncExternalStore(subscribe, snapshot, () => "farm");
}
