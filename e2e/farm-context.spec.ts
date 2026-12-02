import type { APIRequestContext, Page, TestInfo } from "@playwright/test";

import { e2eToday, expect, test } from "./fixtures";

// 내 농장 맥락 (이슈 #220, 결정 0080) — 스위치 "켬" 서버(3101), 휴대폰 390. 가짜 Supabase 상태가 전역이라 serial.
// 농장 지점은 기본 지점(춘천 101)과 구별되게 전주(146)로 둔다. 데스크톱 폭 확인은 setViewportSize 로 한다.

test.describe.configure({ mode: "serial" });
test.use({ baseURL: "http://localhost:3101" });

const FAKE = "http://127.0.0.1:54321/__fake";

const add = (iso: string, n: number) =>
  new Date(Date.parse(iso) + n * 86_400_000).toISOString().slice(0, 10);
const ko = (iso: string) =>
  `${Number(iso.slice(5, 7))}월 ${Number(iso.slice(8))}일`;

/** 사과 기본 일수 30 · 60 · 90 · 45: 40일 전에 시작하면 지금은 둘째 단계(10일 전부터). */
const TODAY = e2eToday();
const SEASON = {
  start_date: add(TODAY, -40),
  end_date: add(TODAY, 184),
  start_source: "default",
};
const STATUS = `지금 신초·유과기 · ${ko(add(TODAY, -10))} 시작`;

const FARM = {
  name: "윗밭 사과",
  address: "강원특별자치도 춘천시 신북읍 천전길 1",
  stn_id: "146",
  soil_code: "loam",
  soil_source: "default",
  irrigated_area_m2: 3300,
  area_input_unit: "m2",
  crop_id: "apple",
  season_type_id: "apple-main",
  kc_set_id: null,
  season_start_mmdd: "04-01",
  irrigation_method: "drip",
  zr_m: null,
  l_ini_d: null,
  l_dev_d: null,
  l_mid_d: null,
  l_late_d: null,
};
const MINE = /\/water\?st=146&crop=apple$/;
const ROW_TEXT = "사과 · 전주 146 · 신북읍 천전길";

const seed = (request: APIRequestContext, body: Record<string, unknown>) =>
  request.post(`${FAKE}/farm`, { data: body });
const seedFarm = (request: APIRequestContext, patch: object = {}) =>
  seed(request, { farm: { ...FARM, ...patch }, season: SEASON });

test.beforeEach(async ({ request }) => {
  await request.post(`${FAKE}/reset`);
  await request.post(`${FAKE}/scenario`, { data: { sameUser: true } });
});

async function signIn(page: Page, next: string) {
  await page.goto(
    `/auth/login?provider=kakao&next=${encodeURIComponent(next)}`,
  );
  await page.waitForLoadState("networkidle");
}

const header = (page: Page) => page.locator("header");
const cropButton = (page: Page) =>
  header(page).getByRole("group", { name: "작물" }).getByRole("button");
const regionButton = (page: Page) =>
  header(page).getByRole("group", { name: "지역" }).locator("button:visible");
const dialog = (page: Page, name: string) =>
  page.getByRole("dialog", { name, exact: true });
const farmRow = (page: Page) => page.getByTestId("farm-row");
const chipHouse = (page: Page) =>
  header(page).locator('[data-testid="chip-house"]:visible');
const tab = (page: Page, name: string) =>
  page
    .getByRole("navigation", { name: "메뉴" })
    .getByRole("link", { name, exact: true });

/**
 * 아래로 스크롤해 위 바가 높이 32 한 줄로 접힐 때까지 기다린다. 시트가 열려 있는 동안 · 닫힌 직후의 스크롤은
 * 접힘을 바꾸지 않으므로(결정 0051) 맨 위에서 다시 내리기를 접힐 때까지 되풀이한다.
 */
async function foldDown(page: Page) {
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const bar = page.getByTestId("context-bar");
  await expect(async () => {
    for (const top of [0, 200]) {
      await page.evaluate(
        (y) =>
          new Promise<void>((resolve) => {
            window.scrollTo(0, y);
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
          }),
        top,
      );
    }
    await page.waitForTimeout(300); // 접히는 전환 0.22초
    expect(Math.round((await bar.boundingBox())!.height)).toBe(32);
  }).toPass();
  await expect(page.getByTestId("context-row")).toHaveCSS("opacity", "0");
}

async function shot(page: Page, info: TestInfo, name: string) {
  const over = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(over, `${name}: 가로 넘침`).toBeLessThanOrEqual(0);
  await page.screenshot({ path: info.outputPath(`context-${name}.png`) });
}

test("첫 화면 · 물 화면을 열면 내 농장 작물 · 지역이 기본: 집 아이콘 · '내 농장' · 접힌 바, 뒤로 가기에 남지 않는다", async ({
  page,
  request,
}, info) => {
  await seedFarm(request);
  await signIn(page, "/");
  await expect(page).toHaveURL(/\/\?st=146&crop=apple$/);
  await expect(cropButton(page)).toContainText("사과");
  await expect(cropButton(page)).toContainText("내 농장");
  await expect(chipHouse(page)).toHaveCount(1);
  await expect(regionButton(page)).toContainText("전주");
  await shot(page, info, "home-mine");

  await page.goto("/more");
  await page.waitForLoadState("networkidle");
  await page.goto("/water");
  await expect(page).toHaveURL(MINE);
  // replace 라서 한 번에 이전 화면으로 간다
  await page.goBack();
  await expect(page).toHaveURL(/\/more$/);

  await page.goto("/water");
  await expect(page).toHaveURL(MINE);
  await page.waitForLoadState("networkidle");
  await foldDown(page);
  await expect(page.getByTestId("fold-text")).toContainText("내 농장");
  await expect(page.getByTestId("context-fold")).toHaveAttribute(
    "aria-label",
    "내 농장 사과 전주 146, 위 바 펼치기",
  );
  await shot(page, info, "folded-mine");
});

test("시트 맨 위 내 농장 줄: ✓ 는 하나, 다른 지역을 골랐다가 내 농장으로 돌아온다", async ({
  page,
  request,
}, info) => {
  await seedFarm(request);
  await signIn(page, "/water");
  await expect(page).toHaveURL(MINE);

  await regionButton(page).click();
  const region = dialog(page, "지역 고르기");
  await expect(farmRow(page)).toContainText("내 농장");
  await expect(farmRow(page)).toContainText(ROW_TEXT);
  await expect(farmRow(page)).not.toContainText("천전길 1");
  await expect(region.getByTestId("pick-check")).toHaveCount(1);
  await expect(farmRow(page).getByTestId("pick-check")).toHaveCount(1);
  await expect(farmRow(page)).toHaveAttribute("aria-current", "true");
  await shot(page, info, "region-sheet-mine");

  await region
    .getByRole("option", { name: /^춘천 101/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/water\?st=101&crop=apple$/);
  await expect(chipHouse(page)).toHaveCount(0);
  await expect(cropButton(page)).not.toContainText("내 농장");

  await regionButton(page).click();
  await expect(farmRow(page).getByTestId("pick-check")).toHaveCount(0);
  await expect(region.getByTestId("pick-check").first()).toBeVisible();
  await shot(page, info, "region-sheet-other");
  await farmRow(page).click();
  await expect(page).toHaveURL(MINE);
  await expect(region).toHaveCount(0);
  await expect(chipHouse(page)).toHaveCount(1);
});

test("내 농장에서 춘천 · 작물 공통을 고르면 그대로 유지된다 (다시 끌려가지 않는다)", async ({
  page,
  request,
}) => {
  await seedFarm(request, { stn_id: "101" });
  await signIn(page, "/water");
  await expect(page).toHaveURL(/\/water\?st=101&crop=apple$/);

  await cropButton(page).click();
  await dialog(page, "작물 고르기")
    .getByRole("link", { name: /^작물 공통/ })
    .click();
  const COMMON = /\?st=101&crop=common$/;
  await expect(page).toHaveURL(COMMON);
  await page.waitForLoadState("networkidle");
  await expect(page).toHaveURL(COMMON);
  await expect(cropButton(page)).toContainText("작물 공통");
  await expect(chipHouse(page)).toHaveCount(0);

  await tab(page, "온도").click();
  await expect(page).toHaveURL(/\/temperature\?st=101&crop=common$/);
  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(page).toHaveURL(/\/temperature\?st=101&crop=common$/);
});

test("상태 글자: 작물 시트의 내 농장 줄에만 — 지금 단계 · 휴면기, 작물 공통 농장은 줄이 없다", async ({
  page,
  request,
}, info) => {
  await seedFarm(request);
  await signIn(page, "/water");
  await cropButton(page).click();
  await expect(page.getByTestId("farm-status")).toHaveText(STATUS);
  const crops = dialog(page, "작물 고르기");
  await expect(crops.getByTestId("pick-check")).toHaveCount(1);
  await shot(page, info, "crop-sheet-mine");
  await page.keyboard.press("Escape");
  await regionButton(page).click();
  await expect(farmRow(page)).toBeVisible();
  await expect(page.getByTestId("farm-status")).toHaveCount(0);

  // 작기 시작 전
  const next = add(TODAY, 30);
  await seed(request, {
    season: { ...SEASON, start_date: next, end_date: add(next, 224) },
  });
  await page.goto("/water");
  await expect(page).toHaveURL(MINE);
  await cropButton(page).click();
  await expect(page.getByTestId("farm-status")).toHaveText(
    `휴면기 · 다음 작기 ${ko(next)}`,
  );

  // 작물 공통 농장: 토성이 주소에 실리고 상태 줄 자체가 없다
  await seed(request, {
    farm: {
      ...FARM,
      crop_id: "common",
      season_type_id: null,
      soil_code: "clay",
    },
    season: null,
  });
  await page.goto("/water");
  await expect(page).toHaveURL(/\/water\?st=146&crop=common&soil=clay$/);
  await expect(chipHouse(page)).toHaveCount(1);
  await cropButton(page).click();
  await expect(farmRow(page)).toContainText("작물 공통 · 전주 146");
  await expect(page.getByTestId("farm-status")).toHaveCount(0);
  await expect(farmRow(page)).not.toContainText("자료 없음");
});

test("고른 재배 방식이 있는 농장은 kc 까지 기본으로, 다른 재배 방식은 지역 보기", async ({
  page,
  request,
}) => {
  await seedFarm(request, { kc_set_id: "apple-k1" });
  await signIn(page, "/water");
  await expect(page).toHaveURL(/\/water\?st=146&crop=apple&kc=1$/);
  await expect(chipHouse(page)).toHaveCount(1);
  await page.goto("/water?st=146&crop=apple");
  await page.waitForLoadState("networkidle");
  await expect(page).toHaveURL(MINE);
  await expect(chipHouse(page)).toHaveCount(0);
});

test("설정 · 더보기 화면의 주소는 바꾸지 않고, 거기서 누르는 메뉴 링크는 내 농장 값을 싣는다", async ({
  page,
  request,
}) => {
  await seedFarm(request);
  await signIn(page, "/farm/settings");
  await expect(
    page.getByRole("heading", { level: 1, name: "농장/작기 설정" }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/farm\/settings$/);

  await page.goto("/more");
  await page.waitForLoadState("networkidle");
  await expect(page).toHaveURL(/\/more$/);
  const inMore = page.locator("main").getByRole("link", { name: /^토양/ });
  await expect(inMore).toHaveAttribute("href", "/soil?st=146&crop=apple");
  await expect(tab(page, "물")).toHaveAttribute(
    "href",
    "/water?st=146&crop=apple",
  );
});

test("미등록 회원: 기본값은 그대로, 시트 맨 위 '내 농장 등록하기' → 등록하면 내 농장이 기본", async ({
  page,
}, info) => {
  await signIn(page, "/water");
  await expect(cropButton(page)).toContainText("작물 공통");
  await expect(page).toHaveURL(/\/water$/);
  await expect(chipHouse(page)).toHaveCount(0);
  await cropButton(page).click();
  const register = page.getByTestId("farm-register");
  await expect(register).toContainText("내 농장 등록하기");
  await expect(register).toHaveAttribute(
    "href",
    "/farm/settings?from=%2Fwater",
  );
  await expect(farmRow(page)).toHaveCount(0);
  await shot(page, info, "unregistered");
  await register.click();

  await page.getByRole("textbox", { name: "주소" }).fill("춘천시 신북읍");
  await page.getByRole("button", { name: "찾기" }).click();
  // 후보가 하나뿐이면 바로 골라진다 (#269)
  await expect(
    page.getByRole("button", { name: "바꾸기", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: /^작목 · 작형 고르기/ }).click();
  await page
    .getByRole("listbox", { name: "작목 · 작형", exact: true })
    .getByRole("option", { name: "사과" })
    .click();
  await page.getByRole("textbox", { name: "관수 면적" }).fill("3300");
  await page.getByRole("button", { name: "농장 등록", exact: true }).click();
  // 등록 뒤 이 화면에 머문다 (#235). 새로고침 없이: 저장 뒤 맥락을 다시 읽어, 물 탭으로 가면 내 농장이 기본
  await expect(page.getByTestId("toast")).toHaveText("농장을 등록했어요");
  await tab(page, "물").click();
  await expect(page).toHaveURL(/\/water\?st=101&crop=apple$/);
  await expect(chipHouse(page)).toHaveCount(1);
});

test("화면에 없는 작목(포도) · 읽기 실패: 지금 화면 그대로, 시트에 내 농장 줄이 없다", async ({
  page,
  request,
}) => {
  await seedFarm(request, {
    crop_id: "grape",
    season_type_id: "grape-rainshelter",
  });
  await signIn(page, "/water");
  await expect(cropButton(page)).toContainText("작물 공통");
  await page.waitForLoadState("networkidle");
  await expect(page).toHaveURL(/\/water$/);
  await cropButton(page).click();
  await expect(dialog(page, "작물 고르기")).toBeVisible();
  await expect(farmRow(page)).toHaveCount(0);
  await expect(page.getByTestId("farm-register")).toHaveCount(0);

  await seedFarm(request);
  await page.route("**/auth/farm", (route) => route.fulfill({ status: 502 }));
  await page.goto("/water");
  await expect(cropButton(page)).toContainText("작물 공통");
  await page.waitForLoadState("networkidle");
  await expect(page).toHaveURL(/\/water$/);
  await cropButton(page).click();
  await expect(farmRow(page)).toHaveCount(0);
});

test("비회원: /auth/farm 을 부르지 않고, 기본값 · 시트가 지금 그대로", async ({
  page,
  request,
}) => {
  await seedFarm(request);
  const asked: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/auth/farm")) asked.push(r.url());
  });
  await page.goto("/water");
  await page.waitForLoadState("networkidle");
  await expect(page).toHaveURL(/\/water$/);
  await expect(cropButton(page)).toContainText("작물 공통");
  await cropButton(page).click();
  await expect(dialog(page, "작물 고르기")).toBeVisible();
  await expect(farmRow(page)).toHaveCount(0);
  await expect(page.getByTestId("farm-register")).toHaveCount(0);
  await expect(chipHouse(page)).toHaveCount(0);
  expect(asked).toEqual([]);
});

for (const theme of ["light", "dark"] as const) {
  test(`${theme} · 150%: 칩 · 접힌 바 · 두 시트가 가로로 넘치지 않는다 (캡처)`, async ({
    page,
    request,
  }, info) => {
    await seedFarm(request);
    await page.emulateMedia({ colorScheme: theme });
    await page.addInitScript(() => {
      localStorage.setItem(
        "cropmon-font-scale",
        JSON.stringify({ v: 1, step: "xxlarge", follow: false }),
      );
    });
    await signIn(page, "/water");
    await expect(page).toHaveURL(MINE);
    await expect(chipHouse(page)).toHaveCount(1);
    await shot(page, info, `150-${theme}-chip`);
    await cropButton(page).click();
    await expect(page.getByTestId("farm-status")).toHaveText(STATUS);
    await shot(page, info, `150-${theme}-crop-sheet`);
    await page.keyboard.press("Escape");
    await regionButton(page).click();
    await expect(farmRow(page)).toContainText(ROW_TEXT);
    await shot(page, info, `150-${theme}-region-sheet`);
    await page.keyboard.press("Escape");
    await foldDown(page);
    await shot(page, info, `150-${theme}-folded`);
  });
}

test("데스크톱: 내 농장이면 칩에 집 아이콘 · 자동 전환은 꺼진 채, 켠 뒤에도 내 농장 줄로 돌아온다", async ({
  page,
  request,
}, info) => {
  await seedFarm(request);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, "/");
  await expect(page).toHaveURL(/\/\?st=146&crop=apple$/);
  await expect(chipHouse(page)).toHaveCount(1);
  const start = page.getByRole("button", { name: "자동 전환 시작" });
  await expect(start).toBeVisible();
  const question = page.getByRole("heading", { level: 1 });
  await expect(question).toContainText("전주");
  await shot(page, info, "desktop-home-mine");

  await start.click();
  await expect(page).not.toHaveURL(/st=146/, { timeout: 8000 });
  await page.getByRole("button", { name: "자동 전환 중지" }).click();
  await header(page)
    .getByRole("group", { name: "작물" })
    .getByRole("button")
    .click();
  await expect(farmRow(page)).toContainText(ROW_TEXT);
  await shot(page, info, "desktop-popover");
  await farmRow(page).click();
  await expect(page).toHaveURL(/\/\?st=146&crop=apple$/);
  await expect(question).toContainText("전주");
  await expect(start).toBeVisible();

  // 지역 보기는 지금처럼 켜진 채
  await page.goto("/?st=101&crop=apple");
  await expect(
    page.getByRole("button", { name: "자동 전환 중지" }),
  ).toBeVisible();
});
