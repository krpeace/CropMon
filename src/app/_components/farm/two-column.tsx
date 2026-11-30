"use client";

import { type ReactNode, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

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
 * 「내 농장 설정」이 지금 PC 2단인지 (이슈 #236). CSS 변형 `two-col` 과 같은 기준이다.
 * 서버 그림과 첫 클라이언트 그림은 **1단**(false)으로 같게 그린다 — 결과 카드는 처음에 칸 안에 있되 2단 화면에서는 CSS 가 숨기고,
 * 그림이 붙은 뒤 결과 열로 옮겨 그린다. 그래서 넓은 화면에서도 칸이 1단 → 2단으로 튀지 않고 hydration 경고가 없다.
 */
export function useTwoColumn(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}

/**
 * 결과 카드(물 소비 달력 · 흙과 뿌리)를 둘 곳: 2단이면 결과 열(`target`)로 옮겨 그리고, 아니면 칸 안에 그린다.
 * 칸 안의 것은 2단 화면에서 CSS 로 숨긴다(첫 그림 → 옮겨 그리기 사이에도 입력 열이 튀지 않게). 어느 때든 한 번만 그린다.
 */
export function inResult(target: HTMLElement | null, node: ReactNode) {
  return target ? (
    createPortal(node, target)
  ) : (
    <div className="two-col:hidden">{node}</div>
  );
}
