"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { easeOutCubic } from "@/domain/kc-preview";

const REDUCE = "(prefers-reduced-motion: reduce)";

/**
 * 저장 전 미리보기의 움직임 한 곳 (이슈 #237 · #238, 시안 16절): 도착할 값이 바뀌면 지금 그린 값에서 그 값까지 `ms` 동안
 * easeOutCubic 으로 옮겨 그린다(달력 0.56초 · 저장 뒤 0.7초). 처음 그릴 때는 움직이지 않고, 움직임 줄이기 기기에서는 바로 바뀐다.
 * `mix` 는 두 값 사이로만 옮긴다 — 새 값을 만들지 않는다. **글자는 이 값이 아니라 도착할 값으로 적는다**(#245 검토).
 */
export function useTween<T>(
  target: T,
  key: (value: T) => string,
  mix: (from: T, to: T, t: number) => T,
  ms: number,
): T {
  const k = key(target);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- 같은 열쇠면 같은 값으로 본다
  const stable = useMemo(() => target, [k]);
  const [drawn, setDrawn] = useState(stable);
  const last = useRef(stable);
  useEffect(() => {
    const from = last.current;
    if (key(from) === key(stable)) return;
    const reduce = window.matchMedia(REDUCE).matches;
    const t0 = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const p = reduce ? 1 : Math.min(1, (now - t0) / ms);
      const next = p >= 1 ? stable : mix(from, stable, easeOutCubic(p));
      last.current = next;
      setDrawn(next);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- key · mix 는 모양이 정해진 함수
  }, [stable, ms]);
  return drawn;
}
