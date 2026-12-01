import { describe, expect, it } from "vitest";

import {
  FARM_SETTINGS_NAME,
  MY_MENU_GROUPS,
  MY_MENU_LABEL,
  myMenuHref,
} from "./my-menu";
import { screenContext } from "./menus";

const SELECTION = { stationId: 101, crop: "apple" as const };

describe("내 설정 메뉴 사전 (이슈 #251) — 계정 팝오버 · 휴대폰 시트 · PC 왼쪽 메뉴가 같은 순서", () => {
  it("알림 · 농장/작기 설정 · 화면 구성 · 글씨 크기 · 다크 모드 ─ 회원 정보", () => {
    expect(MY_MENU_GROUPS.map((g) => g.map((id) => MY_MENU_LABEL[id]))).toEqual(
      [
        ["알림", "농장/작기 설정", "화면 구성", "글씨 크기", "다크 모드"],
        ["회원 정보"],
      ],
    );
  });

  it("이름은 「농장/작기 설정」 하나", () => {
    expect(FARM_SETTINGS_NAME).toBe("농장/작기 설정");
    expect(MY_MENU_LABEL.farm).toBe(FARM_SETTINGS_NAME);
  });

  it("가는 곳: 주소는 그대로, 화면 구성 · 글씨 크기는 고른 지역을 싣는다. 다크 모드는 스위치", () => {
    const at = (id: Parameters<typeof myMenuHref>[0], from?: string) =>
      myMenuHref(id, SELECTION, from);
    expect(at("notices")).toBe("/notifications");
    expect(at("farm", "/water?st=101")).toBe(
      "/farm/settings?from=%2Fwater%3Fst%3D101",
    );
    expect(at("farm")).toBe("/farm/settings");
    expect(at("layout")).toBe("/layout?st=101&crop=apple");
    expect(at("fontSize")).toBe("/font-size?st=101&crop=apple");
    expect(at("theme")).toBeNull();
    expect(at("account")).toBe("/account");
  });

  it("휴대폰 위 바: /farm/settings 는 뒤로 + 「농장/작기 설정」 (시안 PhoneFollow)", () => {
    for (const path of ["/farm/settings", "/farm/settings?tab=season"]) {
      expect(screenContext(path), path).toEqual({
        kind: "title",
        title: "농장/작기 설정",
        back: true,
      });
    }
  });
});
