import type { APIRequestContext, Page, TestInfo } from "@playwright/test";

import { calcToasts, recordToasts } from "./calc-watch";
import { e2eToday, expect, test } from "./fixtures";

// 내 농장 물 화면 (이슈 #221, 결정 0081) — 스위치 "켬" 서버(3101), 휴대폰 390. 가짜 Supabase 상태가 전역이라 serial.
// 농장 지점은 전주(146). 농장 표의 값은 공개 조건과 일부러 다르게 둔다(어느 쪽을 보였는지 알 수 있게).

test.describe.configure({ mode: "serial" });
test.use({ baseURL: "http://localhost:3101" });

const FAKE = "http://127.0.0.1:54321/__fake";

const add = (iso: string, n: number) =>
  new Date(Date.parse(iso) + n * 86_400_000).toISOString().slice(0, 10);
const ko = (iso: string) =>
  `${Number(iso.slice(5, 7))}월 ${Number(iso.slice(8))}일`;

const TODAY = e2eToday();
const YEAR = Number(TODAY.slice(0, 4));
const WATER = "/water?st=146&crop=apple";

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

/** 100일 전에 시작한 작기(확인함). */
const SEASON = {
  start_date: add(TODAY, -100),
  end_date: add(TODAY, 120),
  start_source: "default",
  start_confirmed_at: "2026-01-01T00:00:00Z",
};

const hoursAgo = (n: number) =>
  new Date(Date.now() - n * 3_600_000).toISOString();
const DONE = { requested_at: hoursAgo(3), done_at: hoursAgo(2), result: "ok" };
const PENDING = { ...DONE, requested_at: hoursAgo(1) };

const daily = (date: string, patch: object = {}) => ({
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
  ...patch,
});
const DAILY = [daily(add(TODAY, -2)), daily(add(TODAY, -1))];

const OUTLOOK = [0, 1, 2].map((lead) => ({
  target_date: add(TODAY, lead),
  lead_day: lead,
  etc_mm: 4,
  etc_err_mm: 0.5,
  rain_fcst_mm: 0,
  pop_pct: 10,
  rain_expected_mm: 0,
  dr_center_mm: 45 + lead * 15,
  dr_early_mm: 46 + lead * 15,
  dr_late_mm: 44 + lead * 15,
  status: lead < 2 ? "caution" : "need",
}));
const SUMMARY = {
  run_id: 1,
  horizon_days: 3,
  start_date: add(TODAY, -1),
  dr_start_mm: 41,
  status_start: "caution",
  need_center_in: 3,
  need_early_in: 3,
  need_late_in: 3,
  advice_net_mm: 25,
  advice_gross_mm: 26.3,
  etc_sum_mm: 12,
  etc_sum_err_mm: 1,
  rain_sum_mm: 0,
  rain_expected_sum_mm: 0,
};

const seed = (request: APIRequestContext, body: Record<string, unknown>) =>
  request.post(`${FAKE}/farm`, { data: body });
const seedFarm = (request: APIRequestContext, patch: object = {}) =>
  seed(request, {
    farm: FARM,
    season: SEASON,
    calc: DONE,
    daily: DAILY,
    outlook: OUTLOOK,
    summary: SUMMARY,
    logs: [],
    ...patch,
  });
const calls = async (request: APIRequestContext) =>
  (await (await request.get(`${FAKE}/farm`)).json()) as {
    startCalls: string[];
    confirmCalls: number;
  };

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

const region = (page: Page, name: string | RegExp) =>
  page.getByRole("region", { name, exact: typeof name === "string" });
const now = (page: Page) => region(page, "지금 토양 상태");
const outlook = (page: Page) => region(page, "앞으로 3일");
const meta = (page: Page) => region(page, "자료 정보");
const card = (page: Page) => page.getByTestId("consumption-card");
const note = (page: Page) => page.getByTestId("farm-water-note");
const bubble = (page: Page) => page.getByTestId("soil-bubble");
const confirmLine = (page: Page) => region(page, "올해 시작일 확인");
const chipDot = (page: Page) =>
  page.locator('header [data-testid="chip-dot"]:visible');
const season = (page: Page) => region(page, /작기 돌아보기/);

/** 내 농장 값 요청을 모은다. */
function watchFarmWater(page: Page) {
  const asked: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/auth/farm/water")) asked.push(r.url());
  });
  return asked;
}

/** 캡처: 알림이 사라진 뒤, 창 높이를 화면 전체로 늘려 아래 탭바가 본문을 가리지 않게 찍는다. */
async function shot(page: Page, info: TestInfo, name: string) {
  await expect(page.getByText("로그인했어요")).toHaveCount(0, {
    timeout: 10_000,
  });
  const over = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(over, `${name}: 가로 넘침`).toBeLessThanOrEqual(0);
  const size = page.viewportSize()!;
  const height = await page.evaluate(
    () => document.documentElement.scrollHeight,
  );
  await page.setViewportSize({ width: size.width, height });
  await page.screenshot({ path: info.outputPath(`water-${name}.png`) });
  await page.setViewportSize(size);
}

/** 큰 칸이 상자 밖으로 글자를 흘리지 않는지. */
async function termsFit(page: Page) {
  const spills = await page
    .getByTestId("consumption-term")
    .evaluateAll(
      (tiles) => tiles.filter((t) => t.scrollWidth > t.clientWidth + 1).length,
    );
  expect(spills, "계산 카드 칸 넘침").toBe(0);
}

test("내 농장 값: 농장 판정 · 계산 카드 · 내 농장 톤 · 갱신 시각", async ({
  page,
  request,
}, info) => {
  await seedFarm(request);
  await signIn(page, WATER);
  await expect(now(page)).toContainText("오늘은 관수 불필요");
  await expect(now(page)).toContainText("부족한 물 41톤 / 관수 시작점 65톤");
  await expect(note(page)).toHaveCount(0);
  await expect(confirmLine(page)).toHaveCount(0);
  await expect(page.getByRole("group", { name: "재배 방식" })).toHaveCount(0);

  await expect(card(page)).toContainText("어제 물 소비량 계산");
  await expect(card(page).getByTestId("consumption-term")).toHaveText([
    /작물 물 소비량\s*4\.9\s*톤/,
    /날씨 증발량 \(기준\)\s*4\.2\s*톤/,
    /작물 계수\s*1\.17/,
  ]);
  await expect(card(page)).not.toContainText("토양 건조 계수");
  await expect(outlook(page)).toContainText(
    "권장 관수량 1,000㎡당 25톤 (공급 26.3톤) · 내 농장 82.5톤",
  );
  await expect(outlook(page)).not.toContainText("단기예보 발표");
  await expect(season(page)).toContainText("월별 요약");
  await expect(meta(page)).toContainText("기상청 ASOS 전주(146)");
  await expect(meta(page)).toContainText(/갱신\s*\d+월 \d+일 \d{2}:\d{2}/);
  await expect(bubble(page)).toContainText(
    "토양은 사양토로 계산했어요. 농장/작기 설정에서 고른 흙이에요",
  );
  await expect(
    bubble(page).getByRole("link", { name: "농장/작기 설정" }),
  ).toHaveAttribute("href", "/farm/settings?from=%2Fwater");
  await termsFit(page);
  await shot(page, info, "mine-light-100");

  // 응답에 좌표 · 면적 · 주소 · 농장 번호가 없다
  const body = await (await page.request.get("/auth/farm/water")).text();
  expect(body).not.toMatch(/37\.9001|127\.7362|3300|천전|farm-1|farmId/);

  // 지난 날을 고르면 그날 값
  await page.getByRole("link", { name: "전날" }).click();
  await expect(card(page)).toContainText(
    `${ko(add(TODAY, -1))} 물 소비량 계산`,
  );
});

test("물 모자란 날: 토양 건조 계수 칸이 붙고 '오늘 관수 필요'", async ({
  page,
  request,
}, info) => {
  await seedFarm(request, {
    daily: [
      daily(add(TODAY, -1), {
        ks: 0.8,
        etc_adj_mm: 3.9,
        dr_mm: 72,
        status: "need",
      }),
    ],
    summary: {
      ...SUMMARY,
      dr_start_mm: 72,
      status_start: "need",
      need_center_in: 0,
    },
  });
  await signIn(page, WATER);
  await expect(now(page)).toContainText("오늘 관수 필요");
  await expect(card(page).getByTestId("consumption-term")).toHaveText([
    /작물 물 소비량\s*3\.9\s*톤/,
    /날씨 증발량 \(기준\)\s*4\.2\s*톤/,
    /작물 계수\s*1\.17/,
    /토양 건조 계수\s*0\.80/,
  ]);
  await expect(card(page)).toContainText("(1이면 부족 없음)");
  await termsFit(page);
  await shot(page, info, "short-light-100");
});

test("기본 조건 값: 처음 계산 중이면 한 줄 + 회색 점, 내 농장 톤은 없다", async ({
  page,
  request,
}, info) => {
  await seedFarm(request, {
    calc: { requested_at: hoursAgo(0), done_at: null, result: null },
    daily: [],
    summary: null,
    outlook: [],
  });
  await signIn(page, WATER);
  // 진행은 같은 줄의 진행 부품이 그린다 (#239) — 「보통 2~4분」 글은 없다
  await expect(note(page)).toContainText(
    "기본 조건 값이에요 · 내 농장 값을 계산하고 있어요",
  );
  await expect(note(page).getByTestId("progress-chip")).toHaveCount(1);
  await expect(page.getByText("보통 2~4분 걸려요")).toHaveCount(0);
  await expect(now(page)).toContainText("부족한 물");
  await expect(outlook(page)).not.toContainText("내 농장");
  await expect(meta(page)).toContainText("전주(146)");
  // 흙을 이미 골랐으므로 "고를 수 있어요"가 아니라 언제 반영되는지 말한다 (11/30 시연 버그)
  await expect(bubble(page)).toContainText(
    "지금은 기본 조건인 양토로 계산했어요. 고른 흙(사양토)은 내 농장 값이 계산되면 반영돼요",
  );
  await expect(chipDot(page)).toHaveClass(/bg-fill\/45/);
  await shot(page, info, "base-light-100");
});

test("기본 조건 값: 계산이 실패해도 오류 말은 하지 않는다", async ({
  page,
  request,
}) => {
  await seedFarm(request, { calc: { ...DONE, result: "failed" } });
  await signIn(page, WATER);
  await expect(note(page)).toContainText("기본 조건 값이에요");
  await expect(note(page)).not.toContainText(/실패|오류/);
  await expect(chipDot(page)).not.toHaveClass(/bg-fill\/45/);
});

test("계산 반영 중: 바뀌기 전 모양 + 오늘 기록 줄, 30초마다 다시 읽는다", async ({
  page,
  request,
}, info) => {
  await seedFarm(request, {
    calc: PENDING,
    logs: [
      { date: TODAY, volume_l: 3000 },
      { date: add(TODAY, -1), volume_l: 9000 },
    ],
  });
  await page.clock.install({ time: Date.now() });
  await recordToasts(page);
  const asked = watchFarmWater(page);
  await signIn(page, WATER);
  await expect(note(page)).toContainText("오늘 물 줬어요(3톤)");
  await expect(note(page).getByTestId("progress-chip")).toHaveAttribute(
    "data-kind",
    /running|late/, // 요청이 한 시간 전이라 늦어짐일 수 있다
  );
  await expect(now(page)).toContainText("부족한 물 41톤");
  await expect(outlook(page)).toContainText("내 농장 82.5톤");
  await expect(season(page)).toContainText("월별 요약");
  await expect(card(page)).toBeVisible();
  await expect(chipDot(page)).toHaveClass(/bg-fill\/45/);
  await shot(page, info, "reflecting-light-100");

  // 계산이 끝나면 다음 읽기에서 평소 화면이 되고, 더는 묻지 않는다
  await seed(request, { calc: DONE });
  const before = asked.length;
  await page.clock.runFor(31_000);
  // 끝나면 그 자리의 진행 부품이 한 번 「끝」으로 바뀐다 (#239)
  await expect(note(page).getByTestId("progress-chip")).toHaveAttribute(
    "data-kind",
    "done",
  );
  await expect(chipDot(page)).not.toHaveClass(/bg-fill\/45/);
  expect(asked.length).toBe(before + 1);
  await expect.poll(() => calcToasts(page)).toEqual(["새 값으로 바뀌었어요"]);
  await page.clock.runFor(120_000);
  expect(asked.length).toBe(before + 1);
  expect(await calcToasts(page)).toEqual(["새 값으로 바뀌었어요"]);
});

for (const { title, calc, daily: rows, toast } of [
  {
    title: "실패로 끝나면 다시 한다는 약속 없이 알린다",
    calc: { ...PENDING, done_at: hoursAgo(0), result: "failed" },
    daily: DAILY,
    toast: "계산하지 못했어요. 설정은 저장돼 있어요",
  },
  {
    title: "끝났는데 보일 농장 값이 없으면 '계산이 끝났어요'",
    calc: { ...PENDING, done_at: hoursAgo(0) },
    daily: [],
    toast: "계산이 끝났어요",
  },
]) {
  test(`반영 중 → ${title}`, async ({ page, request }) => {
    await seedFarm(request, { calc: PENDING, daily: [] });
    await page.clock.install({ time: Date.now() });
    await recordToasts(page);
    await signIn(page, WATER);
    await expect(note(page).getByTestId("progress-chip")).toHaveAttribute(
      "data-kind",
      /running|late/, // 요청이 한 시간 전이라 늦어짐일 수 있다
    );
    await seed(request, { calc, daily: rows });
    await page.clock.runFor(31_000);
    await expect.poll(() => calcToasts(page)).toEqual([toast]);
    await expect(page.getByTestId("progress-chip")).not.toHaveAttribute(
      "data-kind",
      "running",
    );
  });
}

test("처음 열 때 이미 끝났거나, 다른 화면에 갔다 온 뒤 끝나 있으면 알림이 없다", async ({
  page,
  request,
}) => {
  await seedFarm(request, { calc: PENDING });
  await recordToasts(page);
  await signIn(page, WATER);
  await expect(note(page).getByTestId("progress-chip")).toHaveCount(1);

  const menu = page.getByRole("navigation", { name: "메뉴", exact: true });
  await menu.getByRole("link", { name: "종합", exact: true }).click();
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  await seed(request, { calc: DONE });
  await menu.getByRole("link", { name: "물", exact: true }).click();
  await expect(card(page)).toBeVisible();
  await expect(note(page)).toHaveCount(0);
  expect(await calcToasts(page)).toEqual([]);

  await page.reload();
  await expect(card(page)).toBeVisible();
  expect(await calcToasts(page)).toEqual([]);
});

const FRESH = {
  ...SEASON,
  start_date: add(TODAY, -10),
  start_confirmed_at: null,
};

test("확인 줄 [맞아요]: DB 에 기록하고 알림 뒤 줄이 사라진다", async ({
  page,
  request,
}, info) => {
  await seedFarm(request, { season: FRESH });
  await signIn(page, WATER);
  await expect(confirmLine(page)).toContainText(
    `올해 싹 튼 날이 ${ko(FRESH.start_date)} 맞나요?`,
  );
  await expect(confirmLine(page).getByRole("button")).toHaveText([
    "맞아요",
    "다른 날이었어요",
  ]);
  await shot(page, info, "confirm-light-100");
  await confirmLine(page).getByRole("button", { name: "맞아요" }).click();
  await expect(page.getByText("확인했어요")).toBeVisible();
  await expect(confirmLine(page)).toHaveCount(0);
  expect((await calls(request)).confirmCalls).toBe(1);
  expect((await calls(request)).startCalls).toEqual([]);
});

test("확인 줄 [다른 날이었어요]: 올해만 · 오늘까지 → 저장 → 계산 반영 중", async ({
  page,
  request,
}, info) => {
  await seedFarm(request, { season: FRESH });
  await signIn(page, WATER);
  await confirmLine(page)
    .getByRole("button", { name: "다른 날이었어요" })
    .click();
  const sheet = page.getByRole("dialog", { name: "올해 작기 시작일" });
  const picked = add(TODAY, -3);
  const month = Number(picked.slice(5, 7));
  const day = Number(picked.slice(8));
  // 한 시트 (이슈 #235): 작기 시작 달에서 열리고, 고를 날의 달까지 [다음 달]
  let shown = Number(FRESH.start_date.slice(5, 7));
  while (shown !== month) {
    await sheet.getByRole("button", { name: "다음 달" }).click();
    shown = (shown % 12) + 1;
  }
  await expect(
    sheet.getByRole("button", { name: "올해만 이 날로" }),
  ).toHaveAttribute("aria-pressed", "true");
  // 내일은 고를 수 없다 (같은 달일 때 · 다음 달이면 그 달 단추가 막힌다)
  const tomorrow = add(TODAY, 1);
  if (tomorrow.slice(0, 7) === picked.slice(0, 7)) {
    await expect(
      sheet.getByRole("button", {
        name: ko(tomorrow),
        exact: true,
      }),
    ).toBeDisabled();
  }
  await sheet
    .getByRole("button", { name: `${month}월 ${day}일`, exact: true })
    .click();
  await shot(page, info, "confirm-sheet");
  await sheet
    .getByRole("button", { name: `${month}월 ${day}일로 고르기` })
    .click();

  await expect(now(page)).toContainText(
    `올해 시작일을 바꿨어요 · ${ko(picked)}`,
  );
  await expect(now(page)).toContainText("계산 반영 중");
  await expect(now(page)).toContainText("계산이 끝나면 판정이 다시 나와요");
  // 진행 부품은 판정 카드의 「계산 반영 중」 배지 자리에 하나 (#239)
  await expect(now(page).getByTestId("progress-chip")).toHaveCount(1);
  await expect(page.getByTestId("progress-chip")).toHaveCount(1);
  await expect(page.getByText("보통 2~4분 걸려요")).toHaveCount(0);
  await expect(card(page)).toHaveCount(0);
  await expect(confirmLine(page)).toHaveCount(0);
  await expect(chipDot(page)).toHaveClass(/bg-fill\/45/);
  expect((await calls(request)).startCalls).toEqual([picked]);
  await shot(page, info, "start-changed-light-100");
});

test("작기 전: 휴면기 카드 + 전망 없음, 돌아보기는 기본 조건 값 표시", async ({
  page,
  request,
}, info) => {
  await seedFarm(request, {
    season: {
      start_date: `${YEAR + 1}-04-01`,
      end_date: `${YEAR + 1}-11-11`,
      start_source: "default",
      start_confirmed_at: null,
    },
    daily: [],
    summary: null,
    outlook: [],
  });
  await signIn(page, WATER);
  await expect(now(page)).toContainText("지금은 휴면기예요");
  await expect(now(page)).toContainText("내년 4월 1일부터 다시 물을 계산해요");
  await expect(outlook(page)).toContainText("작기 전이라 전망이 없어요");
  await expect(note(page)).toHaveText(
    "기본 조건 값이에요 · 지난 작기의 내 농장 값은 아직 없어요",
  );
  await expect(season(page)).toBeVisible();
  await expect(card(page)).toHaveCount(0);
  await expect(confirmLine(page)).toHaveCount(0);
  await expect(meta(page)).toContainText("전주(146)");
  // 작기 전에는 "계산되면"이 아니라 작기 시작일에 반영된다고 말한다 (11/30 시연)
  await expect(bubble(page)).toContainText(
    "작기 전이라 기본 조건인 양토 값으로 보여 드려요. 고른 흙(사양토)은 4월 1일 작기가 시작되면 반영돼요",
  );
  await shot(page, info, "offseason-light-100");
});

test("해를 넘는 작기: 가로축 = 작기 · 두 해 제목 · 연도 줄 · 오늘 뒤 안내", async ({
  page,
  request,
}, info) => {
  // E2E_TODAY=2027-02-10 이면 2026-12-01 ~ 2027-06-08 그대로. 다른 날에도 늘 두 해에 걸치게 잡는다.
  const winter = TODAY <= `${YEAR}-06-08`;
  const start = winter ? `${YEAR - 1}-12-01` : add(TODAY, -70);
  const end = winter ? `${YEAR}-06-08` : `${YEAR + 1}-02-28`;
  await seedFarm(request, {
    season: { ...SEASON, start_date: start, end_date: end },
    daily: [daily(start), daily(add(TODAY, -1))],
  });
  await signIn(page, WATER);
  const years = [start.slice(0, 4), end.slice(0, 4)];
  await expect(season(page)).toContainText(
    `${years[0]}–${years[1]} 작기 돌아보기`,
  );
  await expect(season(page).getByTestId("season-year")).toHaveText(
    years.map((y) => `${y}년`),
  );
  const first = `${Number(start.slice(5, 7))}월`;
  // 달 글자는 서로 겹치지 않는다 (작기가 달 끝에 시작해도)
  const boxes = await season(page)
    .getByTestId("season-month")
    .evaluateAll((labels) =>
      labels.map((l) => {
        const r = l.getBoundingClientRect();
        return { left: r.left, right: r.right };
      }),
    );
  boxes.slice(1).forEach((box, i) => {
    expect(box.left).toBeGreaterThanOrEqual(boxes[i].right - 0.5);
  });
  // 월별 요약은 시작 달부터
  await expect(season(page).getByRole("row").nth(1)).toContainText(first);
  await expect(season(page)).toContainText("뒤는 아직 비어 있어요");
  // 고른 날 꼬리표는 축 이름 줄과 겹치지 않는다
  const name = (await page.getByTestId("season-axis-name").boundingBox())!;
  const tag = (await page.getByTestId("season-selected").boundingBox())!;
  expect(tag.y).toBeGreaterThanOrEqual(name.y + name.height - 0.5);
  await shot(page, info, "cross-year-light-100");
});

test("지역 보기 · 비회원은 내 농장 값을 묻지 않는다", async ({
  page,
  request,
  browser,
}) => {
  await seedFarm(request);
  const asked = watchFarmWater(page);
  await signIn(page, "/water?st=101&crop=apple");
  await expect(bubble(page)).toContainText(
    "내 농장을 보면 내 밭 흙의 종류로 계산해요",
  );
  await expect(
    bubble(page).getByRole("link", { name: "내 농장 보기" }),
  ).toHaveAttribute("href", WATER);
  await expect(card(page)).toHaveCount(0);
  await expect(page.getByRole("group", { name: "재배 방식" })).toBeVisible();
  expect(asked).toEqual([]);

  const guest = await (
    await browser.newContext({ baseURL: "http://localhost:3101" })
  ).newPage();
  const guestAsked = watchFarmWater(guest);
  await guest.goto(WATER);
  await guest.waitForLoadState("networkidle");
  await expect(guest.getByTestId("soil-bubble")).toContainText(
    "내 밭 토성은 회원이 되면 12종 중에서 고를 수 있어요",
  );
  await expect(guest.getByTestId("consumption-card")).toHaveCount(0);
  expect(guestAsked).toEqual([]);
  await guest.context().close();
});

test("미등록 회원은 지역 화면 그대로 + 농장 등록 권하기 문장", async ({
  page,
}) => {
  const asked = watchFarmWater(page);
  await signIn(page, "/water?st=101&crop=apple");
  await expect(bubble(page)).toContainText("내 농장을 등록하면");
  expect(asked).toEqual([]);
});

for (const theme of ["light", "dark"] as const) {
  for (const step of ["normal", "xxlarge"] as const) {
    if (theme === "light" && step === "normal") continue;
    const label = `${theme}-${step === "normal" ? 100 : 150}`;
    test(`${label}: 확인 줄 · 판정 · 계산 카드(모자란 날)가 가로로 넘치지 않는다 (캡처)`, async ({
      page,
      request,
    }, info) => {
      await seedFarm(request, {
        season: FRESH,
        daily: [daily(add(TODAY, -1), { ks: 0.8, etc_adj_mm: 3.9 })],
      });
      await page.emulateMedia({ colorScheme: theme });
      await page.addInitScript((size) => {
        localStorage.setItem(
          "cropmon-font-scale",
          JSON.stringify({ v: 1, step: size, follow: false }),
        );
      }, step);
      await signIn(page, WATER);
      await expect(card(page).getByTestId("consumption-term")).toHaveCount(4);
      await expect(confirmLine(page)).toBeVisible();
      await termsFit(page);
      if (step === "xxlarge") {
        // 칸 넷이 세로로 놓인다
        const tops = await card(page)
          .getByTestId("consumption-term")
          .evaluateAll((tiles) =>
            tiles.map((t) => Math.round(t.getBoundingClientRect().top)),
          );
        expect(new Set(tops).size).toBe(4);
      }
      await shot(page, info, `short-${label}`);
    });
  }
}
