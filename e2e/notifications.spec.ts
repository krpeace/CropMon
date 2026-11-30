import type { APIRequestContext, Page, TestInfo } from "@playwright/test";

import { e2eToday, expect, test } from "./fixtures";

// 알림 센터 + 벨 (이슈 #240, 시안 v0.4.8 14절) — 스위치 "켬" 서버(3101), 휴대폰 390. 가짜 상태가 전역이라 serial.
// 알림 줄은 DB 트리거가 넣는 것이라 여기서는 가짜 줄을 넣고 **화면**만 본다. "정기 계산은 안 쌓임"의 증명은
// DB 확인 SQL(supabase/checks/v2_8_notifications_check.sql)이 한다.

test.describe.configure({ mode: "serial" });
test.use({ baseURL: "http://localhost:3101", showNotice: true });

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
/** DB 의 작기 줄 번호는 uuid 다 (읽음 열쇠 검사). */
const SEASON_ID = "00000000-0000-4000-8000-00000000a5e1";
const SEASON = {
  farm_season_id: SEASON_ID,
  start_date: add(TODAY, -100),
  end_date: add(TODAY, 120),
  start_source: "default",
  start_confirmed_at: "2026-01-01T00:00:00Z",
};
const daily = (date: string) => ({
  farm_season_id: SEASON_ID,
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

/** 다시 계산 요청 시각 (한 시간 전 — 브라우저 시계는 이 시각 + n초). */
const REQ = new Date(Date.now() - 3_600_000).toISOString();
const at = (s: number) => Date.parse(REQ) + s * 1000;
const iso = (s: number) => new Date(at(s)).toISOString();
const PENDING = { requested_at: REQ, done_at: iso(-7200), result: "ok" };
const DONE = { requested_at: REQ, done_at: iso(0), result: "ok" };

const uuid = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const row = (
  n: number,
  seconds: number,
  kind = "calc_done",
  read: string | null = null,
) => ({
  notification_id: uuid(n),
  kind,
  event_at: iso(seconds),
  read_at: read,
});

const seedFarm = (
  request: APIRequestContext,
  calc: object = DONE,
  season: object = SEASON,
) =>
  request.post(`${FAKE}/farm`, {
    data: {
      farm: FARM,
      season,
      calc,
      daily: [daily(add(TODAY, -2)), daily(add(TODAY, -1))],
      outlook: [],
      summary: null,
      logs: [],
    },
  });
const seedNotices = (request: APIRequestContext, data: object) =>
  request.post(`${FAKE}/notices`, { data });
const notices = async (request: APIRequestContext) =>
  (await request.get(`${FAKE}/notices`)).json();

/** 안내를 이미 읽은 계정. */
const GUIDES_READ = {
  notify_settings: null,
  notice_state: {
    v: 1,
    guides: { fontSize: { since: iso(-86_400), read: true } },
    startRead: {},
  },
};

test.beforeEach(async ({ request }) => {
  await request.post(`${FAKE}/reset`);
  await request.post(`${FAKE}/scenario`, { data: { sameUser: true } });
});

async function signIn(page: Page, next: string, seconds = 60) {
  await page.clock.install({ time: at(seconds) });
  await page.goto(
    `/auth/login?provider=kakao&next=${encodeURIComponent(next)}`,
  );
  await page.waitForLoadState("networkidle");
}

const bell = (page: Page) => page.locator('[data-bell="mobile"] > a');
const badge = (page: Page) =>
  page.locator('[data-bell="mobile"]').getByTestId("unread-badge");
const hourglass = (page: Page) =>
  page.locator('[data-bell="mobile"]').getByTestId("bell-hourglass");
const cards = (page: Page) => page.getByTestId("notice-card");
const card = (page: Page, title: string | RegExp) =>
  cards(page).filter({ hasText: title });
const chip = (page: Page, name: string) =>
  page.getByRole("group", { name: "알림 갈래" }).getByRole("button", {
    name,
    exact: true,
  });

async function shot(page: Page, info: TestInfo, name: string) {
  const over = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(over, `${name}: 가로 넘침`).toBeLessThanOrEqual(0);
  // 잠깐 알림이 사라진 뒤에 찍는다
  await page.screenshot({ path: info.outputPath(`notices-${name}.png`) });
}

test("벨: 머리 줄 프로필 왼쪽 44 원, 안 읽음 숫자, 누르면 알림 센터 (캡처)", async ({
  page,
  request,
}, info) => {
  await seedFarm(request);
  await seedNotices(request, { rows: [row(1, -10), row(2, -90_000)] });
  await signIn(page, WATER);
  // 알림 줄 2 + 글씨 크기 안내 1
  await expect(badge(page)).toHaveText("3");
  await expect(bell(page)).toHaveAccessibleName("알림, 안 읽음 3개");
  const b = (await bell(page).boundingBox())!;
  const profile = (await page
    .locator("header")
    .getByRole("button", { name: "내 계정" })
    .boundingBox())!;
  expect(Math.round(b.width)).toBe(44);
  expect(Math.round(b.height)).toBe(44);
  expect(b.x + b.width).toBeLessThanOrEqual(profile.x);
  await shot(page, info, "bell-count");
  await bell(page).click();
  await expect(page).toHaveURL(/\/notifications$/);
  await expect(page.getByTestId("context-title")).toHaveText("알림");
  await expect(
    page.getByRole("link", { name: "알림 설정" }).filter({ visible: true }),
  ).toHaveAttribute("href", "/notifications/settings");
});

test("벨: 9개가 넘으면 「9+」", async ({ page, request }) => {
  await seedFarm(request);
  await seedNotices(request, {
    rows: Array.from({ length: 10 }, (_, i) => row(i + 1, -10 - i)),
  });
  await signIn(page, WATER);
  await expect(badge(page)).toHaveText("9+");
});

test("벨: 계산 중이고 안 읽음이 없으면 모래시계 점, 안 읽음이 생기면 숫자가 이긴다 (캡처)", async ({
  page,
  request,
}, info) => {
  await seedFarm(request, PENDING);
  await seedNotices(request, { rows: [], member: GUIDES_READ });
  await signIn(page, WATER, 95);
  await expect(hourglass(page)).toBeVisible();
  await expect(badge(page)).toHaveCount(0);
  await expect(bell(page)).toHaveAccessibleName("알림, 계산 진행 중");
  await shot(page, info, "bell-hourglass");

  // 끝남: 30초 다시 읽기에서 결과 한 줄과 숫자
  await seedFarm(request, { requested_at: REQ, done_at: REQ, result: "ok" });
  await seedNotices(request, { rows: [row(1, 0)] });
  await page.clock.runFor(31_000);
  await expect(badge(page)).toHaveText("1");
  await expect(hourglass(page)).toHaveCount(0);
});

test("센터: 진행 카드(크게)가 끝나면 결과 한 줄로 바뀐다 — 줄이 둘로 늘지 않는다 (캡처)", async ({
  page,
  request,
}, info) => {
  await seedFarm(request, PENDING);
  await seedNotices(request, { rows: [], member: GUIDES_READ });
  await signIn(page, "/notifications", 95);
  const progress = page.getByTestId("progress-chip");
  await expect(progress).toHaveCount(1);
  await expect(progress).toHaveAttribute("data-size", "l");
  await expect(progress).toContainText("계산 반영 중");
  await expect(progress).toContainText("1분 35초째");
  await expect(progress).toContainText("2분");
  await expect(progress).toContainText(
    "화면을 닫아도 돼요. 끝나면 알림으로 알려 드려요",
  );
  await expect(card(page, "새 값으로 바뀌었어요")).toHaveCount(0);
  await shot(page, info, "center-running");

  await seedFarm(request, { requested_at: REQ, done_at: REQ, result: "ok" });
  await seedNotices(request, { rows: [row(1, 0)] });
  await page.clock.runFor(31_000);
  await expect(progress).toHaveCount(0);
  await expect(card(page, "새 값으로 바뀌었어요")).toHaveCount(1);
  await expect(card(page, "새 값으로 바뀌었어요")).toHaveAttribute(
    "data-read",
    "false",
  );
});

test("센터: 실패도 한 줄이고, 정기 계산(새 줄 없음)은 아무것도 늘지 않는다", async ({
  page,
  request,
}) => {
  await seedFarm(request, {
    requested_at: REQ,
    done_at: iso(100),
    result: "failed",
  });
  await seedNotices(request, {
    rows: [row(1, 100, "calc_failed")],
    member: GUIDES_READ,
  });
  await signIn(page, "/notifications", 200);
  await expect(card(page, "계산하지 못했어요")).toHaveCount(1);
  await expect(card(page, "계산하지 못했어요")).toContainText(
    "하루 두 번(오전 2시 · 오후 5시) 자동으로 다시 해 봐요",
  );
  const before = await cards(page).count();
  // 정기 계산이 같은 농장을 다시 계산: done_at 만 바뀌고 알림 줄은 늘지 않는다
  await seedFarm(request, {
    requested_at: REQ,
    done_at: iso(250),
    result: "ok",
  });
  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(cards(page)).toHaveCount(before);
  await expect(page.getByTestId("progress-chip")).toHaveCount(0);
});

test("센터: 칩 거르기 · 「오늘」 「이전」 · 카드 누르면 읽음 · 모두 읽음 (캡처)", async ({
  page,
  request,
}, info) => {
  await seedFarm(request, DONE, {
    ...SEASON,
    start_confirmed_at: null,
    start_date: add(TODAY, -3),
  });
  await seedNotices(request, {
    rows: [
      row(1, -10),
      row(2, -3 * 86_400, "calc_failed"),
      row(3, -40 * 86_400),
    ],
  });
  await signIn(page, "/notifications");
  // 40일 지난 줄은 없다. 결과 2 + 시작일 확인 1 + 글씨 크기 1
  await expect(cards(page)).toHaveCount(4);
  await expect(page.getByRole("heading", { name: "오늘" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "이전" })).toBeVisible();
  await expect(card(page, /맞나요\?/)).toContainText("할 일");
  await expect(page.getByText("알림은 30일 동안 보관해요")).toBeVisible();
  await shot(page, info, "center-list");

  await chip(page, "내 농장").click();
  await expect(chip(page, "내 농장")).toHaveAttribute("aria-pressed", "true");
  await expect(cards(page)).toHaveCount(3);
  await chip(page, "안내").click();
  await expect(cards(page)).toHaveCount(1);
  await chip(page, "계정").click();
  await expect(page.getByText("이 갈래의 알림이 없어요")).toBeVisible();
  await chip(page, "전체").click();

  await card(page, "새 값으로 바뀌었어요").click();
  await expect(page).toHaveURL(/\/water/);
  await expect
    .poll(async () => (await notices(request)).rows[0].read_at)
    .not.toBeNull();
  await expect(badge(page)).toHaveText("3");

  await bell(page).click();
  await expect(card(page, "새 값으로 바뀌었어요")).toHaveAttribute(
    "data-read",
    "true",
  );
  await page.getByRole("button", { name: "모두 읽음" }).click();
  await expect(
    page.locator('[data-testid="notice-card"][data-read="false"]'),
  ).toHaveCount(0);
  await expect(page.getByRole("button", { name: "모두 읽음" })).toBeDisabled();
  await expect
    .poll(async () => {
      const n = await notices(request);
      return {
        rows: n.rows
          .slice(0, 2)
          .every((r: { read_at: string | null }) => r.read_at),
        guide: n.member?.notice_state?.guides?.fontSize?.read,
        start: Object.keys(n.member?.notice_state?.startRead ?? {}).length,
      };
    })
    .toEqual({ rows: true, guide: true, start: 1 });
});

test("센터: 알림이 하나도 없을 때 (캡처)", async ({ page, request }, info) => {
  await seedFarm(request);
  await seedNotices(request, {
    rows: [],
    member: {
      notify_settings: { farmCalc: true, todo: true, tips: false },
      notice_state: null,
    },
  });
  await signIn(page, "/notifications");
  await expect(page.getByText("새 알림이 없어요")).toBeVisible();
  await expect(page.getByRole("group", { name: "알림 갈래" })).toHaveCount(0);
  await shot(page, info, "center-empty");
});

test("알림 설정: 끄면 센터에서 빠지고 계정에 저장, 「서비스 안내」 · 푸시는 준비 중 (캡처)", async ({
  page,
  request,
}, info) => {
  await seedFarm(request, PENDING);
  await seedNotices(request, { rows: [] });
  await signIn(page, "/notifications/settings", 40);
  const sw = (name: string) => page.getByRole("switch", { name });
  await expect(page.getByRole("switch")).toHaveCount(3);
  for (const name of ["내 농장 계산 결과", "답이 필요한 일", "사용 방법 팁"]) {
    await expect(sw(name)).toHaveAttribute("aria-checked", "true");
  }
  await expect(
    page.getByRole("listitem").filter({ hasText: "서비스 안내" }),
  ).toContainText("준비 중");
  await expect(
    page.getByRole("listitem").filter({ hasText: "오늘 관수가 필요할 때" }),
  ).toContainText("준비 중");
  await shot(page, info, "settings");

  await sw("사용 방법 팁").click();
  await sw("내 농장 계산 결과").click();
  await expect(sw("사용 방법 팁")).toHaveAttribute("aria-checked", "false");
  await expect
    .poll(async () => (await notices(request)).member?.notify_settings)
    .toEqual({ farmCalc: false, todo: true, tips: false });

  await page.goto("/notifications");
  await page.waitForLoadState("networkidle");
  await expect(card(page, "글씨가 작으면")).toHaveCount(0);
  // 진행 표시는 그대로, 「끝나면 알림으로」 약속은 하지 않는다
  await expect(page.getByTestId("progress-chip")).toContainText("계산 반영 중");
  await expect(page.getByText("끝나면 알림으로 알려 드려요")).toHaveCount(0);
});

test("내 계정 시트 「알림」 줄: 숫자 + 「진행 중인 계산 1개」, 준비 중이 아니다", async ({
  page,
  request,
}) => {
  await seedFarm(request, PENDING);
  await seedNotices(request, { rows: [row(1, -10)] });
  await signIn(page, WATER);
  await page.locator("header").getByRole("button", { name: "내 계정" }).click();
  const line = page
    .getByRole("dialog", { name: "내 계정" })
    .getByRole("link", { name: /^알림/ });
  await expect(line).toContainText("진행 중인 계산 1개");
  await expect(line).toContainText("2");
  await expect(line).not.toContainText("준비 중");
  await line.click();
  await expect(page).toHaveURL(/\/notifications$/);
});

test("켠 서버의 종합에는 알리기 카드가 없다 (센터로 옮김)", async ({
  page,
}) => {
  await signIn(page, "/?st=101&crop=apple");
  await expect(page.getByText("글씨가 작으면 크게 볼 수 있어요")).toBeHidden();
  await expect(page.locator('[data-notice="farmPromo"]')).toHaveCount(0);
  // 농장 미등록 회원: 안내 두 줄 (글씨 크기 + 농장 등록)
  await expect(badge(page)).toHaveText("2");
});

test("내 농장 설정: 저장 바의 끝 칩은 7초 뒤 평소 글로", async ({
  page,
  request,
}) => {
  await seedFarm(request, PENDING);
  await signIn(page, "/farm/settings", 70);
  const bar = page.getByTestId("save-bar");
  await expect(bar.getByTestId("progress-chip")).toHaveAttribute(
    "data-kind",
    "running",
  );
  await seedFarm(request, {
    requested_at: REQ,
    done_at: iso(90),
    result: "ok",
  });
  await page.clock.runFor(31_000);
  await expect(bar.getByTestId("progress-chip")).toHaveAttribute(
    "data-kind",
    "done",
  );
  await page.clock.runFor(8_000);
  await expect(bar.getByTestId("progress-chip")).toHaveCount(0);
  await expect(bar.getByRole("status")).toBeVisible();
});

test("비회원: 서버를 부르지 않고 안내만, 기기에 저장 → 로그인하면 읽음을 합치고 기기 것은 지운다 (캡처)", async ({
  page,
  request,
}, info) => {
  const asked: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/auth/notifications")) asked.push(r.method());
  });
  await page.goto("/water?st=101&crop=apple");
  await page.waitForLoadState("networkidle");
  await expect(badge(page)).toHaveText("2");
  await bell(page).click();
  await expect(page.getByRole("region", { name: "로그인 안내" })).toContainText(
    "로그인하면 내 농장 알림도 여기 모여요",
  );
  await expect(cards(page)).toHaveCount(2);
  await expect(page.getByText("이 기기에 30일 동안 보관해요")).toBeVisible();
  await shot(page, info, "guest");

  await card(page, "글씨가 작으면").click();
  await expect(page).toHaveURL(/\/font-size/);
  await expect(badge(page)).toHaveText("1");
  const stored = () =>
    page.evaluate(() => localStorage.getItem("cropmon-notifications"));
  expect(JSON.parse((await stored())!).guides.fontSize.read).toBe(true);
  expect(asked).toEqual([]);

  // 농장 등록 권하기는 로그인부터
  await bell(page).click();
  await card(page, "내 농장을 등록해 보세요").click();
  await expect(page.getByRole("dialog", { name: "로그인" })).toBeVisible();
  await expect(
    page.getByRole("link", { name: "카카오 로그인" }),
  ).toHaveAttribute("href", /next=%2Ffarm%2Fsettings/);

  // 계정에는 글씨 크기가 안 읽음으로 있다 → 기기의 읽음이 이긴다
  await seedNotices(request, {
    member: {
      notify_settings: null,
      notice_state: {
        v: 1,
        guides: { fontSize: { since: "2026-11-01T00:00:00Z", read: false } },
        startRead: {},
      },
    },
  });
  await page.goto(
    `/auth/login?provider=kakao&next=${encodeURIComponent("/notifications")}`,
  );
  await page.waitForLoadState("networkidle");
  await expect
    .poll(
      async () =>
        (await notices(request)).member?.notice_state?.guides?.fontSize,
    )
    .toEqual({ since: "2026-11-01T00:00:00Z", read: true });
  await expect.poll(stored).toBeNull();
});

for (const theme of ["light", "dark"] as const) {
  test(`${theme} · 글씨 150%: 센터가 넘치지 않고 머리 줄은 100% (캡처)`, async ({
    page,
    request,
  }, info) => {
    await seedFarm(request, PENDING);
    await seedNotices(request, { rows: [row(1, -10), row(2, -90_000)] });
    await page.emulateMedia({ colorScheme: theme });
    await page.addInitScript(() => {
      localStorage.setItem(
        "cropmon-font-scale",
        JSON.stringify({ v: 1, step: "xxlarge", follow: false }),
      );
    });
    await signIn(page, WATER, 95);
    const b = (await bell(page).boundingBox())!;
    expect(Math.round(b.height)).toBe(44);
    await expect(badge(page)).toHaveCSS("font-size", "13px");
    await shot(page, info, `${theme}-150-bell`);
    await bell(page).click();
    await expect(cards(page).first()).toBeVisible();
    await shot(page, info, `${theme}-150-center`);
    await page.goto("/notifications/settings");
    await expect(page.getByRole("switch").first()).toBeEnabled();
    await shot(page, info, `${theme}-150-settings`);
  });
}
