"use client";

import { useSyncExternalStore } from "react";

import { isTwoColumn, TWO_COLUMN_MIN_WIDTH } from "@/domain/my-farm-settings";

const QUERY = `(min-width: ${TWO_COLUMN_MIN_WIDTH}px)`;

function subscribe(onChange: () => void) {
  const media = window.matchMedia(QUERY);
  media.addEventListener("change", onChange);
  // 글씨 크기를 바꾸면 <html data-fz-big> 이 붙었다 떨어진다
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-fz-big"],
  });
  return () => {
    media.removeEventListener("change", onChange);
    observer.disconnect();
  };
}

const getSnapshot = () =>
  isTwoColumn({
    width: window.matchMedia(QUERY).matches ? TWO_COLUMN_MIN_WIDTH : 0,
    big: document.documentElement.hasAttribute("data-fz-big"),
  });

/**
 * 「농장/작기 설정」이 지금 PC 2단인지 (이슈 #236). CSS 변형 `two-col` 과 같은 기준이다.
 * 격자 자리는 CSS 가 정하고, 이 값은 **그리는 것 자체가 다른 곳**(작은 / 전체 물 소비 달력, 카드 안 시작일 달력)에만 쓴다.
 * 서버 그림과 첫 클라이언트 그림은 **1단**(false)으로 같게 그린다 — 1단용은 2단 화면에서 CSS 가 숨기므로 hydration 경고가 없다.
 */
export function useTwoColumn(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}
