/**
 * 내 설정 메뉴 사전 (이슈 #251, 시안 v0.4.9, 결정 0083). 화면 · DB · 네트워크를 모른다.
 * **순서 · 이름 · 가는 곳은 여기 한 곳**이고, PC 내 계정 팝오버 · 휴대폰 내 계정 시트 · PC 설정 왼쪽 메뉴가 같이 읽는다.
 */
import { withSelection, type Selection } from "./selection";

export const FARM_SETTINGS_NAME = "농장/작기 설정";

export type MyMenuId =
  "notices" | "farm" | "layout" | "fontSize" | "theme" | "account";

/** 묶음 사이가 구분선이다. */
export const MY_MENU_GROUPS: readonly (readonly MyMenuId[])[] = [
  ["notices", "farm", "layout", "fontSize", "theme"],
  ["account"],
];

export const MY_MENU_LABEL: Record<MyMenuId, string> = {
  notices: "알림",
  farm: FARM_SETTINGS_NAME,
  layout: "화면 구성",
  fontSize: "글씨 크기",
  theme: "다크 모드",
  account: "회원 정보",
};

/** 줄이 가는 주소. 다크 모드는 스위치라 null. `from` 은 농장/작기 설정을 연 화면. */
export function myMenuHref(
  id: MyMenuId,
  selection: Selection | null,
  from?: string,
): string | null {
  switch (id) {
    case "notices":
      return "/notifications";
    case "farm":
      return from
        ? `/farm/settings?from=${encodeURIComponent(from)}`
        : "/farm/settings";
    case "layout":
      return withSelection("/layout", selection);
    case "fontSize":
      return withSelection("/font-size", selection);
    case "theme":
      return null;
    case "account":
      return "/account";
  }
}
