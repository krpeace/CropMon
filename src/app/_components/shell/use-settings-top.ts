"use client";

import { useEffect, useState } from "react";

/**
 * PC 에서 왼쪽 「내 설정」 메뉴(와 농장/작기 설정의 물 소비 달력)가 붙는 높이 = 화면 위 머리말(높이가 지역 줄 따라 바뀜) 바로 아래 + 16.
 * `--settings-top` 으로 쓴다.
 */
export function useSettingsTop(): number {
  const [top, setTop] = useState(200);
  useEffect(() => {
    const header = document.querySelector("header");
    if (!header) return;
    const measure = () =>
      setTop(Math.round(header.getBoundingClientRect().height) + 16);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    return () => observer.disconnect();
  }, []);
  return top;
}
