import type { Page, TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";

// 도움말 (이슈 #274, 결정 0092): 「FAQ」 → 「도움말」, `/help` 뼈대, 머리줄 도움말 아이콘(PC), 툴팁(ⓘ) 자리.
// 스위치 "끔" 서버(3100)에서 본다 — 도움말은 회원제와 상관없이 보인다. 휴대폰은 더보기 줄만(머리줄 자리가 모자라서).

const WATER = "/water?st=101&crop=apple";

async function shot(page: Page, info: TestInfo, name: string) {
  const over = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(over, `${name}: 가로 넘침`).toBeLessThanOrEqual(0);
  await page.screenshot({ path: info.outputPath(`help-${name}.png`) });
}

const tips = (page: Page) => page.getByRole("button", { name: /설명$/ });

test.describe("데스크톱 1440", () => {
  test.skip(({ isMobile }) => isMobile);

  test("머리줄 도움말 아이콘: 해 · 달 버튼 오른쪽의 44 원, aria-label 「도움말」, 누르면 /help (고른 지역 · 작물 유지)", async ({
    page,
  }, info) => {
    await page.goto(WATER);
    await page.waitForLoadState("networkidle");
    const help = page.locator("header").getByRole("link", { name: "도움말" });
    await expect(help).toBeVisible();
    await expect(help).toHaveAttribute("href", "/help?st=101&crop=apple");
    const box = (await help.boundingBox())!;
    expect(Math.round(box.width)).toBe(44);
    expect(Math.round(box.height)).toBe(44);
    const theme = (await page
      .locator("header")
      .getByRole("button", { name: /모드로 보기/ })
      .boundingBox())!;
    expect(box.x).toBeGreaterThan(theme.x + theme.width - 1);
    await shot(page, info, "header");
    await help.click();
    await expect(page).toHaveURL(/\/help\?st=101&crop=apple$/);
    await expect(
      page.locator("header").getByRole("link", { name: "도움말" }),
    ).toHaveAttribute("aria-current", "page");
  });

  test("/help 뼈대: 제목 「도움말」 · 안내 · 그동안 물 판정 보기, FAQ 글자는 어디에도 없고 가로 넘침 없음 (캡처)", async ({
    page,
  }, info) => {
    await page.goto("/help");
    await page.waitForLoadState("networkidle");
    await expect(
      page.getByRole("heading", { level: 1, name: "도움말" }),
    ).toBeVisible();
    await expect(page.getByRole("main")).toContainText(
      "도움말을 준비하고 있어요",
    );
    await expect(
      page.getByRole("link", { name: /그동안 물 판정 보기/ }),
    ).toBeVisible();
    for (const path of ["/", "/help", WATER, "/more"]) {
      await page.goto(path);
      await expect(page.getByText("FAQ"), path).toHaveCount(0);
    }
    await page.goto("/help");
    await page.waitForLoadState("networkidle");
    await shot(page, info, "page");
    await page.emulateMedia({ colorScheme: "dark" });
    await shot(page, info, "page-dark");
  });

  test("바닥글 「도움말」은 /help 링크", async ({ page }) => {
    await page.goto(WATER);
    const link = page
      .getByRole("contentinfo")
      .getByTestId("footer-notices")
      .getByRole("link", { name: "도움말" });
    await expect(link).toHaveAttribute("href", "/help");
    await link.click();
    await expect(page).toHaveURL(/\/help$/);
  });

  test("툴팁 자리: 문구 파일이 비어 있으면 ⓘ 가 어느 화면에도 그려지지 않는다", async ({
    page,
  }) => {
    for (const path of [
      "/",
      WATER,
      "/temperature?st=101&crop=apple",
      "/sunlight?st=101&crop=apple",
      "/help",
    ]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      await expect(tips(page), path).toHaveCount(0);
    }
  });

  test("툴팁(ⓘ): 시험용 문구를 채우면 나타나 눌러서 열고 Esc · 바깥 누르기로 닫힌다 — 글자로만, 자세히는 사이트 안 주소만", async ({
    page,
  }, info) => {
    await page.addInitScript(() => {
      (window as unknown as Record<string, unknown>).__cropmonHelpCopy = {
        shortage: {
          text: "시험용 설명 <b>굵게</b><script>1</script>",
          more: "/help#shortage",
        },
        irrigationStart: {
          text: "바깥 주소는 버려요",
          more: "https://evil.example/x",
        },
      };
    });
    await page.goto(WATER);
    await page.waitForLoadState("networkidle");
    const tip = page.getByRole("button", { name: "부족한 물 설명" });
    await expect(tip).toBeVisible();
    await expect(tip).toHaveAttribute("aria-expanded", "false");
    // 누르는 자리는 44 이상(보이는 크기는 작게)
    const hit = await tip.evaluate(
      (el) => getComputedStyle(el, "::after").width,
    );
    expect(parseFloat(hit)).toBeGreaterThanOrEqual(44);
    await tip.click();
    const bubble = page.getByRole("tooltip");
    await expect(bubble).toBeVisible();
    await expect(tip).toHaveAttribute("aria-expanded", "true");
    const describedBy = await tip.getAttribute("aria-describedby");
    expect(describedBy).toBeTruthy();
    await expect(bubble).toHaveAttribute("id", describedBy!);
    // 글자로만: 태그는 해석하지 않는다
    await expect(bubble).toContainText(
      "시험용 설명 <b>굵게</b><script>1</script>",
    );
    expect(await bubble.locator("b, script").count()).toBe(0);
    await expect(bubble.getByRole("link", { name: /자세히/ })).toHaveAttribute(
      "href",
      "/help#shortage",
    );
    await shot(page, info, "tooltip");
    await page.keyboard.press("Escape");
    await expect(bubble).toHaveCount(0);
    await expect(tip).toBeFocused();
    // 바깥을 누르면 닫힌다
    await tip.click();
    await expect(bubble).toBeVisible();
    await page.mouse.click(5, 400);
    await expect(bubble).toHaveCount(0);
    // 바깥 주소 링크는 그리지 않는다
    const other = page.getByRole("button", { name: "관수 시작점 설명" });
    await other.click();
    await expect(page.getByRole("tooltip")).toContainText("바깥 주소는 버려요");
    await expect(page.getByRole("tooltip").getByRole("link")).toHaveCount(0);
  });
});

test.describe("휴대폰 390", () => {
  test.skip(({ isMobile }) => !isMobile);

  test("더보기의 「도움말」 줄 → /help, 위 바는 뒤로 + 「도움말」, 머리줄에는 도움말 아이콘이 없다", async ({
    page,
  }, info) => {
    await page.goto("/more?st=101&crop=apple");
    await page.waitForLoadState("networkidle");
    await expect(
      page.locator("header").getByRole("link", { name: "도움말" }),
    ).toHaveCount(0);
    await page
      .getByRole("main")
      .getByRole("link", { name: /^도움말/ })
      .click();
    await expect(page).toHaveURL(/\/help\?st=101&crop=apple$/);
    await expect(page.getByTestId("context-title")).toHaveText("도움말");
    await expect(
      page.locator("header").getByRole("button", { name: "뒤로" }),
    ).toBeVisible();
    await expect(page.getByRole("main")).toContainText(
      "도움말을 준비하고 있어요",
    );
    await shot(page, info, "phone");
  });
});

test.describe("눌림 테두리 없음 (이슈 #281)", () => {
  test.skip(({ isMobile }) => isMobile);

  test("/help 의 도움말 원은 aria-current 만 있고 연두 테두리(box-shadow)가 없다 — Tab 포커스 테두리는 남는다", async ({
    page,
  }, info) => {
    await page.goto("/help?st=101&crop=apple");
    await page.waitForLoadState("networkidle");
    const help = page.locator("header").getByRole("link", { name: "도움말" });
    await expect(help).toHaveAttribute("aria-current", "page");
    await expect(help).toHaveCSS("box-shadow", "none");
    await page.screenshot({
      path: info.outputPath("help-header-no-ring.png"),
      clip: { x: 0, y: 0, width: 1440, height: 80 },
    });
    // 키보드 포커스는 그대로: 브라우저 기본 테두리
    await page.locator("header").getByRole("link").first().focus();
    await help.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(help).toBeFocused();
    expect(
      await help.evaluate((el) => {
        const s = getComputedStyle(el);
        return s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0;
      }),
    ).toBe(true);
  });
});
