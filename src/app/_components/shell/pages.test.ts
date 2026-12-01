import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { MENU_DEFS, MENU_IDS } from "@/domain/menus";

import { PAGE_INFO } from "./pages";

/** 「준비 중」 화면의 메뉴별 캐릭터 그림 (이슈 #250, 결정 0087). 짝은 이슈의 표 그대로. */
const PAIRS: Record<string, string> = {
  outlook: "observe",
  market: "price",
  farminfo: "info",
  pest: "pest",
  soil: "soil",
  diary: "log",
};
const DIR = join(process.cwd(), "public/brand/menu");

const pageKey = (href: string) => href.slice(1) as keyof typeof PAGE_INFO;
const menus = MENU_IDS.map((id) => MENU_DEFS[id]);

describe("준비 중 화면의 메뉴별 그림", () => {
  it("준비 중 메뉴마다 그림 짝이 있고 그 파일이 public/ 에 있다", () => {
    const soon = menus.filter((m) => !m.ready);
    expect(soon.map((m) => pageKey(m.href)).sort()).toEqual(
      Object.keys(PAIRS).sort(),
    );
    for (const menu of soon) {
      const key = pageKey(menu.href);
      const image = PAGE_INFO[key]?.soonImage;
      expect(image, key).toBe(PAIRS[key]);
      expect(existsSync(join(DIR, `${image}.webp`)), `${image}.webp`).toBe(
        true,
      );
    }
  });

  it("운영 중인 메뉴에는 짝이 없다", () => {
    for (const menu of menus.filter((m) => m.ready && m.href !== "/")) {
      expect(PAGE_INFO[pageKey(menu.href)]?.soonImage, menu.href).toBe(
        undefined,
      );
    }
  });

  it("저장소에는 쓰는 여섯 장만 둔다 (sun · temp · water 는 쓸 때 따로)", () => {
    expect(readdirSync(DIR).sort()).toEqual(
      Object.values(PAIRS)
        .map((n) => `${n}.webp`)
        .sort(),
    );
  });
});
