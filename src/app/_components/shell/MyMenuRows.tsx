"use client";

import {
  MY_MENU_GROUPS,
  MY_MENU_LABEL,
  myMenuHref,
  type MyMenuId,
} from "@/domain/my-menu";

import { NoticeRow } from "../notifications/NoticeRow";
import { Icon } from "../ui/Icon";
import { ROW, ThemeRow } from "./MoreList";
import { NavRow, useSheetSelection } from "./Sheets";

const ICON = {
  notices: "bell",
  farm: "farm",
  layout: "layout",
  fontSize: "text",
  theme: "moon",
  account: "user",
} as const;

/**
 * 내 설정 메뉴 줄 (이슈 #251) — 휴대폰 내 계정 시트 · PC 내 계정 팝오버 · PC 설정 왼쪽 메뉴가 **같은 부품**을 쓴다.
 * 순서 · 이름 · 주소는 `domain/my-menu.ts`. 묶음마다 상자 하나. `current` 는 지금 화면의 줄(연두 테두리, 링크 아님).
 */
export function MyMenuRows({
  groupClass,
  from,
  current,
  onClose,
}: {
  /** 묶음 상자의 모양 (놓이는 바탕에 따라 다름). */
  groupClass: string;
  /** 「농장/작기 설정」을 연 화면. */
  from?: string;
  current?: MyMenuId;
  onClose: () => void;
}) {
  const selection = useSheetSelection();
  const row = (id: MyMenuId) => {
    if (id === current) {
      return (
        <li key={id} className="contents">
          <span
            aria-current="page"
            className={`${ROW} bg-lime/12 ring-lime text-brand-ink! -mx-2 rounded-[14px] px-2 font-bold ring-[1.5px] ring-inset`}
          >
            <Icon name={ICON[id]} size={24} className="flex-none" />
            <span className="flex-1">{MY_MENU_LABEL[id]}</span>
          </span>
        </li>
      );
    }
    if (id === "theme") return <ThemeRow key={id} />;
    if (id === "notices") return <NoticeRow key={id} onClose={onClose} />;
    return (
      <NavRow
        key={id}
        href={myMenuHref(id, selection, from)!}
        icon={ICON[id] as "farm" | "layout" | "text" | "user"}
        label={MY_MENU_LABEL[id]}
        onClose={onClose}
      />
    );
  };
  return MY_MENU_GROUPS.map((ids) => (
    <ul key={ids[0]} className={groupClass}>
      {ids.map(row)}
    </ul>
  ));
}
