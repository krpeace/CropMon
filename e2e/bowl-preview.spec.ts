import type { APIRequestContext, Page, TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";

// 저장 전 물그릇 미리보기 (이슈 #238, 결정 0082) — 스위치 "켬" 서버(3101), 휴대폰 390.
// 값은 가짜 farm_bowl_lookup 그대로(사과 양토 1.0 = 130/65 · 사양토 1.0 = 70/35 · 사양토 1.5 = 105/52.5). 가짜 상태가 전역이라 serial.

test.describe.configure({ mode: "serial" });
test.use({ baseURL: "http://localhost:3101" });

const FAKE = "http://127.0.0.1:54321/__fake";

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
const CALC = {
  requested_at: "2026-08-12T00:00:00Z",
  done_at: "2026-08-12T00:10:00Z",
  result: "ok",
};

type Fake = { writes: { method: string; body: Record<string, unknown> }[] };
const fake = async (request: APIRequestContext) =>
  (await request.get(`${FAKE}/farm`)).json() as Promise<Fake>;
const seed = (request: APIRequestContext) =>
  request.post(`${FAKE}/farm`, {
    data: { farm: FARM_ROW, water: { taw_mm: 130, raw_mm: 65 }, calc: CALC },
  });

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

async function open(page: Page) {
  await page.goto(
    `/auth/login?provider=kakao&next=${encodeURIComponent("/farm/settings")}`,
  );
  await page.waitForLoadState("networkidle");
}

/** 「펼침 선택」의 목록 · 칸 전체(안내 글 포함) (#253). */
const choices = (page: Page, name: string) =>
  page.getByRole("listbox", { name, exact: true });
const soilRoot = (page: Page) =>
  page.getByRole("region", { name: "흙과 뿌리" });
const pick = (page: Page, name: string) =>
  soilRoot(page).getByRole("button", { name: new RegExp(`^${name} 고르기`) });

async function shot(page: Page, info: TestInfo, name: string) {
  const over = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(over, `${name}: 가로 넘침`).toBeLessThanOrEqual(0);
  await soilRoot(page).screenshot({
    path: info.outputPath(`bowl-preview-${name}.png`),
  });
}

test("흙 · 뿌리 깊이를 바꾸면 표 값으로 바로, 점선 · 「지금 저장된 양토(…톤)보다 …톤 적어요」, 날짜 줄 대신 다시 계산 안내 (캡처)", async ({
  page,
  request,
}, info) => {
  await seed(request);
  await open(page);
  await expect(page.getByTestId("bowl-taw")).toHaveText("130톤");
  await expect(soilRoot(page)).toContainText("8월 12일 계산이에요");
  await expect(page.getByTestId("bowl-preview-chip")).toHaveCount(0);

  await pick(page, "흙의 종류").click();
  await choices(page, "흙의 종류")
    .getByRole("option", { name: /^사양토/ })
    .click();
  await expect(page.getByTestId("bowl-taw")).toHaveText("70톤");
  await expect(page.getByTestId("bowl")).toHaveAttribute("data-faded", "false");
  await expect(page.getByTestId("bowl-preview-chip")).toHaveText(
    "저장 전 미리보기",
  );
  await expect(page.getByTestId("bowl-ghost")).toBeVisible();
  await expect(page.getByTestId("bowl-saved")).toHaveText(
    "지금 저장된 양토(130톤)보다 60톤 적어요",
  );
  await expect(soilRoot(page)).toContainText(
    "저장하면 이 흙 · 뿌리 깊이로 다시 계산해요",
  );
  await expect(soilRoot(page)).not.toContainText("계산이에요");
  await expect(soilRoot(page)).not.toContainText("저장하면 다시 계산해요");
  await shot(page, info, "soil");

  await pick(page, "뿌리 깊이").click();
  await choices(page, "뿌리 깊이")
    .getByRole("option", { name: /^1\.5 m/ })
    .click();
  await expect(page.getByTestId("bowl-taw")).toHaveText("105톤");
  await expect(page.getByTestId("bowl-saved")).toHaveText(
    "지금 저장된 양토 · 뿌리 깊이 1.0 m(130톤)보다 25톤 적어요",
  );
});

test("표에 없는 조합은 미리보기 없이 지금처럼 흐림 + 「저장하면 다시 계산해요」", async ({
  page,
  request,
}) => {
  await seed(request);
  await open(page);
  await pick(page, "뿌리 깊이").click();
  await choices(page, "뿌리 깊이")
    .getByRole("option", { name: /^0\.8 m/ })
    .click();
  await expect(page.getByTestId("bowl")).toHaveAttribute("data-faded", "true");
  await expect(soilRoot(page)).toContainText("저장하면 다시 계산해요");
  await expect(page.getByTestId("bowl-preview-chip")).toHaveCount(0);
});

test("움직이는 동안에도 숫자 글자는 처음부터 끝 값만", async ({
  page,
  request,
}) => {
  await seed(request);
  await open(page);
  await page.getByTestId("bowl-taw").evaluate((el) => {
    const w = window as unknown as { __taw: string[] };
    w.__taw = [];
    new MutationObserver(() => w.__taw.push(el.textContent ?? "")).observe(el, {
      characterData: true,
      childList: true,
      subtree: true,
    });
  });
  await pick(page, "흙의 종류").click();
  await choices(page, "흙의 종류")
    .getByRole("option", { name: /^사양토/ })
    .click();
  await page.waitForTimeout(800);
  const seen = await page.evaluate(
    () => (window as unknown as { __taw: string[] }).__taw,
  );
  expect(seen.length).toBeGreaterThan(0);
  expect(new Set(seen)).toEqual(new Set(["70톤"]));
});

test("저장하면 점선 · 칩이 없어진다", async ({ page, request }) => {
  await seed(request);
  await open(page);
  await pick(page, "흙의 종류").click();
  await choices(page, "흙의 종류")
    .getByRole("option", { name: /^사양토/ })
    .click();
  await page
    .getByTestId("save-bar")
    .getByRole("button", { name: "저장", exact: true })
    .click();
  await expect(page.getByTestId("toast")).toHaveText("저장했어요");
  await expect(page.getByTestId("bowl-ghost")).toHaveCount(0);
  await expect(page.getByTestId("bowl-preview-chip")).toHaveCount(0);
});

test("작물 공통: 뿌리 깊이 고르기가 숨고 한 줄, 다른 작물로 돌아오면 다시 나오며, 공통으로 바꾼 저장은 뿌리 깊이 빈칸", async ({
  page,
  request,
}) => {
  await seed(request);
  await open(page);
  await pick(page, "뿌리 깊이").click();
  await choices(page, "뿌리 깊이")
    .getByRole("option", { name: /^0\.8 m/ })
    .click();
  await page.getByRole("button", { name: /^작목 · 작형 고르기/ }).click();
  await choices(page, "작목 · 작형")
    .getByRole("option", { name: /^그 밖의 작물/ })
    .click();
  await expect(pick(page, "뿌리 깊이")).toHaveCount(0);
  await expect(soilRoot(page)).toContainText(
    "작물 공통은 뿌리 깊이 0.5 m 로 계산해요",
  );
  await page.getByRole("button", { name: /^작목 · 작형 고르기/ }).click();
  await choices(page, "작목 · 작형")
    .getByRole("option", { name: "사과" })
    .click();
  await expect(pick(page, "뿌리 깊이")).toHaveCount(1);
  await page.getByRole("button", { name: /^작목 · 작형 고르기/ }).click();
  await choices(page, "작목 · 작형")
    .getByRole("option", { name: /^그 밖의 작물/ })
    .click();
  await page
    .getByTestId("save-bar")
    .getByRole("button", { name: "저장", exact: true })
    .click();
  await expect(page.getByTestId("toast")).toHaveText("저장했어요");
  for (const w of (await fake(request)).writes) {
    if ("zr_m" in w.body) expect(w.body.zr_m).toBeNull();
  }
});

test("PC 1280: 물그릇 하나 — 숫자 · 칩이 두 번 읽히지 않는다", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await seed(request);
  await open(page);
  await pick(page, "흙의 종류").click();
  await choices(page, "흙의 종류")
    .getByRole("option", { name: /^사양토/ })
    .click();
  await expect(page.getByRole("region", { name: "흙과 뿌리" })).toHaveCount(1);
  await expect(page.getByTestId("bowl-taw")).toHaveCount(1);
  await expect(page.getByTestId("bowl-preview-chip")).toHaveCount(1);
});

for (const theme of ["light", "dark"] as const) {
  test(`${theme} · 글씨 150%: 미리보기 그릇이 넘치지 않는다 (캡처)`, async ({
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
    await pick(page, "흙의 종류").click();
    await choices(page, "흙의 종류")
      .getByRole("option", { name: /^사양토/ })
      .click();
    await expect(page.getByTestId("bowl-preview-chip")).toBeVisible();
    await shot(page, info, `${theme}-150`);
  });
}
