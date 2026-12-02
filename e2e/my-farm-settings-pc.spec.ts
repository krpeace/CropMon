import type { APIRequestContext, Page, TestInfo } from "@playwright/test";

import { e2eToday, expect, test } from "./fixtures";

// 「농장/작기 설정」 PC 2열 × 2줄 격자 (이슈 #236 → #252, 결정 0083) — 스위치 "켬" 서버(3101). 1280 은 레일 + 격자, 1024 는 레일 없는 격자,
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
const card = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true });
const stages = (page: Page) => page.getByRole("group", { name: "단계 고르기" });
const stageCard = (page: Page) => page.getByTestId("kc-stage");
const CARDS = ["농장 정보", "흙과 뿌리", "올해 작기", "물 소비 달력"] as const;
const boxes = async (page: Page) => {
  const out = [];
  for (const name of CARDS) out.push((await card(page, name).boundingBox())!);
  const [farm, soil, season, calendar] = out;
  return { farm, soil, season, calendar };
};
/** 카드 넷과 그 안에 따로 스크롤되는 상자가 있으면 그 이름. */
const innerScrolls = (page: Page) =>
  page.evaluate((names) => {
    const found: string[] = [];
    for (const name of names) {
      const root = document.querySelector(`section[aria-label="${name}"]`)!;
      if (root.scrollHeight > root.clientHeight)
        found.push(`${name} ${root.scrollHeight}>${root.clientHeight}`);
      for (const el of [root, ...root.querySelectorAll("*")]) {
        if (/auto|scroll/.test(getComputedStyle(el).overflowY))
          found.push(`${name} <${el.tagName.toLowerCase()}>`);
      }
    }
    return found;
  }, CARDS);
const bar = (page: Page) => page.getByTestId("save-bar");
const pick = (page: Page, name: string) =>
  page.getByRole("button", { name: new RegExp(`^${name} 고르기`) });
/** 「펼침 선택」의 목록 (#253). */
const choices = (page: Page, name: string) =>
  page.getByRole("listbox", { name, exact: true });
/** 시작일 칸을 눌러 그 자리에서 펼치는 달력 (#253). */
const startPanel = (page: Page) => page.getByTestId("start-panel");
const startToggle = (page: Page) =>
  page.getByRole("button", { name: /^올해 (시작|심은 날) / });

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

test("1280 첫 화면: 레일 · 카드 넷, 탭 · 결과 열 없음, 카드는 한 번씩, hydration 경고 없음 (캡처)", async ({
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
  // 왼쪽 메뉴는 내 계정과 같은 줄 · 같은 순서, 지금 화면 표시, 아래 줄 없음 (이슈 #251)
  await expect(rail(page).getByRole("listitem")).toHaveText([
    /^알림/,
    /^농장\/작기 설정/,
    /^화면 구성/,
    /^글씨 크기/,
    /^다크 모드/,
    /^회원 정보/,
  ]);
  await expect(rail(page).locator('[aria-current="page"]')).toHaveText(
    "농장/작기 설정",
  );
  await expect(rail(page)).not.toContainText("밭과 흙");
  for (const name of ["화면 구성", "글씨 크기", "회원 정보"]) {
    await expect(rail(page).getByRole("link", { name })).toBeVisible();
  }
  await expect(page.getByRole("tablist")).toBeHidden();
  await expect(page.getByRole("complementary")).toHaveCount(0);
  for (const name of CARDS) {
    await expect(card(page, name)).toHaveCount(1);
    await expect(card(page, name)).toBeVisible();
  }
  await expect(page.getByTestId("kc-calendar")).toHaveCount(1);
  await expect(page.getByTestId("kc-notes")).toHaveCount(1);
  // PC 는 시작일 칸의 화살표가 그대로 (휴대폰만 뺌, #261)
  await expect(startToggle(page).locator("svg")).toBeVisible();
  // 「물을 가장 많이 쓰는 때」와 그 날짜는 처음 고른 중기 설명에 (#254)
  await expect(stageCard(page)).toContainText("물을 가장 많이 쓰는 때");
  await expect(stageCard(page)).toContainText(
    `${ko(CALC.mid_start)} ~ ${ko(add(CALC.late_start, -1))}`,
  );
  // 흙의 종류는 흙과 뿌리 한 곳에서만, 접는 단추 없음. 작기 시작일 줄 없음 (#252)
  await expect(pick(page, "흙의 종류")).toHaveCount(1);
  await expect(
    card(page, "흙과 뿌리").getByRole("button", { name: /^흙의 종류 고르기/ }),
  ).toBeVisible();
  await expect(
    card(page, "흙과 뿌리").getByRole("button", { name: /^흙과 뿌리/ }),
  ).toHaveCount(0);
  // 회원은 관수 면적(3,300㎡) 기준이 기본 — 130 mm × 3.3 = 429톤 (#271)
  await expect(page.getByTestId("bowl-taw")).toHaveText("429톤");
  await expect(card(page, "흙과 뿌리")).toContainText("25%");
  await expect(card(page, "흙과 뿌리")).toContainText("0.50");
  await expect(page.getByText(/올해 작기에서 바꿔요/)).toHaveCount(0);
  await expect(page.getByText("아직 저장 전")).toHaveCount(0);
  expect(warnings).toEqual([]);
  await shot(page, info, "1280");
  await shot(page, info, "1280-full", true);
});

for (const [width, height] of [
  [1280, 800],
  [1440, 900],
] as const) {
  test(`${width}: 2열 × 2줄 — 윗줄은 위 · 아래 끝, 아랫줄은 위 끝이 맞고 칸 안 스크롤이 없다`, async ({
    page,
    request,
  }) => {
    await seed(request);
    await page.setViewportSize({ width, height });
    await open(page);
    await expect(page.getByTestId("kc-notes")).toBeVisible();
    const { farm, soil, season, calendar } = await boxes(page);
    expect(Math.abs(farm.y - soil.y)).toBeLessThanOrEqual(2);
    expect(
      Math.abs(farm.y + farm.height - (soil.y + soil.height)),
    ).toBeLessThanOrEqual(2);
    expect(Math.abs(season.y - calendar.y)).toBeLessThanOrEqual(2);
    expect(season.y).toBeGreaterThan(farm.y + farm.height);
    expect(Math.abs(farm.x - season.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(soil.x - calendar.x)).toBeLessThanOrEqual(1);
    expect(soil.x).toBeGreaterThan(farm.x + farm.width);
    expect(Math.round(farm.width)).toBe(500);
    expect(Math.round(season.width)).toBe(500);
    expect(await innerScrolls(page)).toEqual([]);
  });

  test(`${width}×${height}: 물 소비 달력만 따라오고, 저장 전 미리보기로 가장 길어져도 저장 바 위에 다 보인다 (캡처)`, async ({
    page,
    request,
  }, info) => {
    await seed(request);
    await page.setViewportSize({ width, height });
    await open(page);
    // 가장 긴 모양: 시작일 · 단계 일수 · 재배 방식을 모두 바꾼다
    const next = add(START, 5);
    await startToggle(page).click();
    if (next.slice(5, 7) !== START.slice(5, 7)) {
      await card(page, "올해 작기")
        .getByRole("button", { name: "다음 달" })
        .click();
    }
    await card(page, "올해 작기")
      .getByRole("button", { name: ko(next), exact: true })
      .click();
    await page.getByRole("button", { name: "신초·유과기 하루 늘리기" }).click();
    await page.getByTestId("kc-box").click();
    await choices(page, "재배 방식").getByRole("option").nth(1).click();
    await expect(page.getByTestId("kc-chips")).toBeVisible();
    // 설명이 가장 긴 중기를 고른 채로 (#254)
    await stages(page).getByRole("button", { name: /^중기/ }).click();
    // 저장 전 다른 재배 방식이면 보정 줄은 「저장된 값」의 것이라고 말한다 (선은 새 방식의 표값)
    await expect(stageCard(page)).toContainText(
      "저장된 값: 표준 1.20 → 지역 보정 1.17",
    );

    // 아랫줄이 머리말에 닿고도 100px 더 내린다
    const top = await page.evaluate(
      () =>
        document.querySelector("header")!.getBoundingClientRect().height + 16,
    );
    const rowY = await card(page, "올해 작기").evaluate(
      (el) => el.getBoundingClientRect().top + window.scrollY,
    );
    await page.evaluate((y) => window.scrollTo(0, y), rowY - top + 100);
    await page.waitForTimeout(250);
    const { soil, season, calendar } = await boxes(page);
    expect(Math.abs(calendar.y - top)).toBeLessThanOrEqual(2);
    // 올해 작기 · 흙과 뿌리는 따라오지 않는다
    expect(season.y).toBeLessThan(calendar.y - 50);
    expect(soil.y + soil.height).toBeLessThan(calendar.y);
    const barTop = (await bar(page).boundingBox())!.y;
    expect(calendar.y + calendar.height).toBeLessThanOrEqual(barTop);
    // 맨 아래 출처 · 갱신 줄이 저장 바 위에 보인다 (#254 승인 확인)
    const source = (await card(page, "물 소비 달력")
      .getByText(/^FAO-56 · /)
      .boundingBox())!;
    expect(source.y + source.height).toBeLessThanOrEqual(barTop);
    expect(await innerScrolls(page)).toEqual([]);
    await shot(page, info, `sticky-${width}`);
  });
}

test("카드 제목 옆 「아직 저장 전」은 바꾼 카드에만, 저장 바 · 진행 부품은 하나", async ({
  page,
  request,
}) => {
  await seed(request);
  await open(page);
  const unsaved = (name: string) =>
    card(page, name).getByText("아직 저장 전", { exact: true });

  await page.getByRole("textbox", { name: "관수 면적" }).fill("4000");
  await expect(unsaved("농장 정보")).toBeVisible();
  await expect(unsaved("흙과 뿌리")).toHaveCount(0);
  await expect(unsaved("올해 작기")).toHaveCount(0);

  await pick(page, "흙의 종류").click();
  await choices(page, "흙의 종류")
    .getByRole("option", { name: /^사양토/ })
    .click();
  await expect(unsaved("흙과 뿌리")).toBeVisible();

  await page.getByRole("button", { name: "신초·유과기 하루 늘리기" }).click();
  await expect(unsaved("올해 작기")).toBeVisible();
  await expect(unsaved("물 소비 달력")).toHaveCount(0);
  await expect(bar(page)).toContainText("바뀐 곳 3");
  await expect(page.getByTestId("save-bar")).toHaveCount(1);

  await bar(page).getByRole("button", { name: "되돌리기" }).click();
  await expect(page.getByText("아직 저장 전")).toHaveCount(0);
});

test("계산 반영 중: 진행 부품은 저장 바 자리에 하나", async ({
  page,
  request,
}) => {
  await request.post(`${FAKE}/farm`, {
    data: {
      farm: FARM,
      season: SEASON,
      calc: { requested_at: "2026-08-12T00:00:00Z", done_at: null },
      water: null,
    },
  });
  await open(page);
  await expect(page.getByTestId("progress-chip")).toHaveCount(1);
  await expect(bar(page).getByTestId("progress-chip")).toBeVisible();
});

test("잠긴 미리보기: 로그인 권하기 카드는 격자 위에 한 장", async ({
  page,
}) => {
  await page.goto(`${SETTINGS}?st=101&crop=apple`);
  await expect(card(page, "물 소비 달력")).toBeVisible();
  const guest = page.getByRole("region", { name: "로그인 안내" });
  await expect(guest.filter({ visible: true })).toHaveCount(1);
  const { farm, soil } = await boxes(page);
  expect(Math.abs(farm.y - soil.y)).toBeLessThanOrEqual(2);
  await expect(pick(page, "흙의 종류")).toHaveCount(1);
  await expect(pick(page, "흙의 종류")).toBeDisabled();
});

test("등록 화면: 흙의 종류는 흙과 뿌리 한 곳(기본 양토), 윗줄 두 카드만", async ({
  page,
}, info) => {
  await open(page);
  await expect(
    page.getByRole("heading", { level: 1, name: "농장 등록" }),
  ).toBeVisible();
  await expect(pick(page, "흙의 종류")).toHaveCount(1);
  await expect(
    card(page, "흙과 뿌리").getByRole("button", {
      name: "흙의 종류 고르기: 양토",
    }),
  ).toBeVisible();
  await expect(card(page, "올해 작기")).toHaveCount(0);
  const farm = (await card(page, "농장 정보").boundingBox())!;
  const soil = (await card(page, "흙과 뿌리").boundingBox())!;
  expect(Math.abs(farm.y - soil.y)).toBeLessThanOrEqual(2);
  expect(
    Math.abs(farm.y + farm.height - (soil.y + soil.height)),
  ).toBeLessThanOrEqual(2);
  await shot(page, info, "register", true);
});

test("시작일은 칸을 눌러 펼친 달력에서 바로 고르고, 저장 바 「바뀐 곳」, [되돌리기] 는 저장된 값으로", async ({
  page,
  request,
}, info) => {
  await seed(request);
  await open(page);
  await expect(
    bar(page).getByRole("button", { name: "되돌리기" }),
  ).toBeDisabled();
  const season = card(page, "올해 작기");
  const next = add(START, 5);
  await expect(startPanel(page)).toHaveCount(0);
  await startToggle(page).click();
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
  await shot(page, info, "dirty");

  await bar(page).getByRole("button", { name: "되돌리기" }).click();
  await expect(bar(page)).toContainText("바꾼 것이 없어요");
  await expect(page.getByTestId("start-headline")).toHaveText(
    `올해 시작 ${ko(START)}`,
  );
  await expect(startPanel(page)).toHaveCount(0);
  await expect(bar(page).getByRole("button", { name: "저장" })).toBeDisabled();
  expect((await fake(request)).writes).toEqual([]);
});

test("두 묶음을 고치고 저장 한 번: 밭 · 흙 → 올해 작기, 화면에 머문다", async ({
  page,
  request,
}) => {
  await seed(request);
  await open(page);
  await pick(page, "흙의 종류").click();
  await choices(page, "흙의 종류")
    .getByRole("option", { name: /^사양토/ })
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
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("펼쳐 길어져도 줄 맞춤 · 달력 sticky 는 그대로, 마지막 줄은 저장 바에 가리지 않는다 (캡처)", async ({
  page,
  request,
}, info) => {
  await seed(request);
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page);
  const barY = async () => (await bar(page).boundingBox())!.y;
  const bottom = async (name: string) => {
    const b = (await choices(page, name).boundingBox())!;
    return b.y + b.height;
  };
  // 화면 아래쪽 칸을 펼치면 목록 끝까지 보이게 스크롤한다
  await pick(page, "관수 방법").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect
    .poll(async () => (await bottom("관수 방법")) <= (await barY()))
    .toBe(true);

  await pick(page, "흙의 종류").click();
  await expect(page.getByRole("listbox")).toHaveCount(1);
  const heights = await choices(page, "흙의 종류")
    .getByRole("option")
    .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
  expect(Math.min(...heights)).toBeGreaterThanOrEqual(44);
  const { farm, soil, season, calendar } = await boxes(page);
  expect(Math.abs(farm.y - soil.y)).toBeLessThanOrEqual(2);
  expect(
    Math.abs(farm.y + farm.height - (soil.y + soil.height)),
  ).toBeLessThanOrEqual(2);
  expect(Math.abs(season.y - calendar.y)).toBeLessThanOrEqual(2);
  expect(await innerScrolls(page)).toEqual([]);
  await page.keyboard.press("End");
  const last = choices(page, "흙의 종류").getByRole("option").last();
  await expect(last).toBeFocused();
  await expect
    .poll(async () => {
      const b = (await last.boundingBox())!;
      return b.y + b.height <= (await barY());
    })
    .toBe(true);
  await shot(page, info, "inline-soil");
});

test("다섯 칸 · 시작일을 창 없이 그 자리에서, 한 번에 하나 — 저장하면 달력이 닫힌다", async ({
  page,
  request,
}, info) => {
  await seed(request);
  await open(page);
  for (const name of ["작목 · 작형", "관수 방법", "흙의 종류", "뿌리 깊이"]) {
    await pick(page, name).click();
    await expect(page.getByRole("listbox")).toHaveCount(1);
    await expect(choices(page, name)).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  await page.getByTestId("kc-box").click();
  await expect(page.getByRole("listbox")).toHaveCount(1);
  await expect(choices(page, "재배 방식")).toBeVisible();
  await startToggle(page).click();
  await expect(page.getByRole("listbox")).toHaveCount(0);
  const next = add(START, 5);
  if (next.slice(5, 7) !== START.slice(5, 7)) {
    await startPanel(page).getByRole("button", { name: "다음 달" }).click();
  }
  await startPanel(page)
    .getByRole("button", { name: ko(next), exact: true })
    .click();
  await expect(startPanel(page)).toBeVisible();
  await expect(page.getByTestId("kc-calendar")).toHaveAttribute(
    "data-preview",
    "true",
  );
  await shot(page, info, "inline-start", true);
  await bar(page).getByRole("button", { name: "저장" }).click();
  await expect(page.getByTestId("toast")).toHaveText("저장했어요");
  await expect(startPanel(page)).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("1024: 레일 없이 입력 + 결과 2단 (캡처)", async ({
  page,
  request,
}, info) => {
  await seed(request);
  await page.setViewportSize({ width: 1024, height: 800 });
  await open(page);
  await expect(rail(page)).toBeHidden();
  await expect(card(page, "물 소비 달력")).toBeVisible();
  await expect(page.getByRole("tablist")).toBeHidden();
  const { farm, soil, season, calendar } = await boxes(page);
  expect(Math.abs(farm.y - soil.y)).toBeLessThanOrEqual(2);
  expect(Math.abs(season.y - calendar.y)).toBeLessThanOrEqual(2);
  expect(await innerScrolls(page)).toEqual([]);
  await shot(page, info, "1024");
});

for (const [theme, step, percent] of [
  ["light", "xlarge", 130],
  ["light", "xxlarge", 150],
  ["dark", "xxlarge", 150],
] as const) {
  test(`${theme} · 글씨 ${percent}: 2단을 접고 1단 + 탭, 넘침 없음 (캡처)`, async ({
    page,
    request,
  }, info) => {
    await seed(request);
    await page.emulateMedia({ colorScheme: theme });
    await page.addInitScript((s) => {
      localStorage.setItem(
        "cropmon-font-scale",
        JSON.stringify({ v: 1, step: s, follow: false }),
      );
    }, step);
    await open(page);
    await expect(page.getByRole("tablist")).toBeVisible();
    await expect(card(page, "흙과 뿌리")).toBeVisible();
    // 1단: 농장 정보 아래에 흙과 뿌리
    const farm = (await card(page, "농장 정보").boundingBox())!;
    const soil = (await card(page, "흙과 뿌리").boundingBox())!;
    expect(soil.y).toBeGreaterThanOrEqual(farm.y + farm.height);
    await expect(pick(page, "흙의 종류")).toHaveCount(1);
    await shot(page, info, `${theme}-${percent}-field`, true);
    await expect(page.getByTestId("kc-calendar")).toHaveCount(1);
    await page.getByRole("tab", { name: /^올해 작기/ }).click();
    await expect(page.getByTestId("kc-calendar")).toBeVisible();
    await shot(page, info, `${theme}-${percent}`);
  });
}

test("다크 1280 (캡처)", async ({ page, request }, info) => {
  await seed(request);
  await page.emulateMedia({ colorScheme: "dark" });
  await open(page);
  await expect(card(page, "물 소비 달력")).toBeVisible();
  await shot(page, info, "dark-1280");
  await shot(page, info, "dark-1280-full", true);
});

/** 그래프의 강조 구간 상자와 고른 선이 같은 가로 자리인지. */
const zoneAndLine = (page: Page) =>
  page.evaluate(() => {
    const zone = document.querySelector('[data-testid="kc-zone"]')!;
    const line = document.querySelector(
      '[data-testid="kc-segment"][data-selected="true"]',
    )!;
    const xs = [...line.getAttribute("d")!.matchAll(/[ML]([\d.]+) /g)].map(
      (m) => Number(m[1]),
    );
    const x = Number(zone.getAttribute("x"));
    return {
      from: zone.getAttribute("data-from"),
      to: zone.getAttribute("data-to"),
      left: Math.abs(x - xs[0]),
      right: Math.abs(x + Number(zone.getAttribute("width")) - xs[1]),
      points: line.getAttribute("data-points"),
    };
  });

test("단계를 누르면 그 구간 강조 · 설명이 바뀐다: 단추 · ‹ › · 왼쪽 단계 일수 줄, 숫자는 DB 꼭짓점 글자, 일수는 왼쪽과 같다 (캡처)", async ({
  page,
  request,
}, info) => {
  // DB 꼭짓점 날짜가 계약대로(시작 + 30 · 60 · 90 · 45일)인 자료
  const aligned = {
    ...CALC,
    dev_start: add(START, 30),
    mid_start: add(START, 90),
    late_start: add(START, 180),
  };
  await request.post(`${FAKE}/farm`, {
    data: {
      farm: FARM,
      season: SEASON,
      calc: aligned,
      water: { taw_mm: 130, raw_mm: 65 },
    },
  });
  await open(page);
  const button = (fao: string) =>
    stages(page).getByRole("button", { name: new RegExp(`^${fao} ·`) });
  const prev = stageCard(page).getByRole("button", { name: "앞 단계" });
  const next = stageCard(page).getByRole("button", { name: "다음 단계" });
  const bounds = [0, 30, 90, 180].map((d) => add(START, d));
  const NAMES = ["발아·개화기", "신초·유과기", "과실 비대기", "성숙·수확기"];
  const check = async (i: number, kc: string, note: string) => {
    const fao = ["초기", "발육기", "중기", "후기"][i];
    await expect(button(fao)).toHaveAttribute("aria-pressed", "true");
    await expect(
      stages(page).locator('button[aria-pressed="true"]'),
    ).toHaveCount(1);
    await expect(stageCard(page)).toContainText(`${fao} · ${NAMES[i]}`);
    await expect(stageCard(page)).toContainText(`물 계수 ${kc}`);
    await expect(stageCard(page)).toContainText(note);
    await expect(page.getByTestId("kc-cap")).toHaveText(kc);
    // 강조 구간 = 그 단계의 날짜 경계, 고른 선과 같은 자리
    const z = await zoneAndLine(page);
    expect(z.from).toBe(bounds[i]);
    expect(z.to).toBe(i < 3 ? bounds[i + 1] : END);
    expect(z.left).toBeLessThan(0.01);
    expect(z.right).toBeLessThan(0.01);
    // 설명의 일수 = 왼쪽 「단계 일수」 줄의 숫자
    const row = card(page, "올해 작기").getByRole("listitem").nth(i);
    const days = (await row.locator("b.tabular-nums").innerText()).trim();
    await expect(stageCard(page)).toContainText(`· ${days}`);
    await expect(
      row.getByRole("button", { name: /단계 보기$/ }),
    ).toHaveAttribute("aria-pressed", "true");
  };

  await check(2, "1.17", "잎이 다 자라서 같은 날씨에도 물을 가장 많이 써요");
  await expect(stageCard(page)).toContainText("물을 가장 많이 쓰는 때");
  await expect(stageCard(page)).toContainText(
    "표준 1.20 → 지역 보정 1.17 · 표준보다 물 소모를 적게 보정",
  );
  // 읽어 주기는 이름 · 기간만 짧게
  const live = stageCard(page).locator('[aria-live="polite"]');
  await expect(live).toHaveText([
    /중기 · 과실 비대기/,
    `${ko(add(START, 90))} ~ ${ko(add(START, 179))} · 90일`,
  ]);

  await button("발육기").click();
  await check(1, "0.43 → 1.17", "잎과 가지가 자라면서");
  await expect(stageCard(page)).not.toContainText("물을 가장 많이 쓰는 때");
  await expect(stageCard(page)).not.toContainText("지역 보정");

  await prev.click();
  await check(0, "0.43", "싹이 트고 잎이 아직 적어서");
  await expect(prev).toBeDisabled();
  await next.click();
  await next.click();
  await next.click();
  await check(3, "1.17 → 0.94", "거둘 때가 가까워지면서");
  await expect(next).toBeDisabled();
  await shot(page, info, "stage-late");

  await page.getByRole("button", { name: "발아·개화기 단계 보기" }).click();
  await check(0, "0.43", "싹이 트고");

  // 일수를 바꾸면 그 단계가 골라지고, 저장 전 미리보기에서도 일수가 왼쪽과 같다
  await page.getByRole("button", { name: "성숙·수확기 하루 늘리기" }).click();
  await expect(button("후기")).toHaveAttribute("aria-pressed", "true");
  await expect(stageCard(page)).toContainText("· 46일");
  await expect(
    card(page, "올해 작기").getByRole("listitem").nth(3),
  ).toContainText("46일");
  await page.getByRole("button", { name: "신초·유과기 하루 늘리기" }).click();
  await expect(stageCard(page)).toContainText("· 61일");
  await expect(stageCard(page)).toContainText(
    `${ko(add(START, 30))} ~ ${ko(add(START, 90))}`,
  );
});

test("작물 공통 농장 · 10,000평: 저장된 흙에서도 그릇 숫자, 사토로 바꾸면 「지금 저장된 양토(…)보다 …톤 적어요」, 내 밭 전체는 정수 · 평 (캡처, #271)", async ({
  page,
  request,
}, info) => {
  await request.post(`${FAKE}/farm`, {
    data: {
      farm: {
        ...FARM,
        crop_id: "common",
        season_type_id: null,
        irrigated_area_m2: 33057.85,
        area_input_unit: "pyeong",
      },
      season: null,
      calc: null,
      water: null,
    },
  });
  await open(page);
  const bowl = card(page, "흙과 뿌리");
  // 65 mm × 33,057.85㎡ ÷ 1,000 = 2,148.8톤 — 이름에 내 밭 10,000평 (#271)
  await expect(page.getByTestId("bowl-taw")).toHaveText("2,148.8톤");
  await expect(bowl).toContainText("토양수분 최대 저장량 (내 밭 10,000평)");
  await expect(bowl).not.toContainText("물 양은");
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, info, "bowl-common-table");
  await pick(page, "흙의 종류").click();
  await choices(page, "흙의 종류")
    .getByRole("option", { name: /^사양토/ })
    .click();
  await expect(page.getByTestId("bowl-saved")).toHaveText(
    "지금 저장된 양토(2,148.8톤)보다 991.7톤 적어요",
  );
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, info, "bowl-common-compare");
});

test("툴팁 자리(#274): 문구가 비어 있는 동안 농장/작기 설정에는 ⓘ 가 없고, 시험용 문구를 채우면 여덟 자리에 나타난다", async ({
  page,
  request,
}) => {
  await seed(request);
  await open(page);
  const tips = page.getByRole("button", { name: /설명$/ });
  await expect(
    page.getByRole("button", { name: /^흙의 종류 고르기/ }),
  ).toBeVisible();
  await expect(tips).toHaveCount(0);

  const KEYS = [
    "soilType",
    "rootDepth",
    "fieldCapacity",
    "wiltingPoint",
    "irrigationEfficiency",
    "station",
    "irrigatedArea",
    "season",
  ];
  await page.addInitScript((keys) => {
    const copy: Record<string, { text: string }> = {};
    for (const k of keys) copy[k] = { text: `시험용 ${k}` };
    (window as unknown as Record<string, unknown>).__cropmonHelpCopy = copy;
  }, KEYS);
  await page.reload();
  await page.waitForLoadState("networkidle");
  for (const name of [
    "흙의 종류",
    "뿌리 깊이",
    "최대 수분 보유량(포장용수량)",
    "건조 한계선(위조점)",
    "관수 효율",
    "관측 지점",
    "관수 면적",
    "올해 작기",
  ]) {
    await expect(
      page.getByRole("button", { name: `${name} 설명` }),
      name,
    ).toBeVisible();
  }
  await expect(tips).toHaveCount(KEYS.length);
  // 눌러 열면 말풍선, 달력 카드 · 줄 맞춤 · 가로 넘침은 그대로
  await page.getByRole("button", { name: "뿌리 깊이 설명" }).click();
  await expect(page.getByRole("tooltip")).toHaveText("시험용 rootDepth");
  const over = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(over).toBeLessThanOrEqual(0);
});
