import type { APIRequestContext, Page, TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";

// 알림 · 화면 구성 · 글씨 크기 · 회원 정보에도 PC 왼쪽 「내 설정」 메뉴 (이슈 #262, 결정 0083 · 시안 v0.4.9 왼쪽 메뉴)
// — 스위치 "켬" 서버(3101), PC 1440. 가짜 상태가 전역이라 serial.

test.describe.configure({ mode: "serial" });
test.use({
  baseURL: "http://localhost:3101",
  viewport: { width: 1440, height: 900 },
});

const FAKE = "http://127.0.0.1:54321/__fake";
/** 내 계정 = PC 왼쪽 메뉴 = 휴대폰 시트의 순서 (src/domain/my-menu.ts). */
const ORDER = [
  /^알림/,
  /^농장\/작기 설정/,
  /^화면 구성/,
  /^글씨 크기/,
  /^다크 모드/,
  /^회원 정보/,
];

type Screen = {
  path: string;
  /** 지금 화면 줄의 이름. */
  current: string;
  /** 안쪽 쪽이면 그 줄이 링크로 남는다. */
  inner: boolean;
  title: RegExp;
};
const SCREENS: readonly Screen[] = [
  { path: "/notifications", current: "알림", inner: false, title: /^알림$/ },
  {
    path: "/notifications/settings",
    current: "알림",
    inner: true,
    title: /^알림 설정$/,
  },
  { path: "/layout", current: "화면 구성", inner: false, title: /^화면 구성$/ },
  {
    path: "/font-size",
    current: "글씨 크기",
    inner: false,
    title: /^글씨 크기$/,
  },
  {
    path: "/account",
    current: "회원 정보",
    inner: false,
    title: /^회원 정보$/,
  },
  {
    path: "/account/withdraw",
    current: "회원 정보",
    inner: true,
    title: /탈퇴/,
  },
];

test.beforeEach(async ({ request }: { request: APIRequestContext }) => {
  await request.post(`${FAKE}/reset`);
  await request.post(`${FAKE}/scenario`, { data: { sameUser: true } });
});

async function signIn(page: Page, next: string) {
  await page.goto(
    `/auth/login?provider=kakao&next=${encodeURIComponent(next)}`,
  );
  await page.waitForLoadState("networkidle");
}

const rail = (page: Page) => page.getByRole("navigation", { name: "내 설정" });
const header = (page: Page) => page.locator("header").first();

async function shot(page: Page, info: TestInfo, name: string) {
  const over = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(over, `${name}: 가로 넘침`).toBeLessThanOrEqual(0);
  await page.screenshot({ path: info.outputPath(`rail-${name}.png`) });
}

for (const screen of SCREENS) {
  test(`${screen.path}: 왼쪽 「내 설정」 메뉴가 같은 줄 · 같은 순서로, 지금 화면 줄 표시${screen.inner ? " (안쪽 쪽은 링크로 남음)" : ""}`, async ({
    page,
  }, info) => {
    await signIn(page, screen.path);
    await expect(rail(page)).toBeVisible();
    await expect(rail(page).getByRole("listitem")).toHaveText(ORDER);
    const current = rail(page).locator(
      '[aria-current="page"], [aria-current="true"]',
    );
    await expect(current).toHaveCount(1);
    await expect(current).toContainText(screen.current);
    // 첫 쪽은 글자 줄(링크 아님), 안쪽 쪽은 첫 쪽으로 돌아가는 링크
    const link = rail(page).getByRole("link", {
      name: new RegExp(`^${screen.current}`),
    });
    await expect(link).toHaveCount(screen.inner ? 1 : 0);
    // 내용은 메뉴 오른쪽에 (왼쪽 맞춤)
    const menu = (await rail(page).boundingBox())!;
    const body = (await page
      .getByRole("heading", { level: 1, name: screen.title })
      .boundingBox())!;
    expect(body.x).toBeGreaterThanOrEqual(menu.x + menu.width);
    expect(body.x - (menu.x + menu.width)).toBeLessThan(80);
    await shot(page, info, screen.path.replaceAll("/", "-").slice(1));
  });
}

test("다른 줄을 누르면 그 화면으로 가고, 거기서도 메뉴가 그대로 — 안쪽 쪽의 지금 줄은 첫 쪽으로", async ({
  page,
}) => {
  await signIn(page, "/layout");
  await rail(page)
    .getByRole("link", { name: /^글씨 크기/ })
    .click();
  await expect(page).toHaveURL(/\/font-size/);
  await expect(rail(page).locator('[aria-current="page"]')).toContainText(
    "글씨 크기",
  );
  await rail(page).getByRole("link", { name: /^알림/ }).click();
  await expect(page).toHaveURL(/\/notifications$/);
  await expect(rail(page)).toBeVisible();
  await page.goto("/notifications/settings");
  await rail(page).getByRole("link", { name: /^알림/ }).click();
  await expect(page).toHaveURL(/\/notifications$/);
  await rail(page)
    .getByRole("link", { name: /^농장\/작기 설정/ })
    .click();
  await expect(page).toHaveURL(/\/farm\/settings/);
  await expect(rail(page).locator('[aria-current="page"]')).toContainText(
    "농장/작기 설정",
  );
});

test("다크 모드 스위치는 어느 화면에서나 바로 적용된다", async ({ page }) => {
  await signIn(page, "/font-size");
  const html = page.locator("html");
  const before = await html.getAttribute("data-theme");
  await rail(page)
    .getByRole("button", { name: /모드로 보기/ })
    .click();
  await expect.poll(() => html.getAttribute("data-theme")).not.toBe(before);
});

test("메뉴는 내용이 길면 머리말 아래에 붙어 따라오고, 짧든 길든 바닥글과 겹치지 않는다", async ({
  page,
}) => {
  for (const path of ["/font-size", "/layout"]) {
    await signIn(page, path);
    // 바닥까지 내려도 메뉴는 바닥글 위 (내용이 짧으면 메뉴가 그냥 올라가 버린다)
    await page.evaluate(() =>
      window.scrollTo(0, document.documentElement.scrollHeight),
    );
    await page.waitForTimeout(200);
    const footer = await page
      .locator("footer")
      .last()
      .evaluate((el) => el.getBoundingClientRect().top);
    const end = (await rail(page).boundingBox())!;
    expect(end.y + end.height, path).toBeLessThanOrEqual(footer + 1);
  }
  // 화면 구성은 메뉴보다 훨씬 길어 — 내려도 머리말 바로 아래에 붙어 있다
  await signIn(page, "/layout");
  const wrapper = rail(page).locator("xpath=..");
  // 붙는 높이(머리말 아래 + 16)는 머리말을 잰 뒤에 정해진다 — 정해질 때까지 기다린다
  const readTop = () =>
    wrapper.evaluate((el) => parseFloat(getComputedStyle(el).top));
  await expect.poll(readTop).toBeGreaterThan(150);
  const top = await readTop();
  await page.evaluate(() => window.scrollTo(0, 300));
  await page.waitForTimeout(250);
  const stuck = (await wrapper.boundingBox())!;
  expect(Math.abs(stuck.y - top)).toBeLessThanOrEqual(2);
  const headerBottom = await header(page).evaluate(
    (el) => el.getBoundingClientRect().bottom,
  );
  expect(stuck.y).toBeGreaterThanOrEqual(headerBottom);
});

test("1024 ~ 1279 · 글씨 150% 에서는 메뉴가 없다 (농장/작기 설정과 같은 기준)", async ({
  page,
}) => {
  await signIn(page, "/font-size");
  await expect(rail(page)).toBeVisible();
  for (const width of [1279, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(rail(page)).toBeHidden();
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => {
    localStorage.setItem(
      "cropmon-font-scale",
      JSON.stringify({ v: 1, step: "xxlarge", follow: false }),
    );
  });
  await page.reload();
  await expect(rail(page)).toBeHidden();
});

test("비회원(회원제 켬)도 같은 메뉴, 다크 캡처", async ({ page }, info) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/layout");
  await page.waitForLoadState("networkidle");
  await expect(rail(page)).toBeVisible();
  await expect(rail(page).getByRole("listitem")).toHaveText(ORDER);
  await shot(page, info, "guest-dark");
});

test("머리줄: 도움말 · 종 · 프로필 순서로 같은 44 원 — 도움말은 회원제 켬에서도 /help 로 (#274)", async ({
  page,
}) => {
  await signIn(page, "/water?st=101&crop=apple");
  const head = page.locator("header");
  const help = head.getByRole("link", { name: "도움말" });
  const bell = head.locator('[data-bell="desktop"] button').first();
  const profile = head
    .getByRole("button", { name: "내 계정" })
    .filter({ visible: true });
  const [h, b, p] = await Promise.all([
    help.boundingBox(),
    bell.boundingBox(),
    profile.boundingBox(),
  ]);
  for (const box of [h!, b!, p!]) {
    expect(Math.round(box.width)).toBe(44);
    expect(Math.round(box.height)).toBe(44);
  }
  expect(h!.x + h!.width).toBeLessThanOrEqual(b!.x);
  expect(b!.x + b!.width).toBeLessThanOrEqual(p!.x);
  await help.click();
  await expect(page).toHaveURL(/\/help\?st=101&crop=apple$/);
});
