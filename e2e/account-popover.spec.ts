import type { APIRequestContext, Page, TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";

// PC 내 계정 팝오버 · 메뉴 순서 · 새 이름 (이슈 #251, 시안 v0.4.9) — 스위치 "켬" 서버(3101), 1440.
// 가짜 상태가 전역이라 serial.

test.describe.configure({ mode: "serial" });
test.use({ baseURL: "http://localhost:3101" });

const FAKE = "http://127.0.0.1:54321/__fake";
const WATER = "/water?st=101&crop=apple";
/** 내 계정 = PC 왼쪽 메뉴 = 휴대폰 시트의 순서 (src/domain/my-menu.ts). */
const ORDER = [
  /^알림/,
  /^농장\/작기 설정/,
  /^화면 구성/,
  /^글씨 크기/,
  /^다크 모드/,
  /^회원 정보/,
];

test.beforeEach(async ({ request }: { request: APIRequestContext }) => {
  await request.post(`${FAKE}/reset`);
  await request.post(`${FAKE}/scenario`, { data: { sameUser: true } });
});

async function signIn(page: Page, next = WATER) {
  await page.goto(
    `/auth/login?provider=kakao&next=${encodeURIComponent(next)}`,
  );
  await page.waitForLoadState("networkidle");
}

const profile = (page: Page) =>
  page
    .locator("header")
    .getByRole("button", { name: "내 계정" })
    .filter({ visible: true });
const bell = (page: Page) =>
  page.locator('[data-bell="desktop"] button').first();
const account = (page: Page) => page.getByRole("dialog", { name: "내 계정" });
const notices = (page: Page) => page.getByRole("dialog", { name: "알림" });

async function shot(page: Page, info: TestInfo, name: string) {
  const over = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(over, `${name}: 가로 넘침`).toBeLessThanOrEqual(0);
  await page.screenshot({ path: info.outputPath(`account-${name}.png`) });
}

test("프로필 아이콘 아래 팝오버: 폭 400, 화면을 막지 않고, 알림 팝오버와 같은 폭 (캡처)", async ({
  page,
}, info) => {
  await signIn(page);
  await expect(profile(page)).toHaveAttribute("aria-expanded", "false");
  await profile(page).click();
  await expect(account(page)).toBeVisible();
  await expect(profile(page)).toHaveAttribute("aria-expanded", "true");
  await expect(account(page)).not.toHaveAttribute("aria-modal", "true");
  const button = (await profile(page).boundingBox())!;
  const box = (await account(page).boundingBox())!;
  expect(Math.round(box.width)).toBe(400);
  expect(box.y).toBeGreaterThanOrEqual(button.y + button.height);
  expect(
    Math.abs(box.x + box.width - (button.x + button.width)),
  ).toBeLessThanOrEqual(2);
  await expect(account(page).getByRole("listitem")).toHaveText(ORDER);
  await expect(
    account(page).getByRole("button", { name: "로그아웃" }),
  ).toBeVisible();
  await expect(page.getByText("내 농장 설정")).toHaveCount(0);
  await shot(page, info, "popover");

  await bell(page).click();
  const other = (await notices(page).boundingBox())!;
  expect(Math.round(other.width)).toBe(400);
});

test("바깥을 누르면 닫히고, Esc 는 닫고 연 단추로 포커스를 돌려준다", async ({
  page,
}) => {
  await signIn(page);
  await profile(page).click();
  await page.mouse.click(40, 600);
  await expect(account(page)).toHaveCount(0);

  await profile(page).click();
  await account(page).getByRole("link", { name: "회원 정보" }).focus();
  await page.keyboard.press("Escape");
  await expect(account(page)).toHaveCount(0);
  await expect(profile(page)).toBeFocused();

  // 연 단추를 다시 누르면 닫힌다
  await profile(page).click();
  await profile(page).click();
  await expect(account(page)).toHaveCount(0);
});

test("알림과 내 계정은 함께 열리지 않는다 (마우스 · 키보드)", async ({
  page,
}) => {
  await signIn(page);
  await bell(page).click();
  await expect(notices(page)).toBeVisible();
  await profile(page).click();
  await expect(account(page)).toBeVisible();
  await expect(notices(page)).toHaveCount(0);

  // 키보드로 누르면 "바깥 누름"이 없다
  await bell(page).focus();
  await page.keyboard.press("Enter");
  await expect(notices(page)).toBeVisible();
  await expect(account(page)).toHaveCount(0);
  await profile(page).focus();
  await page.keyboard.press("Enter");
  await expect(account(page)).toBeVisible();
  await expect(notices(page)).toHaveCount(0);
});

test("줄을 눌러 화면을 옮기면 닫히고, PC 왼쪽 메뉴도 같은 순서 (캡처)", async ({
  page,
}, info) => {
  await signIn(page);
  await profile(page).click();
  await account(page).getByRole("link", { name: "농장/작기 설정" }).click();
  await expect(page).toHaveURL(/\/farm\/settings\?from=/);
  await expect(account(page)).toHaveCount(0);
  await expect(
    page.getByRole("heading", { level: 1, name: "농장 등록" }),
  ).toBeVisible();
  const rail = page.getByRole("navigation", { name: "내 설정" });
  await expect(rail.getByRole("listitem")).toHaveText(ORDER);
  await expect(rail.locator('[aria-current="page"]')).toHaveText(
    "농장/작기 설정",
  );
  await expect(page.getByText("내 농장 설정")).toHaveCount(0);
  await shot(page, info, "rail");
});

for (const theme of ["light", "dark"] as const) {
  test(`${theme} · 글씨 150%: 팝오버가 화면 안에 있다 (캡처)`, async ({
    page,
  }, info) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.addInitScript(() => {
      localStorage.setItem(
        "cropmon-font-scale",
        JSON.stringify({ v: 1, step: "xxlarge", follow: false }),
      );
    });
    await signIn(page);
    await profile(page).click();
    const box = (await account(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(1440);
    expect(box.y + box.height).toBeLessThanOrEqual(900);
    await shot(page, info, `${theme}-150`);
  });
}
