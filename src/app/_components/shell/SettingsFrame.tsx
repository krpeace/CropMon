"use client";

import { type CSSProperties, type ReactNode, Suspense } from "react";

import type { MyMenuId } from "@/domain/my-menu";

import { SettingsRail } from "./SettingsRail";
import { useSettingsTop } from "./use-settings-top";

/**
 * 내 설정 화면(알림 · 화면 구성 · 글씨 크기 · 회원 정보)의 PC 틀 (이슈 #262, 시안 v0.4.9 왼쪽 메뉴).
 * 폭 1280 이상(글씨 130% 미만)이고 **회원제가 켜져 있을 때만** 왼쪽에 「내 설정」 메뉴를 두고 화면은 그 오른쪽에 **왼쪽 맞춤**으로 놓는다
 * (농장/작기 설정과 같은 기준 — `two-col:wide`). 회원제 끔(지금 알파)에서는 알림 · 농장 · 회원 정보가 없는 곳이라 메뉴가 없다.
 * 그 밖의 폭 · 휴대폰에서는 화면 그대로. 메뉴는 머리말 바로 아래에 붙어 따라온다. 농장/작기 설정은 자기 격자 안에 같은 메뉴를 둔다.
 */
export function SettingsFrame({
  current,
  inner = false,
  children,
}: {
  current: MyMenuId;
  /** 그 묶음의 안쪽 쪽(알림 설정 · 탈퇴)이면 지금 줄을 링크로 남긴다. */
  inner?: boolean;
  children: ReactNode;
}) {
  const top = useSettingsTop();
  return (
    <div
      style={{ "--settings-top": `${top}px` } as CSSProperties}
      className="members:two-col:wide:grid members:two-col:wide:grid-cols-[224px_minmax(0,1fr)] members:two-col:wide:items-start members:two-col:wide:gap-7"
    >
      <div className="members:two-col:wide:block members:two-col:wide:sticky top-(--settings-top) hidden self-start pt-1">
        {/* 메뉴 줄이 주소창(`?st=` 선택)을 읽으므로 Suspense 안 — 자리(224)는 바깥 칸이 잡아 둔다 */}
        <Suspense fallback={null}>
          <SettingsRail current={current} inner={inner} />
        </Suspense>
      </div>
      {/* 화면 안쪽의 가운데 맞춤(mx-auto)은 메뉴 옆에서 왼쪽 맞춤으로 */}
      <div className="members:two-col:wide:[&>*]:mx-0! min-w-0">{children}</div>
    </div>
  );
}
