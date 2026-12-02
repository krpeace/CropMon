import type { APIRequestContext, Page, TestInfo } from "@playwright/test";

import { calcToasts, recordToasts, watchCalc } from "./calc-watch";
import { expect, test } from "./fixtures";

// 농장 등록 · 농장 설정 (이슈 #218, 결정 0078) — 스위치 "켬" 서버(3101), 휴대폰 390. 가짜 Supabase · 가짜 카카오.
// 가짜 상태가 전역이라 serial. 데스크톱 폭 확인은 setViewportSize 로 한다.

test.describe.configure({ mode: "serial" });
test.use({ baseURL: "http://localhost:3101" });

const FAKE = "http://127.0.0.1:54321/__fake";
const SETTINGS = "/farm/settings";
const FROM = "/water?st=101&crop=apple";
const PROMO = "내 농장을 등록하면 내 밭 기준으로 보여 드려요";
const FONT = "글씨가 작으면 크게 볼 수 있어요";

/** 저장된 농장(DB 줄 모양). */
const FARM_ROW = {
  name: "윗밭 사과",
  address: "강원특별자치도 춘천시 신북읍 천전길 1",
  bjd_code: "5111025022",
  lat: 37.9301,
  lon: 127.7501,
  stn_id: "101",
  soil_code: "loam",
  soil_source: "default",
  irrigated_area_m2: 3300,
  area_input_unit: "m2",
  crop_id: "apple",
  season_type_id: "apple-main",
  season_start_mmdd: "04-01",
  irrigation_method: "drip",
  zr_m: null,
};

type FakeFarm = {
  writes: { method: string; body: Record<string, unknown> }[];
  kakao: { params: string[]; query: string; authorization: string }[];
};

const fakeFarm = async (request: APIRequestContext) =>
  (await request.get(`${FAKE}/farm`)).json() as Promise<FakeFarm>;
const seed = (request: APIRequestContext, body: Record<string, unknown>) =>
  request.post(`${FAKE}/farm`, { data: body });

test.beforeEach(async ({ request }) => {
  await request.post(`${FAKE}/reset`);
  await request.post(`${FAKE}/scenario`, { data: { sameUser: true } });
});

// 큰 숫자 기준은 기기에 기억한다(#271). 이 파일의 시험은 1,000㎡당 숫자를 보므로 기본을 「1,000㎡ 기준」으로 둔다 —
// 관수 면적 기준(회원의 기본)은 아래 따로 쓴 시험이 확인한다.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem("cropmon-bowl-basis", "unit"),
  );
});

async function signIn(page: Page, next: string) {
  await page.goto(
    `/auth/login?provider=kakao&next=${encodeURIComponent(next)}`,
  );
  await page.waitForLoadState("networkidle");
}
const openSettings = (page: Page) =>
  signIn(page, `${SETTINGS}?from=${encodeURIComponent(FROM)}`);

const heading = (page: Page, name: string) =>
  page.getByRole("heading", { level: 1, name, exact: true });
const saveButton = (page: Page, name = "저장") =>
  page.getByRole("button", { name, exact: true });
const pick = (page: Page, name: string) =>
  page.getByRole("button", { name: new RegExp(`^${name} 고르기`) });
const sheet = (page: Page, name: string) =>
  page.getByRole("dialog", { name, exact: true });
/** 「펼침 선택」의 목록 · 칸 전체(안내 글 포함) (#253). */
const choices = (page: Page, name: string) =>
  page.getByRole("listbox", { name, exact: true });
const chooser = (page: Page, name: string) =>
  page.locator(`[data-inline-select="${name}"]`);
const soilRoot = (page: Page) =>
  page.getByRole("region", { name: "흙과 뿌리" });
const bowl = (page: Page) => page.getByTestId("bowl");
const bowlTaw = (page: Page) => page.getByTestId("bowl-taw");

async function findAddress(page: Page, query: string) {
  await page.getByRole("textbox", { name: "주소" }).fill(query);
  await page.getByRole("button", { name: "찾기" }).click();
}

async function fillRequired(page: Page) {
  // 후보가 하나뿐이면 바로 골라진다 (#269)
  await findAddress(page, "춘천시 신북읍 천전리");
  await expect(
    page.getByRole("button", { name: "바꾸기", exact: true }),
  ).toBeVisible();
  await pick(page, "작목 · 작형").click();
  await choices(page, "작목 · 작형")
    .getByRole("option", { name: "사과" })
    .click();
  await page.getByRole("textbox", { name: "관수 면적" }).fill("3300");
}

/** 가로 넘침이 없는지 보고 캡처를 남긴다. */
async function shot(page: Page, info: TestInfo, name: string) {
  const over = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(over, `${name}: 가로 넘침`).toBeLessThanOrEqual(0);
  await page.screenshot({
    path: info.outputPath(`farm-${name}.png`),
    fullPage: true,
  });
}

test("비회원: 로그인으로 보내지 않고 잠긴 미리보기 — 칸은 못 누르고 저장 버튼이 없고, 쓰기 · 주소 검색은 401", async ({
  page,
  request,
}, info) => {
  await page.goto(`${SETTINGS}?st=101&crop=apple`);
  await expect(heading(page, "농장/작기 설정")).toBeVisible();
  const guest = page.getByRole("region", { name: "로그인 안내" });
  await expect(guest).toContainText("로그인하면 내 밭에 맞춰 바꿀 수 있어요");
  await expect(guest).toContainText(
    "지금 보이는 값은 춘천 · 사과 기본값이에요",
  );
  for (const name of ["작목 · 작형", "흙의 종류", "관수 방법"]) {
    await expect(pick(page, name)).toBeDisabled();
  }
  await expect(page.getByRole("textbox", { name: "관수 면적" })).toBeDisabled();
  await expect(saveButton(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^지점/ })).toHaveCount(0);
  // 흙과 뿌리는 늘 펼쳐 있고, 흙의 종류는 거기 한 곳 (#252)
  await expect(bowlTaw(page)).toHaveText("130톤");
  await expect(pick(page, "흙의 종류")).toHaveCount(1);
  await shot(page, info, "guest");

  await expect(bowl(page)).toContainText(
    /사과 기본값 기준 · \d{1,2}월 \d{1,2}일 계산이에요/,
  );
  await expect(soilRoot(page)).not.toContainText("내 밭 전체");
  await expect(
    soilRoot(page).getByRole("button", { name: "모두 기본값으로" }),
  ).toBeDisabled();

  const post = await request.post("http://localhost:3101/auth/farm", {
    data: { ...FARM_ROW },
  });
  expect(post.status()).toBe(401);
  const address = await request.post("http://localhost:3101/api/address", {
    data: { query: "춘천시" },
  });
  expect(address.status()).toBe(401);
  expect((await fakeFarm(request)).writes).toEqual([]);

  await guest.getByRole("button", { name: "로그인" }).click();
  await expect(sheet(page, "로그인")).toBeVisible();
});

test("동의 전: 미리보기와 '동의하러 가기' (동의 화면으로 강제로 보내지 않음)", async ({
  page,
  request,
}) => {
  await request.post(`${FAKE}/scenario`, { data: { consentMode: "needed" } });
  await signIn(page, "/water?st=101");
  await page.goto(`${SETTINGS}?st=101&crop=apple`);
  await expect(heading(page, "농장/작기 설정")).toBeVisible();
  await expect(
    page.getByRole("link", { name: "동의하러 가기" }),
  ).toHaveAttribute("href", /^\/consent\?next=/);
  await expect(saveButton(page)).toHaveCount(0);
});

test("등록: 주소 → 가까운 지점 → 작목 · 면적 → 흐림 확인 → 저장하면 연 화면으로", async ({
  page,
  request,
}, info) => {
  await openSettings(page);
  await expect(heading(page, "농장 등록")).toBeVisible();
  await expect(saveButton(page, "농장 등록")).toBeDisabled();
  await expect(page.getByTestId("farm-station")).toHaveText(
    "관측 지점을 골라 주세요",
  );
  await shot(page, info, "register-empty");

  await fillRequired(page);
  await expect(page.getByTestId("farm-station")).toContainText(
    /가까운 관측 지점 · 춘천 101 \(\d+\.\d\skm\)/,
  );
  await expect(saveButton(page, "농장 등록")).toBeEnabled();
  await expect(bowlTaw(page)).toHaveText("130톤");
  // 등록 화면도 흙의 종류는 흙과 뿌리 한 곳, 기본 양토 (#252)
  await expect(pick(page, "흙의 종류")).toHaveCount(1);
  await expect(
    soilRoot(page).getByRole("button", { name: "흙의 종류 고르기: 양토" }),
  ).toBeVisible();

  await expect(bowl(page)).toHaveAttribute("data-faded", "false");
  await expect(bowl(page)).toContainText("관수 시작점 (1,000㎡당) 65톤");
  // 기본 조건 값의 계산 날짜 = 물 화면의 '갱신'과 같은 그 지점의 최근 회차 (프로젝트 규칙 6)
  await expect(bowl(page)).toContainText(
    /사과 기본값 기준 · \d{1,2}월 \d{1,2}일 계산이에요/,
  );
  await expect(soilRoot(page)).not.toContainText("내 밭 전체");
  await expect(soilRoot(page)).toContainText("25%");
  await expect(soilRoot(page)).toContainText("0.50");

  // 다른 흙을 고르면 흐리게 — 새 숫자를 만들지 않는다
  await pick(page, "흙의 종류").click();
  const soil = choices(page, "흙의 종류");
  await expect(soil.getByRole("option")).toHaveCount(13);
  await expect(chooser(page, "흙의 종류")).toContainText(
    "모르면 양토로 두세요.",
  );
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await shot(page, info, "soil-open");
  await soil.getByRole("option", { name: /^사토/ }).click();
  await expect(soil).toHaveCount(0);
  await expect(bowl(page)).toHaveAttribute("data-faded", "true");
  await expect(soilRoot(page)).toContainText("저장하면 다시 계산해요");
  await expect(bowl(page)).toContainText("130톤");
  // 흐린 숫자는 양토 기본값의 것 — 설명 줄도 그 숫자의 기준을 말해야 한다(고른 사토가 아니라)
  await expect(bowl(page)).toContainText("양토 · 뿌리 깊이 1.0 m");
  await expect(bowl(page)).not.toContainText("사토");
  await shot(page, info, "register-faded");
  await soilRoot(page).getByRole("button", { name: "모두 기본값으로" }).click();
  await expect(bowl(page)).toHaveAttribute("data-faded", "false");

  await pick(page, "관수 방법").click();
  const water = choices(page, "관수 방법");
  await expect(water.getByRole("option")).toHaveText([
    /점적관수 \(기본\).*점적 호스로 뿌리 주변에 직접 공급.*효율 95%/,
    /스프링클러.*효율 75%/,
    /도랑관수.*효율 40%/,
  ]);
  await shot(page, info, "irrigation-open");
  await water.getByRole("option", { name: /^도랑관수/ }).click();
  await expect(
    page.getByText("도랑관수는 물이 많이 새서 권장 관수량이 크게 나와요"),
  ).toBeVisible();
  await shot(page, info, "furrow");

  await saveButton(page, "농장 등록").click();
  // 저장(등록) 뒤 이 화면에 머문다 (이슈 #235)
  await expect(page.getByTestId("toast")).toHaveText("농장을 등록했어요");
  expect(new URL(page.url()).pathname).toBe("/farm/settings");

  const { writes, kakao } = await fakeFarm(request);
  expect(writes.map((w) => w.method)).toEqual(["POST"]);
  expect(writes[0].body).toMatchObject({
    address: "강원특별자치도 춘천시 신북읍 천전길 1",
    bjd_code: "5111025022",
    stn_id: "101",
    crop_id: "apple",
    season_type_id: "apple-main",
    season_start_mmdd: "04-01",
    season_start_source: "default",
    irrigated_area_m2: 3300,
    irrigation_method: "furrow",
    zr_m: null,
  });
  expect(writes[0].body).not.toHaveProperty("user_id");
  // 카카오로 간 것은 주소 글자와 서버 키뿐
  expect(kakao).toEqual([
    {
      params: ["query", "size"],
      query: "춘천시 신북읍 천전리",
      authorization: "KakaoAK e2e-fake-rest-key",
    },
  ]);
});

test("키 없는 길(검색 실패): 적은 주소를 그대로 두고 지점을 직접 골라 등록한다", async ({
  page,
  request,
}, info) => {
  await openSettings(page);
  await findAddress(page, "검색 실패 주소 1");
  await expect(page.getByText(/주소를 찾지 못했어요/)).toBeVisible();
  await expect(page.getByTestId("farm-station")).toHaveText(
    "관측 지점을 골라 주세요",
  );
  await shot(page, info, "address-failed");
  await page.getByRole("button", { name: "지점 고르기" }).click();
  const stations = sheet(page, "관측 지점");
  await stations.getByRole("textbox", { name: "지점 이름 찾기" }).fill("춘천");
  await stations.getByRole("button", { name: /^춘천 101/ }).click();
  await expect(page.getByTestId("farm-station")).toContainText(
    "관측 지점 · 춘천 101",
  );
  await pick(page, "작목 · 작형").click();
  await choices(page, "작목 · 작형")
    .getByRole("option", { name: "사과" })
    .click();
  await page.getByRole("button", { name: "평" }).click();
  await page.getByRole("textbox", { name: "관수 면적" }).fill("300");
  await saveButton(page, "농장 등록").click();
  await expect(page.getByTestId("toast")).toHaveText("농장을 등록했어요");
  expect((await fakeFarm(request)).writes[0].body).toMatchObject({
    address: "검색 실패 주소 1",
    lat: null,
    lon: null,
    bjd_code: null,
    irrigated_area_m2: 991.74,
    area_input_unit: "pyeong",
  });
});

test("작목 · 작형 펼침: 사과 · 고랭지배추 · 그 밖의 작물만 (포도 · 일수 없는 작형은 없음)", async ({
  page,
}) => {
  await openSettings(page);
  await pick(page, "작목 · 작형").click();
  await expect(choices(page, "작목 · 작형").getByRole("option")).toHaveText([
    /^사과/,
    /^고랭지배추/,
    /^그 밖의 작물/,
  ]);
});

test("등록 뒤: 내 농장 값 · 내 밭 전체 톤, 바꾼 것이 없으면 저장이 잠기고, 뿌리 깊이를 바꾸면 흐려진다", async ({
  page,
  request,
}, info) => {
  await seed(request, {
    farm: FARM_ROW,
    water: { taw_mm: 104, raw_mm: 52 },
    calc: {
      requested_at: "2026-08-12T00:00:00Z",
      done_at: "2026-08-12T00:10:00Z",
      result: "ok",
    },
  });
  await openSettings(page);
  await expect(heading(page, "농장/작기 설정")).toBeVisible();
  await expect(page.getByText("필수")).toHaveCount(0);
  await expect(page.getByText(/올해 작기에서 바꿔요/)).toHaveCount(0);
  await expect(pick(page, "흙의 종류")).toHaveCount(1);
  await expect(saveButton(page)).toBeDisabled();

  await expect(bowl(page)).toHaveAttribute("data-faded", "false");
  await expect(bowl(page)).toContainText("104톤");
  await expect(bowl(page)).toContainText("내 밭 전체 (3,300㎡) 343.2톤");
  await expect(bowl(page)).toContainText("내 밭 전체 (3,300㎡) 171.6톤");
  // 내 농장 계산이 끝난 날(done_at 2026-08-12)
  await expect(bowl(page)).toContainText(
    "양토 · 뿌리 깊이 1.0 m 기준 · 8월 12일 계산이에요",
  );
  await shot(page, info, "registered");

  await soilRoot(page)
    .getByRole("button", { name: /^뿌리 깊이 고르기/ })
    .click();
  const root = choices(page, "뿌리 깊이");
  await expect(root.getByRole("option")).toHaveCount(6);
  await expect(root).toContainText("작물 기본");
  await shot(page, info, "root-open");
  await root.getByRole("option", { name: /^0\.8 m/ }).click();
  await expect(bowl(page)).toHaveAttribute("data-faded", "true");
  await expect(soilRoot(page)).toContainText("저장하면 다시 계산해요");
  await expect(bowl(page)).not.toContainText("계산이에요");
  await expect(soilRoot(page)).toContainText("바꿈");
  await shot(page, info, "registered-faded");

  // 단위만 바꾸면 저장할 값은 그대로
  await page.getByRole("button", { name: "평" }).click();
  await expect(page.getByRole("textbox", { name: "관수 면적" })).toHaveValue(
    "998.3",
  );
  await page.getByRole("button", { name: "m²" }).click();

  await saveButton(page).click();
  await expect(page.getByTestId("toast")).toHaveText("저장했어요");
  expect(new URL(page.url()).pathname).toBe("/farm/settings");
  expect((await fakeFarm(request)).writes).toEqual([
    { method: "PATCH", body: { zr_m: 0.8 } },
  ]);
});

test("작형과 뿌리 깊이를 함께 바꾸면 두 번에 나눠 저장해 뿌리 깊이가 남는다", async ({
  page,
  request,
}) => {
  await seed(request, { farm: FARM_ROW, water: null, calc: null });
  await openSettings(page);
  await pick(page, "작목 · 작형").click();
  await choices(page, "작목 · 작형")
    .getByRole("option", { name: "고랭지배추" })
    .click();
  await soilRoot(page)
    .getByRole("button", { name: /^뿌리 깊이 고르기/ })
    .click();
  await choices(page, "뿌리 깊이")
    .getByRole("option", { name: /^0\.3 m/ })
    .click();
  await saveButton(page).click();
  await expect(page.getByTestId("toast")).toHaveText("저장했어요");
  const { writes } = await fakeFarm(request);
  expect(writes.map((w) => Object.keys(w.body))).toEqual([
    [
      "crop_id",
      "season_type_id",
      "kc_set_id",
      "season_start_mmdd",
      "season_start_source",
      "season_end_mmdd",
    ],
    ["zr_m"],
  ]);
  await openSettings(page);
  await expect(soilRoot(page)).toContainText("0.3 m");
});

test("계산 반영 중 · 내 농장 값이 아직 없으면 저장된 조합의 값 표 값을 보인다 (기본 조건 값으로는 채우지 않음, #271)", async ({
  page,
  request,
}, info) => {
  await seed(request, {
    farm: FARM_ROW,
    water: null,
    calc: { requested_at: "2026-08-12T00:00:00Z", done_at: null },
  });
  await openSettings(page);
  // 사과 · 양토 · 뿌리 깊이 1.0 m 의 표 값 — 흐리지 않고 알약도 없다
  await expect(bowlTaw(page)).toHaveText("130톤");
  await expect(bowl(page)).toHaveAttribute("data-faded", "false");
  await expect(soilRoot(page)).not.toContainText("계산 반영 중");
  // 어느 값인지 말한다 (규칙 6): 값 표, 내 농장 계산이 끝나면 바뀐다. 날짜는 없다
  await expect(bowl(page)).toContainText(
    "양토 · 뿌리 깊이 1.0 m 기준 · 물그릇 값 표예요. 내 농장 계산이 끝나면 그 값으로 바뀌어요.",
  );
  await expect(bowl(page)).not.toContainText("계산이에요");
  // 진행(흐른 시간)은 저장 바의 진행 부품 하나가 그린다 (#239)
  await expect(
    page.getByTestId("save-bar").getByTestId("progress-chip"),
  ).toBeVisible();
  await shot(page, info, "pending");
});

test("작물 공통 농장(내 농장 계산 없음): 저장된 흙에서도 그릇 숫자, 설명은 값 표까지만 — 흙을 바꾸면 미리보기, 되돌리면 다시 표 값 (#271)", async ({
  page,
  request,
}, info) => {
  await seed(request, {
    farm: { ...FARM_ROW, crop_id: "common", season_type_id: null },
    water: null,
    calc: null,
  });
  await openSettings(page);
  await expect(bowlTaw(page)).toHaveText("65톤");
  await expect(bowl(page)).toHaveAttribute("data-faded", "false");
  await expect(soilRoot(page)).not.toContainText("계산 값 자료 없음");
  // 작물 공통은 내 농장 계산을 하지 않아 영영 바뀌지 않는다 — 뒷문장 없음
  await expect(bowl(page)).toContainText(
    "양토 · 뿌리 깊이 0.5 m 기준 · 물그릇 값 표예요.",
  );
  await expect(bowl(page)).not.toContainText("내 농장 계산이 끝나면");
  await shot(page, info, "common-table");

  await pick(page, "흙의 종류").click();
  await choices(page, "흙의 종류")
    .getByRole("option", { name: /^사양토/ })
    .click();
  await expect(bowlTaw(page)).toHaveText("35톤");
  await expect(page.getByTestId("bowl-saved")).toHaveText(
    "지금 저장된 양토(65톤)보다 30톤 적어요",
  );
  await soilRoot(page).getByRole("button", { name: "모두 기본값으로" }).click();
  await expect(bowlTaw(page)).toHaveText("65톤");
  await expect(page.getByTestId("bowl-saved")).toHaveCount(0);

  // 「잘 모르겠어요」→ 「양토」: 같은 값이라 미리보기는 없고 그릇은 그대로
  await pick(page, "흙의 종류").click();
  await choices(page, "흙의 종류")
    .getByRole("option", { name: /^양토/ })
    .click();
  await expect(bowlTaw(page)).toHaveText("65톤");
  await expect(page.getByTestId("bowl-preview-chip")).toHaveCount(0);
});

test("내 밭 전체: 고른 단위로 정수 · 쉼표, 「물 양은 …」 줄은 없고 큰 숫자 이름에 1,000㎡당 (#271)", async ({
  page,
  request,
}) => {
  await seed(request, {
    farm: {
      ...FARM_ROW,
      irrigated_area_m2: 33057.85,
      area_input_unit: "pyeong",
    },
    water: { taw_mm: 104, raw_mm: 52 },
    calc: {
      requested_at: "2026-08-12T00:00:00Z",
      done_at: "2026-08-12T00:10:00Z",
      result: "ok",
    },
  });
  await openSettings(page);
  await expect(bowl(page)).toContainText("내 밭 전체 (10,000평) 3,438톤");
  await expect(bowl(page)).not.toContainText("33,057");
  await expect(bowl(page)).toContainText("토양수분 최대 저장량 (1,000㎡당)");
  await expect(bowl(page)).toContainText("관수 시작점 (1,000㎡당)");
  await expect(soilRoot(page)).not.toContainText("물 양은");
  await expect(page.getByRole("textbox", { name: "관수 면적" })).toHaveValue(
    "10,000",
  );
});

test("관수 면적 입력: 입력하는 동안 천 단위 쉼표, 중간에 고쳐도 · 쉼표를 지워도 막히지 않고, 저장 값은 숫자 그대로 (#271)", async ({
  page,
  request,
}) => {
  await seed(request, { farm: FARM_ROW });
  await openSettings(page);
  const area = page.getByRole("textbox", { name: "관수 면적" });
  await area.fill("");
  await area.pressSequentially("12345");
  await expect(area).toHaveValue("12,345");
  // 쉼표 바로 뒤에서 지우개: 막히지 않고 앞 숫자를 지운다
  await area.press("ArrowLeft");
  await area.press("ArrowLeft");
  await area.press("ArrowLeft");
  await area.press("Backspace");
  await expect(area).toHaveValue("1,345");
  // 가운데에 숫자를 넣어도 커서가 튀지 않는다 (「1」 뒤에 7)
  await area.press("Home");
  await area.press("ArrowRight");
  await area.pressSequentially("7");
  await expect(area).toHaveValue("17,345");
  await area.pressSequentially("8");
  await expect(area).toHaveValue("178,345");
  // 붙여넣은 글은 숫자만
  await area.fill("10,000평");
  await expect(area).toHaveValue("10,000");
  // 휴대폰 숫자 키패드 (소수가 있는 면적이라 decimal)
  await expect(area).toHaveAttribute("inputmode", "decimal");
  await saveButton(page).click();
  await expect(page.getByTestId("toast")).toHaveText("저장했어요");
  const { writes } = await fakeFarm(request);
  expect(writes).toHaveLength(1);
  expect(writes[0].body).toMatchObject({ irrigated_area_m2: 10000 });
});

const CALC_PENDING = {
  requested_at: "2026-08-12T00:00:00Z",
  done_at: null,
  result: null,
};
const CALC_DONE = {
  requested_at: "2026-08-12T00:00:00Z",
  done_at: "2026-08-12T00:03:00Z",
  result: "ok",
};
/** 흙과 뿌리 알약은 「계산 반영 중」만 — 걸리는 시간 · 진행은 저장 바의 진행 부품 (#239). */
const pendingPill = (page: Page) =>
  soilRoot(page).getByText("계산 반영 중", { exact: true });

test("반영 중 → 끝남: 알약 하나, 새로 고침 없이 바뀌고 알림 한 번, 고르던 값은 남는다", async ({
  page,
  request,
}, info) => {
  await seed(request, { farm: FARM_ROW, water: null, calc: CALC_PENDING });
  await page.clock.install({ time: Date.now() });
  await recordToasts(page);
  const asked = watchCalc(page);
  await openSettings(page);

  // 내 농장 값이 없는 동안은 저장된 조합의 값 표 값 (#271) — 알약 없이 「값 표예요」
  await expect(bowlTaw(page)).toHaveText("130톤");
  await expect(bowl(page)).toContainText("물그릇 값 표예요");
  await shot(page, info, "calc-pending");

  // 저장 전에 고르던 값
  const name = page.getByRole("textbox", { name: "농장 이름 (안 써도 돼요)" });
  await name.fill("아랫밭");

  // 아직 반영 중이면 묻기만 하고 화면은 그대로
  await page.clock.runFor(31_000);
  await expect.poll(() => asked.length).toBe(1);
  await expect(bowlTaw(page)).toHaveText("130톤");

  await seed(request, {
    water: { taw_mm: 104, raw_mm: 52 },
    calc: CALC_DONE,
  });
  await page.clock.runFor(30_000);
  await expect(bowl(page)).toContainText("104톤");
  await expect(bowl(page)).toHaveAttribute("data-faded", "false");
  await expect(soilRoot(page)).not.toContainText("계산 반영 중");
  await expect(bowl(page)).toContainText("계산이에요");
  await expect(bowl(page)).not.toContainText("값 표예요");
  await expect(name).toHaveValue("아랫밭");
  await expect.poll(() => calcToasts(page)).toEqual(["새 값으로 바뀌었어요"]);
  await page.screenshot({
    path: info.outputPath("farm-calc-toast.png"),
    animations: "disabled",
  });

  const count = asked.length;
  await page.clock.runFor(120_000);
  expect(asked.length).toBe(count);
  expect(await calcToasts(page)).toEqual(["새 값으로 바뀌었어요"]);
  await shot(page, info, "calc-done");
});

test("반영 중 → 실패: 알림 한 번", async ({ page, request }) => {
  await seed(request, { farm: FARM_ROW, water: null, calc: CALC_PENDING });
  await page.clock.install({ time: Date.now() });
  await recordToasts(page);
  await openSettings(page);
  await expect(bowl(page)).toContainText("물그릇 값 표예요");
  await seed(request, { calc: { ...CALC_DONE, result: "failed" } });
  await page.clock.runFor(31_000);
  await expect
    .poll(() => calcToasts(page))
    .toEqual(["계산하지 못했어요. 설정은 저장돼 있어요"]);
  // 실패해도 값 표 값이 그대로 — 빈 그릇이 아니다
  await expect(bowlTaw(page)).toHaveText("130톤");
});

test("반영 중이 아닌 회원 · 비회원은 계산 상태를 묻지 않고, 알림도 없다", async ({
  page,
  request,
  browser,
}) => {
  await seed(request, {
    farm: FARM_ROW,
    water: { taw_mm: 104, raw_mm: 52 },
    calc: CALC_DONE,
  });
  await page.clock.install({ time: Date.now() });
  await recordToasts(page);
  const asked = watchCalc(page);
  await openSettings(page);
  await expect(bowlTaw(page)).toHaveText("104톤");
  await page.clock.runFor(120_000);
  expect(asked).toEqual([]);
  expect(await calcToasts(page)).toEqual([]);

  const guest = await (
    await browser.newContext({ baseURL: "http://localhost:3101" })
  ).newPage();
  await guest.clock.install({ time: Date.now() });
  const guestAsked = watchCalc(guest);
  for (const path of [SETTINGS, "/farm/crop"]) {
    await guest.goto(`${path}?st=101&crop=apple`);
    await guest.waitForLoadState("networkidle");
    await guest.clock.runFor(120_000);
  }
  expect(guestAsked).toEqual([]);
  expect((await guest.request.get("/auth/farm/calc")).status()).toBe(401);
  await guest.context().close();
});

for (const theme of ["light", "dark"] as const) {
  test(`${theme}-150: 반영 중 알약이 넘치지 않는다 (캡처)`, async ({
    page,
    request,
  }, info) => {
    await seed(request, {
      farm: FARM_ROW,
      water: { taw_mm: 104, raw_mm: 52 },
      calc: CALC_PENDING,
    });
    await page.emulateMedia({ colorScheme: theme });
    await page.addInitScript(() => {
      localStorage.setItem(
        "cropmon-font-scale",
        JSON.stringify({ v: 1, step: "xxlarge", follow: false }),
      );
    });
    await openSettings(page);
    // 알약은 물그릇 상자 안에 들어간다
    const pill = pendingPill(page);
    const box = (await bowl(page).boundingBox())!;
    const inner = (await pill.boundingBox())!;
    expect(inner.x).toBeGreaterThanOrEqual(box.x - 0.5);
    expect(inner.x + inner.width).toBeLessThanOrEqual(box.x + box.width + 0.5);
    await shot(page, info, `calc-open-${theme}-150`);
  });
}

test.describe("알리기 카드를 그대로 두고", () => {
  // 공통 준비가 넣는 "글씨 크기 카드 닫음" 기록을 끈다
  test.use({ showNotice: true });

  test("권하기 카드: 미등록 회원의 물 맨 위(종합의 카드는 알림 센터로 옮김), 닫으면 다시 안 뜬다", async ({
    page,
  }, info) => {
    // 켠 서버의 종합에는 알리기 카드가 없다 (이슈 #240, 결정 0085)
    await signIn(page, "/?st=101&crop=apple");
    await page.waitForLoadState("networkidle");
    await expect(page.getByText(PROMO)).toBeHidden();
    await expect(page.getByText(FONT)).toBeHidden();

    await page.goto("/water?st=101&crop=apple");
    await expect(page.getByText(PROMO)).toBeVisible();
    await expect(
      page
        .locator('[data-notice="farmPromo"]')
        .getByRole("link", { name: "농장 등록", exact: true }),
    ).toHaveAttribute(
      "href",
      `${SETTINGS}?from=${encodeURIComponent("/water?st=101&crop=apple")}`,
    );
    await shot(page, info, "promo-water");

    await page
      .locator('[data-notice="farmPromo"]')
      .getByRole("button", { name: "닫기" })
      .click();
    await expect(page.getByText(PROMO)).toBeHidden();
    await page.reload();
    await page.waitForLoadState("networkidle");
    await expect(page.getByText(PROMO)).toHaveCount(0);
  });
});

test("권하기 카드: 농장을 등록한 회원에게는 없고, 비회원은 /auth/farm 을 부르지 않는다", async ({
  page,
  request,
}) => {
  const asked: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/auth/farm")) asked.push(r.url());
  });
  await page.goto("/?st=101&crop=apple");
  await page.waitForLoadState("networkidle");
  await page.goto("/water?st=101&crop=apple");
  await page.waitForLoadState("networkidle");
  expect(asked).toEqual([]);

  await seed(request, { farm: FARM_ROW });
  await signIn(page, "/water?st=101&crop=apple");
  await expect.poll(() => asked.length).toBeGreaterThan(0);
  await page.waitForLoadState("networkidle");
  await expect(page.getByText(PROMO)).toHaveCount(0);
});

test("사용자 메뉴 '내 농장 설정'은 지금 화면을 from 으로 싣고, 데모 화면의 '내 밭에 맞추기'도 같은 곳", async ({
  page,
}) => {
  await signIn(page, "/water?st=101&crop=apple");
  await page.locator("header").getByRole("button", { name: "내 계정" }).click();
  await sheet(page, "내 계정")
    .getByRole("link", { name: /^농장\/작기 설정/ })
    .click();
  await expect(heading(page, "농장 등록")).toBeVisible();
  expect(new URL(page.url()).searchParams.get("from")).toContain("/water");

  await page.goto("/my-farm");
  await page.getByRole("link", { name: "내 밭에 맞추기 ›" }).click();
  await expect(page).toHaveURL(/\/farm\/settings\?from=%2Fmy-farm$/);
});

for (const theme of ["light", "dark"] as const) {
  for (const step of ["normal", "xxlarge"] as const) {
    const name = `${theme}-${step === "normal" ? 100 : 150}`;
    test(`${name}: 등록 뒤 화면 · 흙과 뿌리 · 펼친 목록이 가로로 넘치지 않는다 (캡처)`, async ({
      page,
      request,
    }, info) => {
      await seed(request, {
        farm: FARM_ROW,
        water: { taw_mm: 130, raw_mm: 65 },
      });
      await page.emulateMedia({ colorScheme: theme });
      await page.addInitScript((s) => {
        localStorage.setItem(
          "cropmon-font-scale",
          JSON.stringify({ v: 1, step: s, follow: false }),
        );
      }, step);
      await openSettings(page);
      await shot(page, info, `matrix-${name}`);
      await pick(page, "관수 방법").click();
      await expect(choices(page, "관수 방법")).toBeVisible();
      await shot(page, info, `matrix-open-${name}`);
    });
  }
}

test("데스크톱 폭: 가운데 창 없이 그 자리에서 펼쳐 고른다", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openSettings(page);
  await pick(page, "관수 방법").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await choices(page, "관수 방법")
    .getByRole("option", { name: /^스프링클러/ })
    .click();
  await expect(pick(page, "관수 방법")).toContainText("스프링클러");
  await expect(choices(page, "관수 방법")).toHaveCount(0);
});

test("주소 후보가 여럿이면 '눌러 골라 주세요' 안내 + 줄마다 「고르기」, 고르기 전에는 등록 버튼이 꺼진 까닭(빠진 것)을 알려 준다 (#269)", async ({
  page,
}) => {
  await openSettings(page);
  await findAddress(page, "춘천시 신북읍 여럿");
  await expect(page.getByText("내 주소를 눌러 골라 주세요")).toBeVisible();
  const rows = page
    .getByRole("list", { name: "찾은 주소" })
    .getByRole("button");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("고르기");

  // 아직 아무것도 안 골랐다 — 꺼진 까닭을 구체적으로
  await expect(saveButton(page, "농장 등록")).toBeDisabled();
  const missing = page.getByTestId("farm-missing");
  await expect(missing).toContainText("주소 — 찾은 주소를 눌러 골라 주세요");
  await expect(missing).toContainText("관측 지점");
  await expect(missing).toContainText("작목·작형");
  await expect(missing).toContainText("관수 면적");
  await expect(page.getByTestId("farm-station")).toHaveText(
    "관측 지점을 골라 주세요",
  );

  // 눌러 고르면 주소 · 지점이 채워지고 빠진 것에서 빠진다
  await rows.first().click();
  await expect(page.getByTestId("farm-station")).toContainText(
    /가까운 관측 지점 · 춘천 101/,
  );
  await expect(missing).not.toContainText("주소 —");
  await expect(missing).not.toContainText("관측 지점 —");
  await expect(missing).toContainText("작목·작형");
});

test("후보가 하나뿐이면 눌러 고르지 않아도 바로 골라진다 (#269)", async ({
  page,
}) => {
  await openSettings(page);
  await findAddress(page, "춘천시 신북읍 천전리");
  await expect(page.getByRole("list", { name: "찾은 주소" })).toHaveCount(0);
  await expect(page.getByTestId("farm-station")).toContainText(
    /가까운 관측 지점 · 춘천 101/,
  );
  await expect(
    page.getByRole("button", { name: "바꾸기", exact: true }),
  ).toBeVisible();
});

test("가까운 관측 지점이 30 km 넘게 멀면 거리와 함께 경고한다 · 가까우면 경고가 없다 (#269)", async ({
  page,
}) => {
  await openSettings(page);
  await findAddress(page, "먼곳");
  await expect(page.getByTestId("farm-station-far")).toContainText(
    /가장 가까운 관측 지점이 \d+\skm 떨어져 있어요/,
  );
  await expect(page.getByTestId("farm-station-far")).toContainText(
    "다를 수 있어요",
  );

  // 가까운 주소로 바꾸면 경고가 사라진다
  await page.getByRole("button", { name: "바꾸기", exact: true }).click();
  await findAddress(page, "춘천시 신북읍 천전리");
  await expect(page.getByTestId("farm-station-far")).toHaveCount(0);
});

const FARM_CALC = {
  requested_at: "2026-08-12T00:00:00Z",
  done_at: "2026-08-12T00:10:00Z",
  result: "ok",
};
const basisGroup = (page: Page) =>
  soilRoot(page).getByRole("group", { name: "물 양 기준" });

test("회원의 큰 숫자는 관수 면적 기준이 기본 — 최대 저장량 · 관수 시작점 · 저장된 값과의 차이가 모두 톤 × 면적 (#271-5)", async ({
  page,
  request,
}, info) => {
  await page.addInitScript(() => localStorage.removeItem("cropmon-bowl-basis"));
  await seed(request, {
    farm: FARM_ROW,
    water: { taw_mm: 104, raw_mm: 52 },
    calc: FARM_CALC,
  });
  await openSettings(page);
  await expect(
    basisGroup(page).getByRole("button", { pressed: true }),
  ).toHaveText("관수 면적 기준");
  // 104 mm × 3,300㎡ ÷ 1,000 = 343.2톤, 52 mm → 171.6톤
  await expect(bowlTaw(page)).toHaveText("343.2톤");
  await expect(bowl(page)).toContainText(
    "토양수분 최대 저장량 (내 밭 3,300㎡)",
  );
  await expect(bowl(page)).toContainText("관수 시작점 (내 밭 3,300㎡) 171.6톤");
  // 「내 밭 전체」 보조 줄과 1,000㎡당 이름은 없다
  await expect(bowl(page)).not.toContainText("내 밭 전체");
  await expect(bowl(page)).not.toContainText("1,000㎡당");
  await shot(page, info, "basis-farm");

  // 흙을 바꾼 미리보기도 같은 면적으로: 104 − 70 = 34 mm → 112.2톤 적음
  await pick(page, "흙의 종류").click();
  await choices(page, "흙의 종류")
    .getByRole("option", { name: /^사양토/ })
    .click();
  await expect(bowlTaw(page)).toHaveText("231톤");
  await expect(page.getByTestId("bowl-saved")).toHaveText(
    "지금 저장된 양토(343.2톤)보다 112.2톤 적어요",
  );
  // 저장 전 면적을 바꾸면 미리보기 숫자도 그 면적으로 (6,600㎡ → 두 배)
  await soilRoot(page).getByRole("button", { name: "모두 기본값으로" }).click();
  await page.getByRole("textbox", { name: "관수 면적" }).fill("6600");
  await expect(bowlTaw(page)).toHaveText("686.4톤");
  await expect(bowl(page)).toContainText(
    "토양수분 최대 저장량 (내 밭 6,600㎡)",
  );
});

test("「1,000㎡ 기준」으로 바꾸면 지금 모양, 이 기기가 기억하고 다시 누르면 돌아온다 (#271-5)", async ({
  page,
  request,
}, info) => {
  // 처음 열 때만 지운다 (새로 고친 뒤에는 기기에 남은 값을 그대로 읽어야 한다)
  await page.addInitScript(() => {
    if (sessionStorage.getItem("basis-reset")) return;
    sessionStorage.setItem("basis-reset", "1");
    localStorage.removeItem("cropmon-bowl-basis");
  });
  await seed(request, {
    farm: FARM_ROW,
    water: { taw_mm: 104, raw_mm: 52 },
    calc: FARM_CALC,
  });
  await openSettings(page);
  await basisGroup(page).getByRole("button", { name: "1,000㎡ 기준" }).click();
  await expect(bowlTaw(page)).toHaveText("104톤");
  await expect(bowl(page)).toContainText("토양수분 최대 저장량 (1,000㎡당)");
  await expect(bowl(page)).toContainText("관수 시작점 (1,000㎡당) 52톤");
  await expect(bowl(page)).toContainText("내 밭 전체 (3,300㎡) 343.2톤");
  await shot(page, info, "basis-unit");
  // 기기에 남는다 (새로 고쳐도)
  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(
    basisGroup(page).getByRole("button", { pressed: true }),
  ).toHaveText("1,000㎡ 기준");
  await expect(bowlTaw(page)).toHaveText("104톤");
  await basisGroup(page)
    .getByRole("button", { name: "관수 면적 기준" })
    .click();
  await expect(bowlTaw(page)).toHaveText("343.2톤");
  expect(
    await page.evaluate(() => localStorage.getItem("cropmon-bowl-basis")),
  ).toBe("farm");
});

test("비회원 · 등록 전은 지금처럼 1,000㎡ 기준이고 기준 고르기도 없다 (#271-5)", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.removeItem("cropmon-bowl-basis"));
  await page.goto(`${SETTINGS}?st=101&crop=apple`);
  await expect(heading(page, "농장/작기 설정")).toBeVisible();
  await expect(bowlTaw(page)).toHaveText("130톤");
  await expect(bowl(page)).toContainText("토양수분 최대 저장량 (1,000㎡당)");
  await expect(basisGroup(page)).toHaveCount(0);
  await openSettings(page); // 로그인했지만 아직 등록 전
  await expect(heading(page, "농장 등록")).toBeVisible();
  // 등록 전에는 면적이 없어 기준 고르기도 없다 (숫자는 작목을 고른 뒤 1,000㎡당)
  await expect(basisGroup(page)).toHaveCount(0);
});
