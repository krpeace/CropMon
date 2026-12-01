import type { APIRequestContext, Page, TestInfo } from "@playwright/test";

import { e2eToday, expect, test } from "./fixtures";

// 저장 전 물 소비 달력 미리보기 (이슈 #237, 결정 0084) — 스위치 "켬" 서버(3101), 휴대폰 390.
// 같은 꼭짓점 값을 새 날짜 경계에 다시 그린다(값을 만들지 않음). 흐림 없음 · 이전 모양 점선 · 바꿈 칩. 가짜 상태가 전역이라 serial.

test.describe.configure({ mode: "serial" });
test.use({ baseURL: "http://localhost:3101" });

const FAKE = "http://127.0.0.1:54321/__fake";
const SEASON_TAB = "/farm/settings?tab=season";

const add = (iso: string, n: number) =>
  new Date(Date.parse(iso) + n * 86_400_000).toISOString().slice(0, 10);
const ko = (iso: string) =>
  `${Number(iso.slice(5, 7))}월 ${Number(iso.slice(8))}일`;

const TODAY = e2eToday();
const START = add(TODAY, -100);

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
/** 30 · 60 · 90 · 45 (사과 기본) 그대로의 DB 꼭짓점 — 미리보기 날짜와 바로 비교할 수 있게. */
const calcFor = (start: string) => ({
  requested_at: "2026-08-12T00:00:00Z",
  done_at: "2026-08-12T17:40:00Z",
  result: "ok",
  kc_ini: 0.4321,
  kc_mid_adj: 1.1717,
  kc_end_adj: 0.9393,
  kc_mid_final: true,
  kc_end_final: true,
  dev_start: add(start, 30),
  mid_start: add(start, 90),
  late_start: add(start, 180),
  season_end: add(start, 224),
  curve_farm_season_id: "season-1",
});

type Fake = { writes: { method: string; body: Record<string, unknown> }[] };
const fake = async (request: APIRequestContext) =>
  (await request.get(`${FAKE}/farm`)).json() as Promise<Fake>;
const seed = (
  request: APIRequestContext,
  start = START,
  patch: Record<string, unknown> = {},
) =>
  request.post(`${FAKE}/farm`, {
    data: {
      farm: FARM,
      season: {
        start_date: start,
        end_date: add(start, 224),
        start_source: "default",
      },
      calc: calcFor(start),
      ...patch,
    },
  });

test.beforeEach(async ({ request }) => {
  await request.post(`${FAKE}/reset`);
  await request.post(`${FAKE}/scenario`, { data: { sameUser: true } });
});

async function open(page: Page) {
  await page.goto(
    `/auth/login?provider=kakao&next=${encodeURIComponent(SEASON_TAB)}`,
  );
  await page.waitForLoadState("networkidle");
}

const calendar = (page: Page) => page.getByTestId("kc-calendar");
const notes = (page: Page) => page.getByTestId("kc-notes");
const slash = (iso: string) =>
  `${Number(iso.slice(5, 7))}/${Number(iso.slice(8))}`;
const points = (page: Page) =>
  page
    .getByTestId("kc-segment")
    .evaluateAll((els) => els.map((e) => e.getAttribute("data-points")));
const line = (s: string) => [
  `${s}:0.4321 ${add(s, 30)}:0.4321`,
  `${add(s, 30)}:0.4321 ${add(s, 90)}:1.1717`,
  `${add(s, 90)}:1.1717 ${add(s, 180)}:1.1717`,
  `${add(s, 180)}:1.1717 ${add(s, 224)}:0.9393`,
];

async function pickStart(page: Page, iso: string) {
  await page.getByRole("button", { name: /^올해 시작 / }).click();
  const s = page.getByTestId("start-panel");
  const back = s.getByRole("button", { name: "앞 달" });
  while (await back.isEnabled()) await back.click();
  for (let m = 1; m < Number(iso.slice(5, 7)); m += 1) {
    await s.getByRole("button", { name: "다음 달" }).click();
  }
  await s.getByRole("button", { name: ko(iso), exact: true }).click();
}

async function shot(page: Page, info: TestInfo, name: string) {
  const over = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(over, `${name}: 가로 넘침`).toBeLessThanOrEqual(0);
  await page.screenshot({ path: info.outputPath(`kc-preview-${name}.png`) });
}

test("시작일을 바꾸면 같은 꼭짓점이 새 날짜로 옮겨 가고, 흐리지 않으며 이전 모양은 점선 (캡처)", async ({
  page,
  request,
}, info) => {
  await seed(request);
  await open(page);
  await expect(calendar(page)).toHaveAttribute("data-preview", "false");
  await expect(page.getByTestId("kc-ghost")).toHaveCount(0);
  await expect.poll(() => points(page)).toEqual(line(START));

  const next = add(START, 9);
  await pickStart(page, next);
  await expect.poll(() => points(page)).toEqual(line(next));
  await expect(calendar(page)).toHaveAttribute("data-preview", "true");
  await expect(page.getByTestId("kc-ghost")).toHaveCount(1);
  await expect(page.getByTestId("kc-preview-chip")).toHaveText(
    "저장 전 미리보기",
  );
  // v0.4.7 의 흐림 · 덮개는 없다
  await expect(page.getByText("저장하면 다시 그려요")).toHaveCount(0);
  expect(
    await calendar(page).evaluate((el) => getComputedStyle(el).opacity),
  ).toBe("1");
  await expect(notes(page)).toContainText("지금 고른 값 (미리보기)");
  await expect(notes(page)).toContainText("저장된 값 (바꾸기 전)");
  await expect(page.getByTestId("kc-chips")).toHaveText(["시작 9일 늦춤"]);
  // 처음 고른 중기 — 설명 기간도 미리보기 경계로 (#254)
  await expect(page.getByTestId("kc-stage-line")).toContainText(
    `${slash(add(next, 90))} ~ ${slash(add(next, 179))}`,
  );
  await shot(page, info, "start");
});

test("단계 일수 ±: 그 경계만 옮기고, 칩 「신초·유과기 +2일」", async ({
  page,
  request,
}) => {
  await seed(request);
  await open(page);
  const more = page.getByRole("button", { name: "신초·유과기 하루 늘리기" });
  await more.click();
  await more.click();
  await expect
    .poll(() => points(page))
    .toEqual([
      `${START}:0.4321 ${add(START, 30)}:0.4321`,
      `${add(START, 30)}:0.4321 ${add(START, 92)}:1.1717`,
      `${add(START, 92)}:1.1717 ${add(START, 182)}:1.1717`,
      `${add(START, 182)}:1.1717 ${add(START, 226)}:0.9393`,
    ]);
  await expect(page.getByTestId("kc-chips")).toHaveText(["신초·유과기 +2일"]);
});

test("재배 방식을 바꾸면 그 방식의 표값으로 그리고 표준값이라고 말한다", async ({
  page,
  request,
}, info) => {
  await seed(request);
  await open(page);
  // 옮겨 그리는 동안에도 꼭짓점 칸의 글자는 처음부터 끝 값(표값 0.95) — 사이 값 숫자를 보이지 않는다.
  // 고르기 전에 브라우저 안에서 칸 글자의 바뀜을 모두 모은다 (기다리는 사이 값을 놓치지 않게)
  await page.getByTestId("kc-cap").evaluate((el) => {
    const w = window as unknown as { __peak: string[] };
    w.__peak = [];
    new MutationObserver(() => w.__peak.push(el.textContent ?? "")).observe(
      el,
      { characterData: true, childList: true, subtree: true },
    );
  });
  await page.getByTestId("kc-box").click();
  await page
    .getByRole("listbox", { name: "재배 방식", exact: true })
    .getByRole("option", { name: /^청경 재배, 서리 지역/ })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.waitForTimeout(800);
  const seen = await page.evaluate(
    () => (window as unknown as { __peak: string[] }).__peak,
  );
  expect(seen.length).toBeGreaterThan(0);
  expect(new Set(seen)).toEqual(new Set(["0.95"]));
  await expect(page.getByTestId("kc-cap")).toHaveText("0.95");
  await expect
    .poll(() => points(page))
    .toEqual([
      `${START}:0.45 ${add(START, 30)}:0.45`,
      `${add(START, 30)}:0.45 ${add(START, 90)}:0.95`,
      `${add(START, 90)}:0.95 ${add(START, 180)}:0.95`,
      `${add(START, 180)}:0.95 ${add(START, 224)}:0.7`,
    ]);
  await expect(notes(page)).toContainText(
    "미리보기는 표준값으로 먼저 그려요. 저장하면",
  );
  await expect(page.getByTestId("kc-chips")).toHaveText([
    "청경 재배, 서리 지역",
  ]);
  await shot(page, info, "kc");
});

test("미리보기 중 저장하면 점선 · 칩이 남지 않고 저장된 값(곡선 칸이 비면 표값)으로 바뀐다", async ({
  page,
  request,
}) => {
  await seed(request);
  await open(page);
  await page.getByRole("button", { name: "신초·유과기 하루 늘리기" }).click();
  await expect(page.getByTestId("kc-ghost")).toHaveCount(1);
  // 저장 뒤의 DB: 다시 계산 요청이 찍혀 곡선 칸은 아직 비어 있다(반영 중)
  await seed(request, START, {
    calc: {
      ...calcFor(START),
      requested_at: "2026-08-13T00:00:00Z",
      kc_ini: null,
      kc_mid_adj: null,
      kc_end_adj: null,
      curve_farm_season_id: null,
    },
  });
  await page
    .getByTestId("save-bar")
    .getByRole("button", { name: "저장", exact: true })
    .click();
  await expect(page.getByTestId("toast")).toHaveText("저장했어요");
  await expect(calendar(page)).toHaveAttribute("data-preview", "false");
  await expect(page.getByTestId("kc-ghost")).toHaveCount(0);
  await expect(page.getByTestId("kc-preview-chip")).toHaveCount(0);
  await expect(page.getByTestId("kc-chips")).toHaveCount(0);
  // 표값(초생 재배, 서리 지역 0.5 / 1.2 / 0.95)을 저장된 일수(30 · 61 · 90 · 45)에
  await expect
    .poll(() => points(page))
    .toEqual([
      `${START}:0.5 ${add(START, 30)}:0.5`,
      `${add(START, 30)}:0.5 ${add(START, 91)}:1.2`,
      `${add(START, 91)}:1.2 ${add(START, 181)}:1.2`,
      `${add(START, 181)}:1.2 ${add(START, 225)}:0.95`,
    ]);
  expect((await fake(request)).writes.map((w) => w.method)).toEqual(["PATCH"]);
});

test("움직임 줄이기: 옮겨 그리지 않고 바로 새 모양", async ({
  page,
  request,
}) => {
  await seed(request);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  await page.getByRole("button", { name: "과실 비대기 하루 늘리기" }).click();
  // 한두 화면 그림 뒤 바로 끝 모양 (평소에는 0.56초 동안 사이 날짜가 보인다)
  await page.waitForTimeout(80);
  expect((await points(page))[3]).toBe(
    `${add(START, 181)}:1.1717 ${add(START, 225)}:0.9393`,
  );
});

test("작기가 3/15 ~ 12/15 안이면 가로축을 그 해 달력에 고정 (4월 ~ 12월 눈금)", async ({
  page,
  request,
}) => {
  // 아직 끝나지 않은(오늘 뒤에 끝나는) 4/1 작기 — 지난 작기는 지금 작기 줄이 아니다
  const year = Number(TODAY.slice(0, 4)) + (TODAY.slice(5) > "03-31" ? 1 : 0);
  await seed(request, `${year}-04-01`);
  await open(page);
  await expect(calendar(page)).toHaveAttribute("data-axis", "fixed");
  const months = await calendar(page)
    .locator("span")
    .evaluateAll((els) =>
      els.map((e) => e.textContent ?? "").filter((t) => /^\d+월$/.test(t)),
    );
  expect(months[0]).toBe("4월");
  expect(months.at(-1)).toBe("12월");
  expect(months).not.toContain("3월");
  // 해를 넘는 작기는 지금 규칙(작기 길이)
  await seed(request);
  await page.reload();
  await expect(calendar(page)).toHaveAttribute("data-axis", "season");
});

for (const theme of ["light", "dark"] as const) {
  test(`${theme} · 글씨 150%: 미리보기 칩 · 점선 · 바꿈 칩이 넘치지 않는다 (캡처)`, async ({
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
    await page.getByRole("button", { name: "신초·유과기 하루 늘리기" }).click();
    await expect(page.getByTestId("kc-preview-chip")).toBeVisible();
    await shot(page, info, `${theme}-150`);
  });
}
