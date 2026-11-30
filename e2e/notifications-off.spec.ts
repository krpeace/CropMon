import { expect, test } from "./fixtures";

// 알림 센터 — 회원제를 **끈** 서버(3100, 지금 알파): 벨도 알림 화면도 없다 (이슈 #240, 결정 0085 · 0061).

test.use({ showNotice: true });

for (const width of [390, 1440]) {
  test(`끔 · 폭 ${width}: 벨이 없고, 종합의 글씨 크기 카드는 그대로, 알림 요청 0`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    const asked: string[] = [];
    page.on("request", (r) => {
      if (r.url().includes("/auth/notifications")) asked.push(r.url());
    });
    await page.goto("/?st=101&crop=apple");
    await page.waitForLoadState("networkidle");
    await expect(
      page.locator("[data-bell]").filter({ visible: true }),
    ).toHaveCount(0);
    await expect(page.getByRole("link", { name: /^알림/ })).toHaveCount(0);
    await expect(page.locator('[data-notice="fontSize"]')).toBeVisible();
    expect(asked).toEqual([]);
    expect(
      await page.evaluate(() => localStorage.getItem("cropmon-notifications")),
    ).toBeNull();
  });
}

for (const path of ["/notifications", "/notifications/settings"]) {
  test(`끔: ${path} 는 없는 주소(404)`, async ({ page }) => {
    const response = await page.goto(path);
    expect(response?.status()).toBe(404);
  });
}
