import type { APIRequestContext, Page, TestInfo } from "@playwright/test";

import { calcToasts, recordToasts, watchCalc } from "./calc-watch";
import { e2eToday, expect, test } from "./fixtures";

// 작물 설정 (이슈 #219, 결정 0079) → 「내 농장 설정」의 「올해 작기」 탭 (이슈 #235, 결정 0083).
// 옛 주소 /farm/crop 으로 열어 넘김까지 함께 본다. 스위치 "켬" 서버(3101), 휴대폰 390. 가짜 Supabase 상태가 전역이라 serial.

test.describe.configure({ mode: "serial" });
test.use({ baseURL: "http://localhost:3101" });

const FAKE = "http://127.0.0.1:54321/__fake";
const FROM = "/water?st=101&crop=apple";
const CROP = `/farm/crop?from=${encodeURIComponent(FROM)}`;

const add = (iso: string, n: number) =>
  new Date(Date.parse(iso) + n * 86_400_000).toISOString().slice(0, 10);
const ko = (iso: string) =>
  `${Number(iso.slice(5, 7))}월 ${Number(iso.slice(8))}일`;

/** 오늘이 중기 안이 되게 오늘 100일 전에 시작한 사과 작기. */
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
/** DB 꼭짓점 — 표값과 다른 드문 숫자라 화면이 새 값을 만들면 드러난다. */
const CURVE = {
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
    data: { farm: FARM, season: SEASON, calc: CURVE, ...patch },
  });

test.beforeEach(async ({ request }) => {
  await request.post(`${FAKE}/reset`);
  await request.post(`${FAKE}/scenario`, { data: { sameUser: true } });
});

async function open(page: Page, next = CROP) {
  await page.goto(
    `/auth/login?provider=kakao&next=${encodeURIComponent(next)}`,
  );
  await page.waitForLoadState("networkidle");
}

const calendar = (page: Page) => page.getByTestId("kc-calendar");
/** 범례 · 말풍선 · 출처 (그래프는 탭 아래에 붙고, 이 글들은 아래 칸에 있다 — #235). */
const notes = (page: Page) => page.getByTestId("kc-notes");
/** 한 시트(#235)에서 날짜 고르기: 1월까지 거슬러 간 뒤 그 달까지 넘긴다. */
async function pickDate(s: ReturnType<Page["getByRole"]>, iso: string) {
  const back = s.getByRole("button", { name: "앞 달" });
  while (await back.isEnabled()) await back.click();
  for (let m = 1; m < Number(iso.slice(5, 7)); m += 1) {
    await s.getByRole("button", { name: "다음 달" }).click();
  }
  await s.getByRole("button", { name: ko(iso), exact: true }).click();
}
/** 「펼침 선택」의 목록 (#253). */
const choices = (page: Page, name: string) =>
  page.getByRole("listbox", { name, exact: true });
/** 시작일 칸을 눌러 그 자리에서 펼치는 달력 (#253). */
const startPanel = (page: Page) => page.getByTestId("start-panel");
const startToggle = (page: Page) =>
  page.getByRole("button", { name: /^올해 (시작|심은 날) / });
const saveButton = (page: Page) =>
  page.getByRole("button", { name: "저장", exact: true });
const segments = (page: Page) =>
  page.getByTestId("kc-segment").evaluateAll((els) =>
    els.map((e) => ({
      points: e.getAttribute("data-points"),
      dashed: e.getAttribute("data-dashed"),
    })),
  );

async function shot(page: Page, info: TestInfo, name: string) {
  const over = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(over, `${name}: 가로 넘침`).toBeLessThanOrEqual(0);
  await page.screenshot({
    path: info.outputPath(`crop-${name}.png`),
    fullPage: true,
  });
}

test("사과 · 작기 중 · 꼭짓점 있음: 선 · 말풍선 숫자가 DB 값 그대로, 잠정 구간은 점선, 오늘 표시", async ({
  page,
  request,
}, info) => {
  await seed(request);
  await open(page);
  await expect(
    page.getByRole("heading", { level: 1, name: "농장/작기 설정" }),
  ).toBeVisible();
  expect(await segments(page)).toEqual([
    {
      points: `${START}:0.4321 ${CURVE.dev_start}:0.4321`,
      dashed: "false",
    },
    {
      points: `${CURVE.dev_start}:0.4321 ${CURVE.mid_start}:1.1717`,
      dashed: "false",
    },
    {
      points: `${CURVE.mid_start}:1.1717 ${CURVE.late_start}:1.1717`,
      dashed: "false",
    },
    { points: `${CURVE.late_start}:1.1717 ${END}:0.9393`, dashed: "true" },
  ]);
  await expect(page.getByTestId("kc-peak")).toHaveText("1.17");
  await expect(page.getByTestId("kc-today")).toBeVisible();
  await expect(page.getByTestId("kc-other")).toHaveCount(3);
  await expect(notes(page)).toContainText("최대 물 요구기 · 과실 비대기");
  await expect(notes(page)).toContainText("표준 1.20 → 지역 보정 1.17");
  await expect(notes(page)).toContainText("표준보다 물 소모를 적게 보정");
  await expect(notes(page)).toContainText(
    "아직 그 시기가 오지 않아 표준 날씨로 맞춘 값이에요",
  );
  await expect(notes(page)).toContainText(
    "FAO-56 · 춘천(101) 기상 보정 · 8/13 02:40 갱신",
  );
  await expect(page.getByTestId("season-line")).toContainText("지금 작기");
  await expect(page.getByTestId("season-line")).toContainText("작기 중");
  await expect(saveButton(page)).toBeDisabled();
  await shot(page, info, "apple");
});

test("꼭짓점이 없거나 계산 반영 중이면 표값 + '지역 보정값은 계산 뒤에 보여요', 말풍선 없음", async ({
  page,
  request,
}, info) => {
  for (const calc of [
    null,
    { ...CURVE, requested_at: "2026-08-13T00:00:00Z" },
  ]) {
    await seed(request, { calc });
    await open(page);
    await expect(notes(page)).toContainText("지역 보정값은 계산 뒤에 보여요");
    // 걸리는 시간은 반영 중일 때만 (이슈 #230)
    await expect(notes(page).getByText(/보통 2~4분 걸려요/)).toHaveCount(
      calc ? 1 : 0,
    );
    await expect(notes(page)).not.toContainText("지역 보정 1.");
    await expect(notes(page)).toContainText("FAO-56 표준값");
    await expect(page.getByTestId("kc-peak")).toHaveText("1.20");
    expect((await segments(page))[0].points).toBe(
      `${START}:0.5 ${add(START, 30)}:0.5`,
    );
  }
  await shot(page, info, "no-vertex");
});

test("시작일 달력: 접어 둠 → 칸을 누르면 그 자리에서 펼침 → 날을 눌러도 열려 있고 바로 반영 → 저장하면 닫힘, 저장 전 표시와 관수 기록 경고", async ({
  page,
  request,
}, info) => {
  await seed(request, { logs: [add(START, 2), add(START, 50)] });
  await open(page);
  await expect(startPanel(page)).toHaveCount(0);
  await expect(startToggle(page)).toHaveAttribute("aria-expanded", "false");
  await expect(startToggle(page)).toContainText("바꾸기");
  await expect(page.getByText(/올해 실제 .*로 바꾸기/)).toHaveCount(0);
  await startToggle(page).click();
  await expect(startToggle(page)).toHaveAttribute("aria-expanded", "true");
  await expect(startToggle(page)).toContainText("접기");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const s = startPanel(page);
  await expect(s).toContainText(
    "사과는 싹 튼 날부터 작기를 세요 · 매년 기본 4월 1일",
  );
  // 지금 작기 시작일이 골라진 채 그 달로 열린다
  await expect(
    s.getByRole("button", { name: ko(START), exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  // 지금 줄 시작 5일 뒤를 고른다 — 누르면 바로 반영하고 달력은 열려 있다
  const next = add(START, 5);
  await pickDate(s, next);
  await expect(s).toBeVisible();
  await expect(
    s.getByRole("button", { name: "올해만 이 날로" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(s).toContainText("내년에는 다시 4월 1일로 시작해요");
  await s.getByRole("button", { name: "매년 이 날로" }).click();
  await expect(s).toContainText("내년부터도 이 날로 시작해요");
  await s.getByRole("button", { name: "올해만 이 날로" }).click();
  await shot(page, info, "start-open");
  // 칸을 다시 누르면 접힌다. 고른 날은 남는다
  await startToggle(page).click();
  await expect(s).toHaveCount(0);
  await startToggle(page).click();
  await expect(
    s.getByRole("button", { name: ko(next), exact: true }),
  ).toHaveAttribute("aria-pressed", "true");

  await expect(page.getByTestId("start-headline")).toHaveText(
    `올해 시작 ${ko(next)}`,
  );
  await expect(page.getByText("아직 저장 전")).toBeVisible();
  await expect(page.getByText("올해만 바꿈 · 매년 기본 4월 1일")).toBeVisible();
  await expect(page.getByTestId("season-line")).toContainText(
    "저장하면 이렇게 돼요",
  );
  await expect(
    page.getByText("작기 밖이 되는 관수 기록 1건은 계산에서 빠져요"),
  ).toBeVisible();
  // 저장 전에도 그래프를 흐리지 않고 미리보기로 옮겨 그린다 (#237)
  await expect(calendar(page)).toHaveAttribute("data-preview", "true");
  await shot(page, info, "start-pending");

  await saveButton(page).click();
  // 저장 뒤 작물 설정에 남는다 (11/30 시연 버그: 물 화면으로 넘어가던 것)
  await expect(page.getByText("저장했어요")).toBeVisible();
  await expect(startPanel(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/farm\/settings\?.*tab=season/);
  const f = await fake(request);
  expect(f.writes.map((w) => w.method)).toEqual(["RPC"]);
  expect(f.startCalls).toEqual([`${START.slice(0, 4)}-${next.slice(5)}`]);
});

test("재배 방식 + 일수 + 매년 시작일: farms 한 번, 그래프는 저장 전 미리보기", async ({
  page,
  request,
}, info) => {
  await seed(request);
  await open(page);
  await page.getByTestId("kc-box").click();
  const s = choices(page, "재배 방식");
  await expect(s.getByRole("option")).toHaveCount(4);
  await expect(s).toContainText("청경재배(맨땅) · 봄 서리 지역");
  await shot(page, info, "kc-open");
  await s.getByRole("option", { name: /^청경 재배, 서리 지역/ }).click();
  // 흐림 대신 저장 전 미리보기 (#237)
  await expect(calendar(page)).toHaveAttribute("data-preview", "true");
  await expect(page.getByText("저장하면 다시 그려요")).toHaveCount(0);
  await expect(page.getByTestId("kc-row")).toContainText("바꿈");

  await page.getByRole("button", { name: "신초·유과기 하루 늘리기" }).click();
  const section = page.getByRole("region", { name: "올해 작기" });
  await expect(section).toContainText("61일");
  await expect(section).toContainText(
    `작기 끝 ${ko(add(START, 225))} · 모두 226일`,
  );

  await startToggle(page).click();
  const start = startPanel(page);
  await pickDate(start, `${START.slice(0, 4)}-04-10`);
  await start.getByRole("button", { name: "매년 이 날로" }).click();
  await shot(page, info, "changed");

  await saveButton(page).click();
  await expect(page.getByText("저장했어요")).toBeVisible();
  await expect(page).toHaveURL(/\/farm\/settings\?.*tab=season/);
  // 저장 뒤 다시 고치면 저장 단추를 또 누를 수 있다 (11/30 시연 버그: 두 번째 저장이 안 눌리던 것)
  await page.getByRole("button", { name: "과실 비대기 하루 늘리기" }).click();
  await expect(saveButton(page)).toBeEnabled();
  expect((await fake(request)).writes).toEqual([
    {
      method: "PATCH",
      body: {
        kc_set_id: "apple-k1",
        l_ini_d: 30,
        l_dev_d: 61,
        l_mid_d: 90,
        l_late_d: 45,
        season_start_mmdd: "04-10",
        season_start_source: "user",
      },
    },
  ]);
});

test("올해만이 거절되면 화면에 머물고, 앞의 저장은 남았다고 알려 준다 (순서: farms → 함수)", async ({
  page,
  request,
}, info) => {
  await seed(request, {
    startError: { code: "22023", message: "season would already be over" },
  });
  await open(page);
  await page.getByRole("button", { name: "신초·유과기 하루 줄이기" }).click();
  await startToggle(page).click();
  const s = startPanel(page);
  await pickDate(s, `${START.slice(0, 4)}-01-05`);
  await saveButton(page).click();
  await expect(
    page.getByText(
      "다른 설정은 저장했어요. 올해 시작일은 바꾸지 못했어요: 이 날로 하면 작기가 이미 끝나요",
      { exact: true },
    ),
  ).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/farm/settings");
  expect((await fake(request)).writes.map((w) => w.method)).toEqual([
    "PATCH",
    "RPC",
  ]);
  // 저장에 실패하면 달력은 열어 둔다
  await expect(startPanel(page)).toBeVisible();
  await shot(page, info, "start-error");
});

test("일수 끝에 닿으면 버튼이 흐려지고, '기본값으로'가 되돌린다", async ({
  page,
  request,
}) => {
  await seed(request, {
    farm: { ...FARM, l_ini_d: 5, l_dev_d: 60, l_mid_d: 90, l_late_d: 45 },
  });
  await open(page);
  await expect(
    page.getByRole("button", { name: "발아·개화기 하루 줄이기" }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "발아·개화기 하루 늘리기" }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "기본값으로" }).click();
  await expect(page.getByRole("region", { name: "올해 작기" })).toContainText(
    "모두 225일",
  );
});

test("고랭지배추: 단계 일수는 못 고치고, 재배 방식이 하나라 '바꾸기'와 비교 선이 없다", async ({
  page,
  request,
}, info) => {
  const start = add(TODAY, -20);
  await seed(request, {
    farm: {
      ...FARM,
      crop_id: "kimchi_cabbage",
      season_type_id: "kimchi_cabbage-summer",
      season_start_mmdd: "07-01",
    },
    season: {
      start_date: start,
      end_date: add(start, 59),
      start_source: "default",
    },
    calc: null,
  });
  await open(page);
  await expect(page.getByTestId("start-headline")).toHaveText(
    `올해 심은 날 ${ko(start)}`,
  );
  await expect(page.getByText("정식일 · 매년 기본")).toBeVisible();
  await startToggle(page).click();
  await expect(startPanel(page)).toContainText(
    "심은 날(정식일)부터 작기를 세요",
  );
  await startToggle(page).click();
  await expect(page.getByRole("button", { name: /하루/ })).toHaveCount(0);
  await expect(
    page.getByText("배추 단계 일수는 실측으로 다듬는 중이에요"),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /^재배 방식 고르기/ }),
  ).toHaveCount(0);
  await expect(page.getByTestId("kc-box")).toBeDisabled();
  await expect(page.getByTestId("kc-other")).toHaveCount(0);
  await shot(page, info, "cabbage");
});

test("미등록 회원 · 작물 공통 농장", async ({ page, request }, info) => {
  // 미등록은 「올해 작기」 탭 없이 농장 등록 화면 (#235)
  await open(page);
  await expect(
    page.getByRole("heading", { level: 1, name: "농장 등록" }),
  ).toBeVisible();
  await expect(page.getByRole("tab")).toHaveCount(0);
  await shot(page, info, "unregistered");
  await seed(request, {
    farm: { ...FARM, crop_id: "common", season_type_id: null },
  });
  await page.reload();
  await expect(
    page.getByText("작물 공통 농장은 작기 없이 1년 내내 계산해요"),
  ).toBeVisible();
});

test("비회원: 잠긴 미리보기 — 로그인으로 보내지 않고 칸은 못 누르며 저장은 401", async ({
  page,
  request,
}, info) => {
  await page.goto("/farm/crop?st=101&crop=apple");
  await expect(page.getByRole("region", { name: "로그인 안내" })).toContainText(
    "지금 보이는 값은 춘천 · 사과 기본값이에요",
  );
  await expect(page.getByTestId("start-headline")).toHaveText(
    "올해 시작 4월 1일",
  );
  await expect(page.getByTestId("kc-box")).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "발아·개화기 하루 늘리기" }),
  ).toBeDisabled();
  await expect(saveButton(page)).toHaveCount(0);
  await shot(page, info, "guest");
  const res = await request.post("http://localhost:3101/auth/farm/crop", {
    data: { kcSetId: null, stageDays: null, start: null },
  });
  expect(res.status()).toBe(401);
  expect((await fake(request)).writes).toEqual([]);
});

test("농장 탭에는 작기 시작일 줄이 없고, 「올해 작기」 탭에서 본다 (#252)", async ({
  page,
  request,
}) => {
  await seed(request);
  await open(page, "/farm/settings");
  await expect(page.getByText(/올해 작기에서 바꿔요/)).toHaveCount(0);
  await page.getByRole("tab", { name: /^올해 작기/ }).click();
  await expect(page.getByTestId("start-headline")).toBeVisible();
});

for (const theme of ["light", "dark"] as const) {
  for (const step of ["normal", "xxlarge"] as const) {
    const name = `${theme}-${step === "normal" ? 100 : 150}`;
    test(`${name}: 화면이 가로로 넘치지 않고, 달력을 펼쳐도 위 작은 그래프가 보인다 (캡처)`, async ({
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
      await shot(page, info, `matrix-${name}`);
      await startToggle(page).click();
      const s = startPanel(page);
      // 31일까지 있는 달 (날 칸이 가장 많다)
      await pickDate(s, `${START.slice(0, 4)}-01-31`);
      await expect(
        page.getByRole("region", { name: "물 소비 달력" }),
      ).toBeInViewport({ ratio: 0.9 });
      // 달력 안에 따로 스크롤되는 상자가 없다
      expect(
        await s.evaluate((el) =>
          [el, ...el.querySelectorAll("*")].some((d) =>
            /auto|scroll/.test(getComputedStyle(d).overflowY),
          ),
        ),
      ).toBe(false);
      await shot(page, info, `matrix-start-${name}`);
    });
  }
}

const REQUESTED = { ...CURVE, requested_at: "2026-08-13T00:00:00Z" };
const FINISHED = { ...REQUESTED, done_at: "2026-08-13T00:03:00Z" };
const BLANK = {
  kc_ini: null,
  kc_mid_adj: null,
  kc_end_adj: null,
  curve_farm_season_id: null,
};

test("반영 중 → 끝남: 새로 고침 없이 보정값 그래프 + 알림 한 번, 저장 전에 고르던 값은 남는다", async ({
  page,
  request,
}, info) => {
  await seed(request, { calc: REQUESTED });
  await page.clock.install({ time: Date.now() });
  await recordToasts(page);
  const asked = watchCalc(page);
  await open(page);
  await expect(notes(page)).toContainText(
    "지역 보정값은 계산 뒤에 보여요 · 보통 2~4분 걸려요",
  );
  await shot(page, info, "calc-pending");

  const more = page.getByRole("button", { name: /하루 늘리기$/ }).first();
  await more.click();
  await expect(page.getByText("바꿈", { exact: true })).toHaveCount(1);

  await seed(request, { calc: FINISHED });
  await page.clock.runFor(31_000);
  await expect(notes(page)).toContainText("지역 보정 1.17");
  await expect(notes(page)).not.toContainText("보통 2~4분");
  await expect(page.getByText("바꿈", { exact: true })).toHaveCount(1);
  await expect(saveButton(page)).toBeEnabled();
  await expect.poll(() => calcToasts(page)).toEqual(["새 값으로 바뀌었어요"]);

  const count = asked.length;
  await page.clock.runFor(120_000);
  expect(asked.length).toBe(count);
  expect(await calcToasts(page)).toEqual(["새 값으로 바뀌었어요"]);
});

test("저장하면 반영 중이 되고, 끝나면 알림 한 번 (보정값이 없으면 '계산이 끝났어요')", async ({
  page,
  request,
}) => {
  await seed(request);
  await page.clock.install({ time: Date.now() });
  await recordToasts(page);
  const asked = watchCalc(page);
  await open(page);
  await page.clock.runFor(61_000);
  expect(asked).toEqual([]);

  // 저장 뒤의 DB: 요청이 새로 찍혀 반영 중
  await page
    .getByRole("button", { name: /하루 늘리기$/ })
    .first()
    .click();
  await seed(request, { calc: REQUESTED });
  await saveButton(page).click();
  await expect(notes(page)).toContainText("보통 2~4분 걸려요");
  expect(await calcToasts(page)).toEqual([]);

  await seed(request, { calc: { ...FINISHED, ...BLANK } });
  await page.clock.runFor(31_000);
  await expect(notes(page)).not.toContainText("보통 2~4분");
  await expect.poll(() => calcToasts(page)).toEqual(["계산이 끝났어요"]);
});

test("다른 화면에 갔다 온 사이에 끝났으면 알림이 없다", async ({
  page,
  request,
}) => {
  await seed(request, { calc: REQUESTED });
  await recordToasts(page);
  await open(page);
  await expect(notes(page)).toContainText("보통 2~4분 걸려요");
  await page.goto("/water?st=101&crop=apple");
  await seed(request, { calc: FINISHED });
  await page.goto("/farm/settings?tab=season");
  await expect(notes(page)).toContainText("지역 보정 1.17");
  expect(await calcToasts(page)).toEqual([]);
});

test("dark-150: 반영 중 그래프 안내가 넘치지 않는다 (캡처)", async ({
  page,
  request,
}, info) => {
  await seed(request, { calc: REQUESTED });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.addInitScript(() => {
    localStorage.setItem(
      "cropmon-font-scale",
      JSON.stringify({ v: 1, step: "xxlarge", follow: false }),
    );
  });
  await open(page);
  await expect(notes(page)).toContainText("보통 2~4분 걸려요");
  await shot(page, info, "calc-pending-dark-150");
});
