"use client";

import { useEffect, useState } from "react";

/** 보이는 머리말(높이가 0 인 가려진 것은 건너뜀)의 높이 + 16. 아직 없으면 null. */
function measure(): number | null {
  for (const header of document.querySelectorAll("header")) {
    const height = header.getBoundingClientRect().height;
    if (height > 0) return Math.round(height) + 16;
  }
  return null;
}

/**
 * PC 에서 왼쪽 「내 설정」 메뉴(와 농장/작기 설정의 물 소비 달력)가 붙는 높이 = 화면 위 머리말(높이가 지역 줄 따라 바뀜) 바로 아래 + 16.
 * `--settings-top` 으로 쓴다. 머리말이 늦게 그려지거나 다른 것으로 바뀌어도(스트리밍) 따라가도록 한 머리말이 아니라
 * 쪽 전체(`body`)의 크기 바뀜을 보고 그때마다 다시 잰다.
 */
export function useSettingsTop(): number {
  const [top, setTop] = useState(200);
  useEffect(() => {
    const update = () => {
      const next = measure();
      if (next !== null) setTop(next);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(document.body);
    window.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
    };
  }, []);
  return top;
}
