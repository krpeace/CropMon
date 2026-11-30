import type { APIRequestContext, Page, TestInfo } from "@playwright/test";

import { e2eToday, expect, test } from "./fixtures";

// 「내 농장 설정」 PC 2단 (이슈 #236, 결정 0083) — 스위치 "켬" 서버(3101). 1280 은 레일 + 입력 + 결과, 1024 는 레일 없는 2단,
// 글씨 130% 이상은 휴대폰과 같은 1단 + 탭. 가짜 상태가 전역이라 serial.

test.describe.configure({ mode: "serial" });
test.use({
  baseURL: "http://localhost:3101",
  viewport: { width: 1280, height: 900 },
});

const FAKE = "http://127.0.0.1:54321/__fake";
const SETTINGS = "/farm/settings";

const add = (iso: string, n: number) =>
  new Date(Date.parse(iso) + n * 86_400_000).toISOString().slice(0, 10);
const ko = (iso: string) =>
  `${Number(iso.slice(5, 7))}월 ${Number(iso.slice(8))}일`;

const TODAY = e2eToday();
const START = add(TODAY, -100);
const END = add(START, 224);

const FARM = {
  name: "윗밭 사과",
  address: "춘천시 신북읍",
  stn_id: "101",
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
const SEASON = { start_date: START, end_date: END, start_source: "default" };
const CALC = {
  requested_at: "2026-08-12T00:00:00Z",
  done_at: "2026-08-12T17:40:00Z",
  result: "ok",
  kc_ini: 0.4321,
  kc_mid_adj: 1.1717,
  kc_end_adj: 0.9393,
  kc_mid_final: true,
  kc_end_final: false,
  dev_start: add(START, 31),
  mid_start: add(START, 92),
  late_start: add(START, 183),
  season_end: END,
  curve_farm_season_id: "season-1",
};

type Fake = { writes: { method: string; body: Record<string, unknown> }[] };
const fake = async (request: APIRequestContext) =>
  (await request.get(`${FAKE}/farm`)).json() as Promise<Fake>;
const seed = (request: APIRequestContext) =>
  request.post(`${FAKE}/farm`, {
    data: {
      farm: FARM,
      season: SEASON,
      calc: CALC,
      water: { taw_mm: 130, raw_mm: 65 },
    },
  });

test.beforeEach(async ({ request }) => {
  await request.post(`${FAKE}/reset`);
  await request.post(`${FAKE}/scenario`, { data: { sameUser: true } });
});

async function open(page: Page, next = SETTINGS) {
  await page.goto(
    `/auth/login?provider=kakao&next=${encodeURIComponent(next)}`,
  );
  await page.waitForLoadState("networkidle");
}

const rail = (page: Page) => page.getByRole("navigation", { name: "내 설정" });
const result = (page: Page) =>
  page.getByRole("complementary", { name: "설정 결과" });
const bar = (page: Page) => page.getByTestId("save-bar");
const pick = (page: Page, name: string) =>
  page.getByRole("button", { name: new RegExp(`^${name} 고르기`) });
const sheet = (page: Page, name: string) =>
  page.getByRole("dialog", { name, exact: true });

async function shot(page: Page, info: TestInfo, name: string, full = false) {
  const over = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(over, `${name}: 가로 넘침`).toBeLessThanOrEqual(0);
  await page.screenshot({
    path: info.outputPath(`my-farm-pc-${name}.png`),
    fullPage: full,
  });
}

test("1280 첫 화면: 레일 · 두 묶음 · 결과 열이 한 화면, 탭 없음, 결과 카드는 한 번씩, hydration 경고 없음 (캡처)", async ({
  page,
  request,
}, info) => {
  await seed(request);
  const warnings: string[] = [];
  page.on("console", (m) => {
    if (/hydrat/i.test(m.text())) warnings.push(m.text());
  });
  await open(page);
  // 첫 화면 캡처 — 1단 → 2단으로 튀지 않는다
  await page.screenshot({ path: info.outputPath("my-farm-pc-first.png") });

  await expect(rail(page)).toBeVisible();
  await expect(rail(page)).toContainText("밭과 흙");
  await expect(rail(page)).toContainText("올해 작기");
  for (const name of ["화면 구성", "글씨 크기", "회원 정보"]) {
    await expect(rail(page).getByRole("link", { name })).toBeVisible();
  }
  await expect(page.getByRole("tablist")).toBeHidden();
  await expect(pick(page, "흙의 종류").first()).toBeVisible();
  await expect(page.getByTestId("start-headline")).toBeVisible();

  // 결과 열: 물 소비 달력 · 흙과 뿌리 — 각각 한 번만 그리고 접근성 이름도 하나씩
  await expect(result(page).getByTestId("kc-calendar")).toBeVisible();
  await expect(page.getByTestId("kc-calendar")).toHaveCount(1);
  await expect(page.getByTestId("kc-notes")).toHaveCount(1);
  await expect(
    page.getByRole("region", { name: "올해 물 소비 그래프" }),
  ).toHaveCount(1);
  await expect(
    result(page).getByRole("region", { name: "흙과 뿌리" }),
  ).toHaveCount(1);
  await expect(page.getByRole("region", { name: "흙과 뿌리" })).toHaveCount(1);
  await expect(result(page).getByTestId("peak-window")).toHaveText(
    `물을 가장 많이 쓰는 때 ${ko(CALC.mid_start)} ~ ${ko(add(CALC.late_start, -1))}`,
  );
  // 입력 열과 결과 열이 나란히 (결과 열이 오른쪽)
  const input = await page.getByTestId("start-headline").boundingBox();
  const graph = await result(page).boundingBox();
  expect(graph!.x).toBeGreaterThan(input!.x + input!.width);
  expect(warnings).toEqual([]);
  await shot(page, info, "1280");
});

test("결과 열은 스크롤을 따라오고, 레일 「올해 작기」는 그 묶음으로 데려간다", async ({
  page,
  request,
}) => {
  await seed(request);
  await open(page);
  // 붙는 자리(머리말 바로 아래)에 닿을 만큼 내린 뒤, 더 내려도 그 자리에 있다
  await page.evaluate(() => window.scrollTo(0, 300));
  await page.waitForTimeout(200);
  const before = (await result(page).boundingBox())!.y;
  await page.evaluate(() => window.scrollTo(0, 900));
  await page.waitForTimeout(200);
  const after = (await result(page).boundingBox())!.y;
  expect(Math.abs(after - before)).toBeLessThanOrEqual(2);
  await expect(result(page).getByTestId("kc-calendar")).toBeInViewport();
  // 머리말에 가려지지 않는다
  const header = (await page.locator("header").boundingBox())!;
  expect(after).toBeGreaterThanOrEqual(header.y + header.height);

  await page.evaluate(() => window.scrollTo(0, 0));
  await rail(page)
    .getByRole("button", { name: /^올해 작기/ })
    .click();
  await expect(page.getByTestId("start-headline")).toBeInViewport();
});

test("시작일은 카드 안 달력에서 바로 고르고, 레일 「바뀜」 · 저장 바 「바뀐 곳」, [되돌리기] 는 저장된 값으로", async ({
  page,
  request,
}, info) => {
  await seed(request);
  await open(page);
  await expect(
    bar(page).getByRole("button", { name: "되돌리기" }),
  ).toBeDisabled();
  const season = page.getByRole("region", { name: "올해 작기" });
  const next = add(START, 5);
  if (next.slice(5, 7) !== START.slice(5, 7)) {
    await season.getByRole("button", { name: "다음 달" }).click();
  }
  await season.getByRole("button", { name: ko(next), exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0); // 시트 없이
  await expect(page.getByTestId("start-headline")).toHaveText(
    `올해 시작 ${ko(next)}`,
  );
  await page.getByRole("button", { name: "신초·유과기 하루 늘리기" }).click();
  await expect(bar(page)).toContainText("바뀐 곳 2 · 시작일, 단계 일수");
  await expect(rail(page)).toContainText("바뀜");
  await shot(page, info, "dirty");

  await bar(page).getByRole("button", { name: "되돌리기" }).click();
  await expect(bar(page)).toContainText("바꾼 것이 없어요");
  await expect(page.getByTestId("start-headline")).toHaveText(
    `올해 시작 ${ko(START)}`,
  );
  await expect(rail(page)).not.toContainText("바뀜");
  await expect(bar(page).getByRole("button", { name: "저장" })).toBeDisabled();
  expect((await fake(request)).writes).toEqual([]);
});

test("두 묶음을 고치고 저장 한 번: 밭 · 흙 → 올해 작기, 화면에 머문다", async ({
  page,
  request,
}) => {
  await seed(request);
  await open(page);
  await pick(page, "흙의 종류").first().click();
  await page
    .getByRole("dialog", { name: "흙의 종류", exact: true })
    .getByRole("button", { name: /^사양토/ })
    .click();
  await page.getByRole("button", { name: "신초·유과기 하루 늘리기" }).click();
  await bar(page).getByRole("button", { name: "저장" }).click();
  await expect(page.getByTestId("toast")).toHaveText("저장했어요");
  expect(new URL(page.url()).pathname).toBe("/farm/settings");
  expect((await fake(request)).writes).toEqual([
    { method: "PATCH", body: { soil_code: "sandy_loam", soil_source: "user" } },
    {
      method: "PATCH",
      body: { l_ini_d: 30, l_dev_d: 61, l_mid_d: 90, l_late_d: 45 },
    },
  ]);
  // 저장 뒤에도 PC 는 시트가 아니라 카드 안 달력
  await expect(sheet(page, "올해 작기 시작일")).toHaveCount(0);
});

test("1024: 레일 없이 입력 + 결과 2단 (캡처)", async ({
  page,
  request,
}, info) => {
  await seed(request);
  await page.setViewportSize({ width: 1024, height: 800 });
  await open(page);
  await expect(rail(page)).toBeHidden();
  await expect(result(page).getByTestId("kc-calendar")).toBeVisible();
  await expect(page.getByRole("tablist")).toBeHidden();
  await shot(page, info, "1024");
});

for (const theme of ["light", "dark"] as const) {
  test(`${theme} · 글씨 150%: 2단을 접고 1단 + 탭, 넘침 없음 (캡처)`, async ({
    page,
    request,
  }, info) => {
    await seed(request);
    await page.emulateMedia({ colorScheme: theme });
    await page.addInitScript(() => {
      localStorage.setItem(
        "cropmon-font-scale",
        JSON.stringify({ v: 1, step: "xxlarge", follow: false }),
      );
    });
    await open(page);
    await expect(page.getByRole("tablist")).toBeVisible();
    await expect(result(page)).toBeHidden();
    await expect(page.getByTestId("kc-calendar")).toHaveCount(1);
    await page.getByRole("tab", { name: /^올해 작기/ }).click();
    await expect(page.getByTestId("kc-calendar")).toBeVisible();
    await shot(page, info, `${theme}-150`);
  });
}

test("다크 1280 (캡처)", async ({ page, request }, info) => {
  await seed(request);
  await page.emulateMedia({ colorScheme: "dark" });
  await open(page);
  await expect(result(page).getByTestId("kc-calendar")).toBeVisible();
  await shot(page, info, "dark-1280");
});
