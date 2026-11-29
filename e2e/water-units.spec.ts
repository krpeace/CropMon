import { RAIN_BASIS, WATER_BASIS } from "../src/domain/display";
import { expect, test, type Page } from "./fixtures";

// 물 양 단위 mm → 톤(1,000㎡당) (이슈 #217, 결정 0077). 비(강수량)만 mm 로 남는다.
// 데스크톱 프로젝트에서 setViewportSize 로 휴대폰 폭도 함께 본다 (1024 미만이면 휴대폰 배치).

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };

async function open(page: Page, path: string, step?: "xxlarge") {
  if (step) {
    await page.addInitScript((s) => {
      localStorage.setItem(
        "cropmon-font-scale",
        JSON.stringify({ v: 1, step: s, follow: false }),
      );
    }, step);
  }
  await page.goto(path);
  await page.waitForLoadState("networkidle");
}

/** 보이는 본문 글자 (공백 · 줄바꿈 · 줄바꿈 금지 공백은 한 칸으로). */
const mainText = async (page: Page) =>
  (await page.locator("main").innerText()).replace(/\s+/g, " ");

/** mm 가 남아도 되는 곳은 비뿐이다. 그 글자를 지운 나머지에 mm 가 있으면 안 된다. */
const withoutRain = (text: string) =>
  text
    .replaceAll(RAIN_BASIS, "")
    .replace(/비(?:는)? mm/g, "")
    .replace(/(?:비|예상 비 \(확률\)|내린 비) (?:[\d.,]+|—) mm/g, "");

const SCREENS = [
  { name: "water-apple", path: "/water?st=101&crop=apple" },
  { name: "water-common", path: "/water?st=101&crop=common" },
  { name: "home-apple", path: "/?st=101&crop=apple" },
  { name: "home-common", path: "/?st=101&crop=common" },
  { name: "my-farm", path: "/my-farm" },
] as const;

async function showReport(page: Page, name: string) {
  if (name !== "my-farm") return;
  await page.getByRole("button", { name: "예시 파일로 보기" }).click();
  await expect(page.getByText("달마다 준 물 (톤/1,000㎡)")).toBeVisible();
}

for (const screen of SCREENS) {
  for (const [label, size] of [
    ["휴대폰", PHONE],
    ["데스크톱", DESKTOP],
  ] as const) {
    test(`${screen.name} (${label}): 비 말고는 mm 가 없고 옛 이름 '담을 수 있는 물'이 없다`, async ({
      page,
    }) => {
      await page.setViewportSize(size);
      await open(page, screen.path);
      await showReport(page, screen.name);
      const text = await mainText(page);
      expect(text).toContain("톤");
      expect(text).not.toContain("담을 수 있는 물");
      const left = withoutRain(text).match(/.{0,30}mm.{0,15}/g) ?? [];
      expect(left, left.join(" | ")).toEqual([]);
    });
  }

  test(`${screen.name}: 기준 한 줄이 화면에 한 번 보인다`, async ({ page }) => {
    await page.setViewportSize(PHONE);
    await open(page, screen.path);
    await showReport(page, screen.name);
    const text = await mainText(page);
    expect(text.split(WATER_BASIS)).toHaveLength(2);
    // 비가 나오는 물 화면에만 비 한 줄
    expect(text.includes(RAIN_BASIS)).toBe(screen.name.startsWith("water"));
  });

  for (const step of [undefined, "xxlarge"] as const) {
    const pct = step ? 150 : 100;
    test(`${screen.name} ${pct}%: 휴대폰에서 가로 넘침이 없고 숫자와 톤이 갈라지지 않는다 (캡처)`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize(PHONE);
      await open(page, screen.path, step);
      await showReport(page, screen.name);
      const result = await page.evaluate(() => {
        const split: string[] = [];
        const root = document.querySelector("main")!;
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          for (const m of (n.textContent ?? "").matchAll(/[\d.,]+톤/g)) {
            const range = document.createRange();
            range.setStart(n, m.index);
            range.setEnd(n, m.index + m[0].length);
            const tops = new Set(
              [...range.getClientRects()].map((r) => Math.round(r.top)),
            );
            if (tops.size > 1) split.push(m[0]);
          }
        }
        const doc = document.documentElement;
        return { split, over: doc.scrollWidth - doc.clientWidth };
      });
      expect(result.over, "가로 넘침").toBeLessThanOrEqual(0);
      expect(result.split, "줄이 갈라진 '숫자톤'").toEqual([]);
      await page.screenshot({
        path: testInfo.outputPath(`${screen.name}-${pct}.png`),
        fullPage: true,
      });
    });
  }
}

test("전국 목록 · 표의 작물 공통 머리글은 '토양수분 최대 저장량'", async ({
  page,
}) => {
  for (const size of [PHONE, DESKTOP]) {
    await page.setViewportSize(size);
    await open(page, "/?st=101&crop=common");
    await expect(
      page.getByRole("region", { name: "전국 물·기상·생육 종합" }),
    ).toContainText("남은 물 / 토양수분 최대 저장량");
  }
});

test("온도 · 햇빛 화면에는 물 양 기준 줄이 없다", async ({ page }) => {
  for (const path of ["/temperature?st=101", "/sunlight?st=101"]) {
    await open(page, path);
    expect(await mainText(page), path).not.toContain(WATER_BASIS);
  }
});
