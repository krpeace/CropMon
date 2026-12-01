"use client";

import type { MyMenuId } from "@/domain/my-menu";

import { MyMenuRows } from "./MyMenuRows";

/** 왼쪽 메뉴의 묶음 상자 — 쪽 바탕 위라 카드 바탕 (시안 v0.4.9 `FarmSeason` 왼쪽 메뉴). */
const GROUP = "rounded-card bg-card m-0 flex list-none flex-col px-4 py-0.5";

/**
 * PC 왼쪽 「내 설정」 메뉴 (이슈 #236 → #251 → #262, 시안 v0.4.9): **내 계정과 같은 줄 · 같은 순서**(`domain/my-menu.ts`).
 * 지금 화면은 연두 테두리. 안쪽 쪽(알림 설정 · 탈퇴)이면 그 묶음 줄을 링크로 남겨 첫 쪽으로 돌아갈 수 있다(`inner`).
 * 다크 모드는 기기에 바로 적용(저장 바 없음). 농장/작기 설정은 자기 격자 안에, 나머지 화면은 `SettingsFrame` 이 둔다.
 */
export function SettingsRail({
  current,
  inner = false,
}: {
  current: MyMenuId;
  inner?: boolean;
}) {
  return (
    <nav aria-label="내 설정" className="flex flex-col gap-3">
      <span className="text-13 text-ink-2/70 px-3 font-bold tracking-wide">
        내 설정
      </span>
      <MyMenuRows
        groupClass={GROUP}
        current={current}
        inner={inner}
        onClose={() => {}}
      />
    </nav>
  );
}
