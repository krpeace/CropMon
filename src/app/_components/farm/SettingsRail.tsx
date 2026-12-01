"use client";

import { MyMenuRows } from "../shell/MyMenuRows";

/** 왼쪽 메뉴의 묶음 상자 — 쪽 바탕 위라 카드 바탕 (시안 v0.4.9 `FarmSeason` 왼쪽 메뉴). */
const GROUP = "rounded-card bg-card m-0 flex list-none flex-col px-4 py-0.5";

/**
 * 「농장/작기 설정」 PC 왼쪽 메뉴 (이슈 #236 → #251, 시안 v0.4.9): 「내 설정」 — **내 계정과 같은 줄 · 같은 순서**
 * (`domain/my-menu.ts`). 지금 화면인 「농장/작기 설정」은 연두 테두리. 다크 모드는 기기에 바로 적용(저장 바 없음).
 * 예전의 아래 줄(밭과 흙 · 올해 작기)과 「바뀜」은 없다 — 바뀐 것은 저장 바가 알린다.
 */
export function SettingsRail() {
  return (
    <nav aria-label="내 설정" className="flex flex-col gap-3">
      <span className="text-13 text-ink-2/70 px-3 font-bold tracking-wide">
        내 설정
      </span>
      <MyMenuRows groupClass={GROUP} current="farm" onClose={() => {}} />
    </nav>
  );
}
