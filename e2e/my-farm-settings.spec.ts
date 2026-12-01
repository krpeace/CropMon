import type { APIRequestContext, Page, TestInfo } from "@playwright/test";

import { e2eToday, expect, test } from "./fixtures";

// 「내 농장 설정」 한 화면 (이슈 #235, 결정 0083) — 스위치 "켬" 서버(3101), 휴대폰 390.
// 탭 둘(밭 · 흙 / 올해 작기) · 저장 바 하나 · 저장 한 번에 /auth/farm → /auth/farm/crop. 가짜 상태가 전역이라 serial.

test.describe.configure({ mode: "serial" });
test.use({ baseURL: "http://localhost:3101" });

const FAKE = "http://127.0.0.1:54321/__fake";
const FROM = "/water?st=101&crop=apple";
const SETTINGS = `/farm/settings?from=${encodeURIComponent(FROM)}`;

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

type Fake = {
  writes: { method: string; body: Record<string, unknown> }[];
  startCalls: string[];
};
const fake = async (request: APIRequestContext) =>
  (await request.get(`${FAKE}/farm`)).json() as Promise<Fake>;
const seed = (
  request: APIRequestContext,
  patch: Record<string, unknown> = {},
) =>
  request.post(`${FAKE}/farm`, {
    data: { farm: FARM, season: SEASON, calc: CALC, ...patch },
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

const tab = (page: Page, name: "농장" | "올해 작기") =>
  page.getByRole("tab", { name: new RegExp(`^${name}`) });
const bar = (page: Page) => page.getByTestId("save-bar");
const saveButton = (page: Page, name = "저장") =>
  bar(page).getByRole("button", { name, exact: true });
const sheet = (page: Page, name: string) =>
  page.getByRole("dialog", { name, exact: true });
const pick = (page: Page, name: string) =>
  page.getByRole("button", { name: new RegExp(`^${name} 고르기`) });

async function shot(page: Page, info: TestInfo, name: string) {
  const over = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(over, `${name}: 가로 넘침`).toBeLessThanOrEqual(0);
  await page.screenshot({
    path: info.outputPath(`my-farm-${name}.png`),
    fullPage: true,
  });
}

test("한 화면: 제목 · 탭 둘(기본 농장) · 저장 바, 바꾼 것이 없으면 저장이 흐리다", async ({
  page,
  request,
}, info) => {
  await seed(request);
  await open(page);
  await expect(
    page.getByRole("heading", { level: 1, name: "농장/작기 설정" }),
  ).toBeVisible();
  // 휴대폰 위 바: 뒤로 + 「농장/작기 설정」, 벨 · 내 계정은 그대로 (이슈 #251)
  await expect(page.getByTestId("context-title")).toHaveText("농장/작기 설정");
  await expect(
    page.locator("header").getByRole("button", { name: "뒤로" }),
  ).toBeVisible();
  await expect(page.locator('[data-bell="mobile"] > a')).toBeVisible();
  await expect(
    page.locator("header").getByRole("button", { name: "내 계정" }),
  ).toBeVisible();
  await expect(page.getByText("내 농장 설정")).toHaveCount(0);
  await expect(tab(page, "농장")).toHaveAttribute("aria-selected", "true");
  await expect(tab(page, "올해 작기")).toHaveAttribute(
    "aria-selected",
    "false",
  );
  await expect(bar(page)).toContainText("바꾼 것이 없어요");
  await expect(saveButton(page)).toBeDisabled();
  await shot(page, info, "field");
  await tab(page, "올해 작기").click();
  await expect(page.getByTestId("kc-calendar")).toBeVisible();
  await expect(page.getByTestId("peak-window")).toHaveText(
    `물을 가장 많이 쓰는 때 ${ko(CALC.mid_start)} ~ ${ko(add(CALC.late_start, -1))}`,
  );
  // 작물 설정 맨 위 「작목 · 작형은 농장 설정에서 바꿔요 ›」 줄은 없다
  await expect(page.getByText(/작목·작형은 농장 설정에서 바꿔요/)).toHaveCount(
    0,
  );
  await shot(page, info, "season");
});

test("두 탭을 오가며 고치고 저장 한 번: 밭 · 흙 → 올해 작기 순서, 저장 뒤 화면에 머문다", async ({
  page,
  request,
}, info) => {
  await seed(request);
  await open(page);
  await pick(page, "흙의 종류").first().click();
  await sheet(page, "흙의 종류")
    .getByRole("button", { name: /^사양토/ })
    .click();
  await expect(tab(page, "농장").getByTestId("tab-dot")).toBeVisible();
  await expect(bar(page)).toContainText("바뀐 곳 1 · 흙의 종류");

  await tab(page, "올해 작기").click();
  await page.getByRole("button", { name: "신초·유과기 하루 늘리기" }).click();
  await expect(tab(page, "올해 작기").getByTestId("tab-dot")).toBeVisible();
  await expect(bar(page)).toContainText("바뀐 곳 2 · 흙의 종류, 단계 일수");
  await shot(page, info, "dirty-both");

  await saveButton(page).click();
  await expect(page.getByTestId("toast")).toHaveText("저장했어요");
  expect(new URL(page.url()).pathname).toBe("/farm/settings");
  expect((await fake(request)).writes).toEqual([
    { method: "PATCH", body: { soil_code: "sandy_loam", soil_source: "user" } },
    {
      method: "PATCH",
      body: { l_ini_d: 30, l_dev_d: 61, l_mid_d: 90, l_late_d: 45 },
    },
  ]);
  await expect(bar(page)).not.toContainText("바뀐 곳");
});

test("작목을 바꾸면 올해 작기에서 고친 값을 지웠다고 한 번 알리고, 그 탭은 잠그며 저장은 밭 · 흙만", async ({
  page,
  request,
}, info) => {
  await seed(request);
  await open(page);
  await tab(page, "올해 작기").click();
  await page.getByRole("button", { name: "신초·유과기 하루 늘리기" }).click();
  await expect(bar(page)).toContainText("바뀐 곳 1 · 단계 일수");

  await tab(page, "농장").click();
  await pick(page, "작목 · 작형").click();
  await sheet(page, "작목 · 작형")
    .getByRole("button", { name: "고랭지배추" })
    .click();
  await expect(page.getByTestId("toast")).toHaveText(
    "올해 작기에서 고친 값은 작목을 바꿔서 지웠어요",
  );
  await expect(bar(page)).toContainText("바뀐 곳 1 · 작목 · 작형");

  await tab(page, "올해 작기").click();
  await expect(
    page.getByText(
      "작목을 바꿨어요. 저장하면 새 작형의 올해 작기를 맞출 수 있어요",
    ),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /하루 늘리기$/ })).toHaveCount(
    0,
  );
  await shot(page, info, "season-locked");

  await saveButton(page).click();
  await expect(page.getByTestId("toast")).toHaveText("저장했어요");
  const { writes } = await fake(request);
  expect(writes.map((w) => w.method)).toEqual(["PATCH"]);
  expect(writes[0].body).toMatchObject({
    crop_id: "kimchi_cabbage",
    season_type_id: "kimchi_cabbage-summer",
  });
});

test("올해 작기 저장만 실패하면 밭 · 흙은 저장했다고 알리고 올해 작기 값은 남긴다", async ({
  page,
  request,
}, info) => {
  await seed(request, {
    startError: { code: "22023", message: "season would already be over" },
  });
  await open(page);
  await pick(page, "관수 방법").click();
  await sheet(page, "관수 방법")
    .getByRole("button", { name: /^스프링클러/ })
    .click();
  await tab(page, "올해 작기").click();
  await page.getByRole("button", { name: /^올해 시작 / }).click();
  const s = sheet(page, "올해 작기 시작일");
  const next = add(START, 5);
  if (next.slice(5, 7) !== START.slice(5, 7)) {
    await s.getByRole("button", { name: "다음 달" }).click();
  }
  await s.getByRole("button", { name: ko(next), exact: true }).click();
  await s.getByRole("button", { name: `${ko(next)}로 고르기` }).click();
  await expect(bar(page)).toContainText("바뀐 곳 2 · 관수 방법, 시작일");

  await saveButton(page).click();
  await expect(page.getByTestId("toast")).toHaveText(
    "농장 정보는 저장했어요. 올해 작기는 저장하지 못했어요",
  );
  await expect(
    page.getByText(
      "올해 시작일은 바꾸지 못했어요: 이 날로 하면 작기가 이미 끝나요",
    ),
  ).toBeVisible();
  await expect(bar(page)).toContainText("바뀐 곳 1 · 시작일");
  expect((await fake(request)).writes.map((w) => w.method)).toEqual([
    "PATCH",
    "RPC",
  ]);
  await shot(page, info, "second-failed");
});

test("옛 /farm/crop 은 「올해 작기」 탭으로 넘어간다 (돌아갈 곳 그대로)", async ({
  page,
  request,
}) => {
  await seed(request);
  await open(page, `/farm/crop?from=${encodeURIComponent(FROM)}`);
  await expect(page).toHaveURL(/\/farm\/settings\?.*tab=season/);
  expect(new URL(page.url()).searchParams.get("from")).toBe(FROM);
  await expect(tab(page, "올해 작기")).toHaveAttribute("aria-selected", "true");
});

test("내 계정 시트 7줄: 알림 · 농장/작기 설정 · 화면 구성 · 글씨 크기 · 다크 모드 / 회원 정보 / 로그아웃", async ({
  page,
  request,
}, info) => {
  await seed(request);
  await open(page, FROM);
  await page.locator("header").getByRole("button", { name: "내 계정" }).click();
  const s = sheet(page, "내 계정");
  await expect(s.getByRole("listitem")).toHaveText([
    /^알림/,
    /^농장\/작기 설정/,
    /^화면 구성/,
    /^글씨 크기/,
    /^다크 모드/,
    /^회원 정보/,
  ]);
  await expect(s.getByRole("button", { name: "로그아웃" })).toBeVisible();
  await expect(s).not.toContainText("밭 · 흙");
  for (const name of ["농장 설정", "작물 설정", "알림 설정", "내 농장 설정"]) {
    await expect(s.getByText(name, { exact: true })).toHaveCount(0);
  }
  await page.screenshot({ path: info.outputPath("my-farm-account-sheet.png") });
  await s.getByRole("link", { name: /^농장\/작기 설정/ }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "농장/작기 설정" }),
  ).toBeVisible();
});

test("비회원: 두 탭 모두 잠긴 미리보기 · 로그인 권하기, 저장 바 없음", async ({
  page,
}, info) => {
  await page.goto("/farm/settings?st=101&crop=apple");
  await expect(page.getByRole("region", { name: "로그인 안내" })).toBeVisible();
  await expect(pick(page, "흙의 종류").first()).toBeDisabled();
  await expect(bar(page)).toHaveCount(0);
  await tab(page, "올해 작기").click();
  await expect(page.getByTestId("kc-box")).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "발아·개화기 하루 늘리기" }),
  ).toBeDisabled();
  await shot(page, info, "guest");
});

test("미등록: 탭 없이 밭 · 흙만, 저장 바 단추는 「농장 등록」", async ({
  page,
}) => {
  await open(page);
  await expect(page.getByRole("tab")).toHaveCount(0);
  await expect(saveButton(page, "농장 등록")).toBeDisabled();
});

test("작물 공통 농장: 올해 작기 탭은 작기 없이 계산한다는 한 줄", async ({
  page,
  request,
}) => {
  await seed(request, {
    farm: { ...FARM, crop_id: "common", season_type_id: null },
  });
  await open(page, `${SETTINGS}&tab=season`);
  await expect(
    page.getByText("작물 공통 농장은 작기 없이 1년 내내 계산해요"),
  ).toBeVisible();
});

for (const theme of ["light", "dark"] as const) {
  for (const step of ["normal", "xxlarge"] as const) {
    const name = `${theme}-${step === "normal" ? 100 : 150}`;
    test(`${name}: 두 탭 · 저장 바 · 시작일 시트가 넘치지 않는다 (캡처)`, async ({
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
      await open(page, `${SETTINGS}&tab=season`);
      await page
        .getByRole("button", { name: "신초·유과기 하루 늘리기" })
        .click();
      await shot(page, info, `matrix-${name}`);
      await page.getByRole("button", { name: /^올해 시작 / }).click();
      const s = sheet(page, "올해 작기 시작일");
      const fits = await s.evaluate((el) =>
        [el, ...el.querySelectorAll("div")]
          .filter((d) => getComputedStyle(d).overflowY === "auto")
          .every((d) => d.scrollHeight <= d.clientHeight + 1),
      );
      expect(fits, "시작일 시트가 스크롤 없이 한 화면").toBe(true);
      await page.screenshot({
        path: info.outputPath(`my-farm-start-sheet-${name}.png`),
      });
    });
  }
}
