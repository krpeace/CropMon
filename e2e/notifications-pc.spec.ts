import type { APIRequestContext, Page } from "@playwright/test";

import { expect, test } from "./fixtures";

// 알림 센터 PC (이슈 #240, 시안 `BellPlacement`) — 스위치 "켬" 서버(3101), 1440. 가짜 상태가 전역이라 serial.

test.describe.configure({ mode: "serial" });
test.use({ baseURL: "http://localhost:3101", showNotice: true });

const FAKE = "http://127.0.0.1:54321/__fake";
const ago = (s: number) => new Date(Date.now() - s * 1000).toISOString();
const rows = Array.from({ length: 6 }, (_, i) => ({
  notification_id: `00000000-0000-4000-8000-00000000000${i + 1}`,
  kind: "calc_done",
  event_at: ago(120 + i * 3600),
  read_at: null,
}));

test.beforeEach(async ({ request }: { request: APIRequestContext }) => {
  await request.post(`${FAKE}/reset`);
  await request.post(`${FAKE}/scenario`, { data: { sameUser: true } });
  await request.post(`${FAKE}/notices`, { data: { rows } });
});

async function signIn(page: Page, next: string) {
  await page.goto(
    `/auth/login?provider=kakao&next=${encodeURIComponent(next)}`,
  );
  await page.waitForLoadState("networkidle");
}

const bell = (page: Page) =>
  page.locator('[data-bell="desktop"] button').first();
const popover = (page: Page) => page.getByRole("dialog", { name: "알림" });

test("PC: 벨은 프로필 왼쪽, 누르면 팝오버(최근 5개) → 「알림 센터 열기」 (캡처)", async ({
  page,
}, info) => {
  await signIn(page, "/water?st=101&crop=apple");
  // 알림 줄 6 + 안내 2 (글씨 크기 · 농장 등록)
  await expect(bell(page)).toHaveAccessibleName("알림, 안 읽음 8개");
  const b = (await bell(page).boundingBox())!;
  const profile = (await page
    .locator("header")
    .getByRole("button", { name: "내 계정" })
    .filter({ visible: true })
    .boundingBox())!;
  expect(b.x + b.width).toBeLessThanOrEqual(profile.x);

  await bell(page).click();
  await expect(popover(page)).toBeVisible();
  await expect(popover(page).getByTestId("notice-line")).toHaveCount(5);
  await page.screenshot({ path: info.outputPath("notices-pc-popover.png") });
  await page.keyboard.press("Escape");
  await expect(popover(page)).toHaveCount(0);

  await bell(page).click();
  await popover(page).getByRole("button", { name: "모두 읽음" }).click();
  await expect(bell(page)).toHaveAccessibleName("알림");
  await popover(page).getByRole("link", { name: "알림 센터 열기 ›" }).click();
  await expect(page).toHaveURL(/\/notifications$/);
  await expect(popover(page)).toHaveCount(0);
  await expect(
    page.getByRole("heading", { level: 1, name: "알림" }),
  ).toBeVisible();
  await expect(page.getByTestId("notice-card")).toHaveCount(8);
  await page.screenshot({ path: info.outputPath("notices-pc-center.png") });
});

test("PC: 바깥을 누르면 팝오버가 닫히고, 설정 레일의 「알림」 줄이 센터로 간다", async ({
  page,
}) => {
  await signIn(page, "/water?st=101&crop=apple");
  await bell(page).click();
  await expect(popover(page)).toBeVisible();
  await page.mouse.click(20, 600);
  await expect(popover(page)).toHaveCount(0);

  await page.goto("/farm/settings");
  const line = page
    .getByRole("navigation", { name: "내 설정" })
    .getByRole("link", { name: /^알림/ });
  await expect(line).toHaveAttribute("href", "/notifications");
});

test("PC: 종 · 계정 원을 눌러 열어도 연두 테두리(box-shadow)가 없다 (이슈 #281, 캡처)", async ({
  page,
}, info) => {
  await signIn(page, "/water?st=101&crop=apple");
  await bell(page).click();
  await expect(popover(page)).toBeVisible();
  await expect(bell(page)).toHaveAttribute("aria-expanded", "true");
  // 종 얼굴(첫 칸)에는 테두리가 없다. 안 읽음 숫자표의 배경색 테두리는 별개
  await expect(bell(page).locator("span").first()).toHaveCSS(
    "box-shadow",
    "none",
  );
  await page.screenshot({
    path: info.outputPath("bell-open-no-ring.png"),
    clip: { x: 0, y: 0, width: 1440, height: 80 },
  });
  await page.keyboard.press("Escape");

  const account = page
    .locator("header")
    .getByRole("button", { name: "내 계정" })
    .filter({ visible: true });
  await account.click();
  await expect(account).toHaveAttribute("aria-expanded", "true");
  await expect(account).toHaveCSS("box-shadow", "none");
});
