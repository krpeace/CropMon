import type { APIRequestContext, Page, TestInfo } from "@playwright/test";

import { e2eToday, expect, test } from "./fixtures";

// 진행 부품 — 모래시계 + 시간 흐름 바 (이슈 #239, 시안 15절) — 스위치 "켬" 서버(3101), 휴대폰 390.
// 흐른 시간 = (브라우저) 지금 − requested_at. page.clock 으로 시각을 옮긴다. 가짜 상태가 전역이라 serial.

test.describe.configure({ mode: "serial" });
test.use({ baseURL: "http://localhost:3101" });

const FAKE = "http://127.0.0.1:54321/__fake";
const WATER = "/water?st=146&crop=apple";
const add = (iso: string, n: number) =>
  new Date(Date.parse(iso) + n * 86_400_000).toISOString().slice(0, 10);
const TODAY = e2eToday();

const FARM = {
  name: "윗밭 사과",
  address: "강원특별자치도 춘천시 신북읍 천전길 1",
  lat: 37.9001,
  lon: 127.7362,
  stn_id: "146",
  soil_code: "sandy_loam",
  soil_source: "user",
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
const SEASON = {
  start_date: add(TODAY, -100),
  end_date: add(TODAY, 120),
  start_source: "default",
  start_confirmed_at: "2026-01-01T00:00:00Z",
};
const daily = (date: string) => ({
  farm_season_id: "season-1",
  date,
  kc: 1.17,
  ks: 1,
  eto_mm: 4.2,
  etc_mm: 4.9,
  etc_adj_mm: 4.9,
  rain_mm: 0,
  dr_mm: 41,
  status: "caution",
  filled: false,
  taw_mm: 130,
  raw_mm: 65,
});

/** 다시 계산 요청 시각 (한 시간 전 — 브라우저 시계는 이 시각 + n초로 둔다). */
const REQ = new Date(Date.now() - 3_600_000).toISOString();
const at = (s: number) => Date.parse(REQ) + s * 1000;
const iso = (s: number) => new Date(at(s)).toISOString();
const PENDING = {
  requested_at: REQ,
  done_at: iso(-7200),
  result: "ok",
};

const seed = (request: APIRequestContext, calc: object) =>
  request.post(`${FAKE}/farm`, {
    data: {
      farm: FARM,
      season: SEASON,
      calc,
      daily: [daily(add(TODAY, -2)), daily(add(TODAY, -1))],
      outlook: [],
      summary: null,
      logs: [],
    },
  });

test.beforeEach(async ({ request }) => {
  await request.post(`${FAKE}/reset`);
  await request.post(`${FAKE}/scenario`, { data: { sameUser: true } });
});

async function open(page: Page, next: string, seconds: number) {
  await page.clock.install({ time: at(seconds) });
  await page.goto(
    `/auth/login?provider=kakao&next=${encodeURIComponent(next)}`,
  );
  await page.waitForLoadState("networkidle");
}

const chips = (page: Page) =>
  page.locator('[data-testid="progress-chip"]:visible');
const statuses = (page: Page) =>
  page
    .locator('[data-testid="progress-chip"] [role="status"]')
    .filter({ visible: true });

async function shot(page: Page, info: TestInfo, name: string) {
  const over = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(over, `${name}: 가로 넘침`).toBeLessThanOrEqual(0);
  await page.screenshot({ path: info.outputPath(`progress-${name}.png`) });
}

test("물 화면: 반영 중 → 4분 넘음 늦어짐 → 끝 「○분 ○초 걸렸어요」, 진행 부품은 하나 (캡처)", async ({
  page,
  request,
}, info) => {
  await seed(request, PENDING);
  await open(page, WATER, 95);
  await expect(chips(page)).toHaveCount(1);
  await expect(chips(page)).toHaveAttribute("data-kind", "running");
  await expect(chips(page)).toHaveAttribute("data-size", "s");
  await expect(chips(page)).toContainText("계산 반영 중");
  await expect(page.getByTestId("progress-time")).toHaveText("· 1분 35초째");
  // 회색 줄에 「보통 2~4분」 이 또 나오지 않는다
  await expect(page.getByText("보통 2~4분 걸려요")).toHaveCount(0);
  await shot(page, info, "water-running");

  await page.clock.runFor(150_000); // 4분 5초
  await expect(chips(page)).toHaveAttribute("data-kind", "late");
  await expect(chips(page)).toContainText("조금 늦어지고 있어요");
  await shot(page, info, "water-late");

  await seed(request, { requested_at: REQ, done_at: iso(160), result: "ok" });
  await page.clock.runFor(61_000);
  await expect(chips(page)).toHaveAttribute("data-kind", "done");
  await expect(chips(page)).toContainText("새 값으로 바뀌었어요");
  await expect(page.getByTestId("progress-time")).toHaveText(
    "· 2분 40초 걸렸어요",
  );
  await expect(chips(page)).toHaveCount(1);
});

test("물 화면: 실패는 운영 문구 그대로", async ({ page, request }) => {
  await seed(request, PENDING);
  await open(page, WATER, 30);
  await expect(chips(page)).toHaveAttribute("data-kind", "running");
  await seed(request, {
    requested_at: REQ,
    done_at: iso(100),
    result: "failed",
  });
  await page.clock.runFor(31_000);
  await expect(chips(page)).toHaveAttribute("data-kind", "failed");
  await expect(chips(page)).toContainText(
    "계산하지 못했어요. 설정은 저장돼 있어요",
  );
});

test("처음 열 때 이미 끝났으면 진행 부품이 없다", async ({ page, request }) => {
  await seed(request, { requested_at: REQ, done_at: iso(120), result: "ok" });
  await open(page, WATER, 300);
  await expect(page.getByTestId("progress-chip")).toHaveCount(0);
});

test("15분을 다 읽어도 반영 중이면 「계산이 늦어지고 있어요. 잠시 뒤 다시 열어 보세요」", async ({
  page,
  request,
}) => {
  await seed(request, PENDING);
  await open(page, WATER, 10);
  await page.clock.runFor(901_000);
  await expect(chips(page)).toHaveAttribute("data-kind", "stalled");
  await expect(chips(page)).toContainText(
    "계산이 늦어지고 있어요. 잠시 뒤 다시 열어 보세요",
  );
});

test("내 농장 설정(휴대폰): 저장 바 자리에 작게, 읽어 주는 진행 표시는 하나", async ({
  page,
  request,
}, info) => {
  await seed(request, PENDING);
  await open(page, "/farm/settings", 70);
  await expect(chips(page)).toHaveCount(1);
  await expect(
    page.getByTestId("save-bar").getByTestId("progress-chip"),
  ).toBeVisible();
  await expect(statuses(page)).toHaveCount(1);
  await expect(
    page.locator('[data-testid="progress-time"]:visible'),
  ).toHaveText("· 1분 10초째");
  await shot(page, info, "settings-phone");
});

test("내 농장 설정(PC 1280): 결과 열에 가운데 크기, 저장 바에는 없다", async ({
  page,
  request,
}, info) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await seed(request, PENDING);
  await open(page, "/farm/settings", 200);
  await expect(chips(page)).toHaveCount(1);
  await expect(chips(page)).toHaveAttribute("data-size", "m");
  await expect(
    page
      .getByRole("complementary", { name: "설정 결과" })
      .getByTestId("progress-chip"),
  ).toBeVisible();
  await expect(statuses(page)).toHaveCount(1);
  await shot(page, info, "settings-pc");
});

test("움직임 줄이기: 모래 흐름 · 줄무늬가 멈추고 막대만", async ({
  page,
  request,
}) => {
  await seed(request, PENDING);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, WATER, 260);
  await expect(chips(page)).toHaveAttribute("data-kind", "late");
  const moving = await page
    .locator('[data-testid="progress-chip"] [class*="animate-"]')
    .evaluateAll(
      (els) =>
        els.filter((e) => getComputedStyle(e).animationName !== "none").length,
    );
  expect(moving).toBe(0);
});

for (const theme of ["light", "dark"] as const) {
  test(`${theme} · 글씨 150%: 작게가 넘치지 않는다 (캡처)`, async ({
    page,
    request,
  }, info) => {
    await seed(request, PENDING);
    await page.emulateMedia({ colorScheme: theme });
    await page.addInitScript(() => {
      localStorage.setItem(
        "cropmon-font-scale",
        JSON.stringify({ v: 1, step: "xxlarge", follow: false }),
      );
    });
    await open(page, WATER, 130);
    await expect(chips(page)).toHaveCount(1);
    await shot(page, info, `${theme}-150`);
  });
}
