import { expect, test, type Page } from "./fixtures";

const PAGES = [
  { path: "/", heading: "오늘 춘천은 어떤가요?" },
  { path: "/temperature", heading: "온도" },
  { path: "/sunlight", heading: "햇빛" },
  { path: "/water", heading: "물" },
  { path: "/soil", heading: "토양" },
  { path: "/market", heading: "시세" },
  { path: "/outlook", heading: "관측" },
  { path: "/farminfo", heading: "농사정보" },
  { path: "/pest", heading: "병해충" },
  { path: "/diary", heading: "일지" },
  { path: "/more", heading: "더보기" },
  { path: "/my-farm", heading: "내 농장" },
];

for (const { path, heading } of PAGES) {
  test(`${path} 가 열린다`, async ({ page }) => {
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);

    await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
    await expect(page.getByRole("navigation", { name: "메뉴" })).toBeVisible();
    await expect(page.getByRole("contentinfo")).toContainText(
      "자료 출처: 기상청",
    );
  });
}

test("종합이 아닌 쪽은 아래에 자료·발표·갱신을 보여 준다", async ({ page }) => {
  await page.goto("/soil");
  const meta = page.getByRole("region", { name: "자료 정보" });
  await expect(meta).toContainText("자료");
  await expect(meta).toContainText("발표");
  await expect(meta).toContainText("갱신");
  await expect(meta).toContainText("자료 없음");
});

// 토양·시세 "준비 중" 본문 (이슈 #27, 시안 sSoon). 글은 시안 그대로, DB 읽기는 없다.
const soon = (page: Page) => page.getByRole("region", { name: "준비 중 안내" });

test("토양: 준비 중 본문 — 말풍선·캐릭터·질문·항목 4개·쓸 자료", async ({
  page,
}) => {
  await page.goto("/soil?st=101&crop=apple");
  await expect(
    page.getByText("준비 중", { exact: true }).first(),
  ).toBeVisible();

  const body = soon(page);
  await expect(body).toContainText("준비하고 있어요");
  await expect(body.locator("img").first()).toBeVisible();
  await expect(body).toContainText("이 메뉴가 답할 질문");
  await expect(body).toContainText("“우리 밭은 어떤 흙이고 양분은 어떤가?”");

  const items = body.getByRole("listitem");
  await expect(items).toHaveCount(4);
  await expect(items.nth(0)).toHaveText("1우리 밭 흙의 종류(토성)와 물 빠짐");
  await expect(items.nth(3)).toHaveText("4물 판정에 내 밭 토성을 바로 반영");

  await expect(body).toContainText("쓸 자료");
  await expect(body).toContainText("농촌진흥청 흙토람 (토양 정보)");
  await expect(body).toContainText("지금은 자료 없음");

  // 제목 옆 꼬리표와 자료 상자는 지금처럼
  const meta = page.getByRole("region", { name: "자료 정보" });
  await expect(meta).toContainText("농촌진흥청 흙토람 · 자료 없음");
});

test("시세: 같은 모양에 글만 다르고, 사과/배추에 따라 ①이 바뀐다", async ({
  page,
}) => {
  await page.goto("/market?st=101&crop=apple");
  const body = soon(page);
  await expect(body).toContainText("“지금 얼마에 팔리고, 앞으로 값은?”");
  await expect(body.getByRole("listitem").nth(0)).toContainText(
    "오늘 사과 도매 가격",
  );
  await expect(body).toContainText(
    "aT 농산물유통정보 · 한국농촌경제연구원(KREI) 농업관측",
  );
  await expect(body).toContainText("지금은 자료 없음");

  await page.getByRole("group", { name: "작물" }).getByRole("button").click();
  await page
    .getByRole("listbox", { name: "작물 목록" })
    .getByRole("link", { name: /^배추/ })
    .click();
  await expect(page).toHaveURL(/\/market\?st=101&crop=cabbage$/);
  await expect(soon(page).getByRole("listitem").nth(0)).toContainText(
    "오늘 배추 도매 가격",
  );

  await page.getByRole("group", { name: "작물" }).getByRole("button").click();
  await page
    .getByRole("listbox", { name: "작물 목록" })
    .getByRole("link", { name: /^작물 공통/ })
    .click();
  await expect(page).toHaveURL(/\/market\?st=101&crop=common$/);
  await expect(soon(page).getByRole("listitem").nth(0)).toContainText(
    "오늘 주요 작물 도매 가격",
  );
});

// 새 쪽 넷 (이슈 #145): 시안의 질문·항목·출처 그대로, 자료 상자에 "자료 없음"
const NEW_SOON = [
  {
    path: "/outlook",
    question: "이번 달 재배면적과 작황, 출하는 어떤가?",
    first: "이번 달 사과 재배면적과 작황",
    source: "한국농촌경제연구원(KREI) 농업관측",
  },
  {
    path: "/farminfo",
    question: "이번 주에는 어떤 농사일을 해야 하나?",
    first: "이번 주 작물별 농작업",
    source: "농촌진흥청 주간 농사정보",
  },
  {
    path: "/pest",
    question: "지금 조심해야 할 병해충은?",
    first: "이번 주 병해충 발생 예보",
    source: "농촌진흥청 국가농작물병해충관리시스템(NCPMS)",
  },
  {
    path: "/diary",
    question: "오늘 한 농사일을 어떻게 남길까?",
    first: "날짜별 농작업 기록",
    source: "내 농장 기록",
  },
];

for (const { path, question, first, source } of NEW_SOON) {
  test(`${path}: 준비 중 본문과 자료 상자("자료 없음")`, async ({ page }) => {
    await page.goto(`${path}?st=101&crop=apple`);
    await expect(
      page.getByText("준비 중", { exact: true }).first(),
    ).toBeVisible();
    const body = soon(page);
    await expect(body).toContainText(`“${question}”`);
    await expect(body.getByRole("listitem")).toHaveCount(4);
    await expect(body.getByRole("listitem").nth(0)).toContainText(first);
    await expect(body).toContainText("지금은 자료 없음");
    const meta = page.getByRole("region", { name: "자료 정보" });
    await expect(meta).toContainText(`${source} · 자료 없음`);
    await expect(meta).toContainText("자료 없음");
  });
}

test("그동안 물 판정 보기: 물 화면으로 가고 지역·작물이 남는다", async ({
  page,
}) => {
  await page.goto("/soil?st=136&crop=cabbage");
  await soon(page).getByRole("link", { name: "그동안 물 판정 보기" }).click();
  await expect(page).toHaveURL(/\/water\?st=136&crop=cabbage$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("물");
});

test("준비 중 본문: 1280 폭에서는 두 칸이 나란히", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/soil?st=101&crop=apple");
  const left = await page
    .getByRole("region", { name: "열리면 보여 줄 것" })
    .boundingBox();
  const right = await page
    .getByRole("region", { name: "쓸 자료" })
    .boundingBox();
  expect(left && right).toBeTruthy();
  // 같은 줄(위쪽이 거의 같고), 오른쪽 칸이 왼쪽 칸 오른쪽에 있다
  expect(Math.abs(left!.y - right!.y)).toBeLessThan(4);
  expect(right!.x).toBeGreaterThan(left!.x + left!.width - 1);
});

test("준비 중 본문: 390 폭에서 두 칸이 한 줄로 쌓이고 옆으로 넘치지 않는다", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ["/soil", "/market"]) {
    await page.goto(`${path}?st=101&crop=apple`);
    await expect(soon(page)).toBeVisible();
    const left = await page
      .getByRole("region", { name: "열리면 보여 줄 것" })
      .boundingBox();
    const right = await page
      .getByRole("region", { name: "쓸 자료" })
      .boundingBox();
    expect(right!.y).toBeGreaterThan(left!.y + left!.height - 1);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  }
});

// 파비콘과 홈 화면 아이콘 (이슈 #29)
test("파비콘과 홈 화면 아이콘이 연결되어 있고 이미지로 응답한다", async ({
  page,
  request,
}) => {
  await page.goto("/");

  // <head> 에 rel="icon" 연결이 있고(favicon.ico 와 icon.png), rel="apple-touch-icon" 연결이 있다.
  await expect(page.locator('link[rel="icon"]')).toHaveCount(2);

  const favicon = page.locator('link[rel="icon"][href*="favicon.ico"]');
  const iconPng = page.locator('link[rel="icon"]:not([href*="favicon.ico"])');
  const appleIcon = page.locator('link[rel="apple-touch-icon"]');

  await expect(favicon).toHaveCount(1);
  await expect(iconPng).toHaveCount(1);
  await expect(appleIcon).toHaveCount(1);

  const faviconHref = await favicon.getAttribute("href");
  const iconHref = await iconPng.getAttribute("href");
  const appleHref = await appleIcon.getAttribute("href");

  expect(faviconHref).toBeTruthy();
  expect(iconHref).toBeTruthy();
  expect(appleHref).toBeTruthy();

  // 각 주소로 요청하면 200 이고 content-type 이 이미지다
  for (const href of [faviconHref!, iconHref!, appleHref!]) {
    const res = await request.get(href);
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toMatch(/^image\//);
  }
});

test("다른 쪽(/water)에서도 같은 연결이 나온다", async ({ page }) => {
  await page.goto("/water");

  await expect(page.locator('link[rel="icon"]')).toHaveCount(2);
  await expect(
    page.locator('link[rel="icon"][href*="favicon.ico"]'),
  ).toHaveCount(1);
  await expect(
    page.locator('link[rel="icon"]:not([href*="favicon.ico"])'),
  ).toHaveCount(1);
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveCount(1);
});

// 내 농장 미리보기 (이슈 #31)
test.describe("내 농장 데모 화면 (정적 미리보기)", () => {
  test("기본 상태: 지점 101 사과 양토 판정, 배지, 주소 매칭, 자료 상자", async ({
    page,
  }) => {
    await page.goto("/my-farm");

    // 기본 제목 & 배지
    await expect(
      page.getByText("오늘은 괜찮아요, 내일 물 주세요"),
    ).toBeVisible();
    await expect(page.getByText("내일 관수 필요")).toBeVisible();

    // 주소 입력 기본값 및 피드백
    const addrInput = page.getByPlaceholder("예: 홍천군 내촌면");
    await expect(addrInput).toHaveValue("홍천군 내촌면");
    await expect(
      page.getByText("가까운 관측 지점: 춘천(101) · 약 18.0 km · 자동 연결"),
    ).toBeVisible();

    // 자료 상자
    const meta = page.getByRole("region", { name: "자료 정보" });
    await expect(meta).toContainText("기상청 ASOS 춘천(101) · 내 밭 기록(CSV)");
    await expect(meta).toContainText("미리보기");
  });

  test("흙을 사토로 변경하면 '오늘 물 주세요'로 바뀐다", async ({ page }) => {
    await page.goto("/my-farm");
    await page.getByRole("button", { name: /^사토/ }).click();

    await expect(page.getByText("오늘 물 주세요")).toBeVisible();
    await expect(page.getByText("관수 필요")).toBeVisible();
  });

  test("작물을 배추로 변경하면 카드가 바뀐다", async ({ page }) => {
    await page.goto("/my-farm");
    await page.getByRole("button", { name: "배추" }).click();

    // 배추 선택 시 카드의 맥락 문구에 '배추' 포함
    await expect(page.getByText("춘천 · 양토 · 배추")).toBeVisible();
  });

  test("주소를 태백시로 변경하면 거리와 자료 상자가 바뀐다", async ({
    page,
  }) => {
    await page.goto("/my-farm");
    const addrInput = page.getByPlaceholder("예: 홍천군 내촌면");
    await addrInput.fill("태백시");

    await expect(
      page.getByText("가까운 관측 지점: 태백(216) · 약 19.4 km · 자동 연결"),
    ).toBeVisible();

    const meta = page.getByRole("region", { name: "자료 정보" });
    await expect(meta).toContainText("기상청 ASOS 태백(216) · 내 밭 기록(CSV)");
  });

  test("엉뚱한 주소 입력 시 안내 문구를 보여준다", async ({ page }) => {
    await page.goto("/my-farm");
    const addrInput = page.getByPlaceholder("예: 홍천군 내촌면");
    await addrInput.fill("서울시 종로구 세종대로");

    await expect(
      page.getByText("가까운 지점을 찾지 못했어요. 시·군 이름을 넣어 보세요"),
    ).toBeVisible();
  });

  test("예시 파일로 보기 클릭 시 리포트가 열리고, 다시 올리기로 지워진다", async ({
    page,
  }) => {
    await page.goto("/my-farm");

    // 초기 상태: 업로드 안내 및 예시 보기 버튼
    await expect(page.getByText("스마트팜 CSV 올리기")).toBeVisible();
    const exampleBtn = page.getByRole("button", { name: "예시 파일로 보기" });
    await expect(exampleBtn).toBeVisible();

    // 예시 파일 보기 클릭
    await exampleBtn.click();

    // 리포트 노출
    await expect(
      page.getByText("스마트팜_관수기록_2026.csv (예시)"),
    ).toBeVisible();
    await expect(page.getByText(/물 줄 때를.*맞췄어요/)).toBeVisible();
    await expect(page.getByText("물 준 횟수")).toBeVisible();
    await expect(page.getByText("모두 준 물")).toBeVisible();
    await expect(page.getByText("달마다 준 물 (톤/1,000㎡)")).toBeVisible();
    await expect(
      page.getByText(
        "비 온 다음 날 물을 준 날이 3일 있었어요. 이런 날은 건너뛰어도 괜찮아요.",
      ),
    ).toBeVisible();

    // 다시 올리기 클릭
    await page.getByRole("button", { name: "다시 올리기" }).click();

    // 리포트 닫히고 원래 상태 복귀
    await expect(page.getByText("스마트팜 CSV 올리기")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "예시 파일로 보기" }),
    ).toBeVisible();
  });

  test("390px 모바일 폭에서 가로 스크롤 넘침이 없다", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/my-farm");

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

// 「준비 중」 화면의 메뉴별 캐릭터 (이슈 #250, 결정 0087). 대표님 그림 여섯 장, 못 읽으면 지금 도깨비.
const CHARACTERS = [
  ["/outlook", "observe"],
  ["/market", "price"],
  ["/farminfo", "info"],
  ["/pest", "pest"],
  ["/soil", "soil"],
  ["/diary", "log"],
] as const;

const character = (page: Page) => soon(page).getByTestId("soon-character");

/** 그림 상자가 말풍선 · 아래 글 상자와 겹치지 않고, 옆으로 넘치지 않는다. */
async function expectClear(page: Page, label: string) {
  const img = (await character(page).boundingBox())!;
  const bubble = (await soon(page).getByText("준비하고 있어요").boundingBox())!;
  const below = (await soon(page)
    .getByText("이 메뉴가 답할 질문")
    .boundingBox())!;
  expect(img.y, `${label}: 말풍선과 겹침`).toBeGreaterThanOrEqual(
    bubble.y + bubble.height - 0.5,
  );
  expect(below.y, `${label}: 아래 글과 겹침`).toBeGreaterThanOrEqual(
    img.y + img.height - 0.5,
  );
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(overflow, `${label}: 가로 넘침`).toBeLessThanOrEqual(0);
}

const loaded = (page: Page) =>
  expect
    .poll(() =>
      character(page).evaluate(
        (img: HTMLImageElement) => img.complete && img.naturalWidth > 0,
      ),
    )
    .toBe(true);

for (const [path, image] of CHARACTERS) {
  test(`${path}: 메뉴별 캐릭터 ${image} 그림이 160 칸에 보인다`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${path}?st=101&crop=apple`);
    await expect(character(page)).toHaveAttribute(
      "src",
      new RegExp(`${image}\.webp`),
    );
    await expect(character(page)).toHaveAttribute("alt", "");
    // 불러오는 동안 자리가 흔들리지 않게 크기를 정해 둔다
    await expect(character(page)).toHaveAttribute("width", "160");
    await expect(character(page)).toHaveAttribute("height", "160");
    await loaded(page);
    const box = (await character(page).boundingBox())!;
    expect(Math.round(box.width)).toBe(160);
    expect(Math.round(box.height)).toBe(160);
    await expectClear(page, path);
  });
}

test("준비 중 캐릭터: 그림을 못 읽으면 지금 도깨비(mon.png)로", async ({
  page,
}) => {
  await page.route(/brand(%2F|\/)menu(%2F|\/)/, (route) => route.abort());
  await page.goto("/market?st=101&crop=apple");
  await expect(character(page)).toHaveAttribute("src", /mon\.png/);
  await loaded(page);
  const box = (await character(page).boundingBox())!;
  expect(Math.round(box.width)).toBe(104);
});

for (const theme of ["light", "dark"] as const) {
  for (const step of ["normal", "xxlarge"] as const) {
    test(`준비 중 캐릭터 ${theme} · ${step}: 여섯 화면이 겹침 · 넘침 없음 (캡처)`, async ({
      page,
    }, info) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.emulateMedia({ colorScheme: theme });
      await page.addInitScript((s) => {
        localStorage.setItem(
          "cropmon-font-scale",
          JSON.stringify({ v: 1, step: s, follow: false }),
        );
      }, step);
      for (const [path, image] of CHARACTERS) {
        await page.goto(`${path}?st=101&crop=apple`);
        await loaded(page);
        await expectClear(page, `${theme} ${step} ${path}`);
        await page.screenshot({
          path: info.outputPath(`soon-${image}-${theme}-${step}.png`),
        });
      }
    });
  }
}
