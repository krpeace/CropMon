import { e2eToday, expect, test, type Page } from "./fixtures";

// 가짜 Supabase(e2e/fake-supabase.mjs) 자료로 본다. 춘천(101)은 자료가 있고, 태백(216)은 오류를 돌려준다.

const now = (page: Page) =>
  page.getByRole("region", { name: "지금 토양 상태" });
const outlook = (page: Page) =>
  page.getByRole("region", { name: "앞으로 3일" });

test("물: 지금 상태·앞으로 3일·작기 돌아보기·자료 상자가 DB 값으로 보인다", async ({
  page,
}) => {
  await page.goto("/water?st=101&crop=apple");
  await expect(now(page)).toContainText("① 지금 토양 상태");
  await expect(now(page)).toContainText("오늘은 괜찮아요, 내일 물 주세요");
  await expect(now(page)).toContainText("내일 관수 필요");
  await expect(now(page)).toContainText("부족한 물 50.7톤 / 관수 시작점 65톤");
  await expect(now(page)).toContainText("관수 시작점까지 14.3톤 남았어요");

  await expect(outlook(page)).toContainText("02시 예보 기준");
  await expect(outlook(page)).toContainText("관수 필요 예상일 내일");
  await expect(outlook(page)).toContainText(
    "권장 관수량 1,000㎡당 66.1톤 (공급 69.6톤)",
  );
  await expect(outlook(page)).toContainText("글피");
  await expect(outlook(page)).toContainText("참고");

  const season = page.getByRole("region", { name: /작기 돌아보기/ });
  await expect(season).toContainText("월별 요약");
  // 사과 작기는 2월 1일부터(가짜 자료). 오늘이 2월 1일 이전이면 1월 중 작기 안인 날이 있어 1월 줄이 휴면기만이 아니다.
  if (e2eToday().slice(5) > "02-01") {
    await expect(season.getByRole("row", { name: /^1월/ })).toContainText(
      "휴면기",
    );
  }

  const meta = page.getByRole("region", { name: "자료 정보" });
  await expect(meta).toContainText("02시 단기예보");
  await expect(meta).toContainText("기상청 ASOS 춘천(101)");
});

test("물: 재배 방식을 바꾸면 주소창에 남고, 지역을 바꿔도 유지된다", async ({
  page,
}) => {
  await page.goto("/water?st=101&crop=apple");
  const kc = page.getByRole("group", { name: "재배 방식" });
  await expect(
    kc.getByRole("link", { name: /초생 재배, 서리 지역/ }),
  ).toHaveAttribute("aria-current", "true");
  await kc.getByRole("link", { name: "청경 재배, 서리 지역" }).click();
  await expect(page).toHaveURL(/\/water\?st=101&crop=apple&kc=1$/);
  await expect(
    kc.getByRole("link", { name: "청경 재배, 서리 지역" }),
  ).toHaveAttribute("aria-current", "true");
  await page
    .getByRole("group", { name: "지역" })
    .getByRole("link", { name: "태백" })
    .click();
  await expect(page).toHaveURL(/\/water\?st=216&crop=apple&kc=1$/);
});

test("물: 전날로 가면 그날 관측값으로 보고, 오늘로 돌아온다", async ({
  page,
}) => {
  await page.goto("/water?st=101&crop=apple");
  await page.getByRole("link", { name: "전날" }).click();
  await expect(page).toHaveURL(/&d=\d{4}-\d{2}-\d{2}$/);
  await expect(now(page)).toContainText("관측 물수지");
  await expect(outlook(page)).toContainText("다음날");
  await page.getByRole("link", { name: "오늘로" }).click();
  await expect(page).toHaveURL(/\/water\?st=101&crop=apple$/);
  await expect(outlook(page)).toContainText("02시 예보 기준");
});

test("물: 작기가 아니면 다음 작기 안내", async ({ page }) => {
  await page.goto("/water?st=101&crop=cabbage");
  await expect(now(page)).toContainText("배추 작기가 아니에요");
  await expect(now(page)).toContainText("정식부터 물을 계산해요");
});

test("물: DB가 오류를 주면 멈추지 않고 '자료 없음'과 이유", async ({
  page,
}) => {
  const response = await page.goto("/water?st=216&crop=apple");
  expect(response?.status()).toBe(200);
  await expect(now(page)).toContainText("자료 없음");
  await expect(now(page)).toContainText("물 자료를 불러오지 못했어요");
  await expect(now(page)).not.toContainText("DB");
  await expect(page.getByRole("region", { name: "자료 정보" })).toContainText(
    "자료 없음",
  );
});

test("물: 휴대폰 폭(390)에서 옆으로 넘치지 않는다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/water?st=101&crop=apple");
  await expect(now(page)).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("물: 춘천 밖 예보 지점은 예보 범위가 검증 전이라고 알린다 (대표 진주 192 및 대표 밖 강릉 105, #103)", async ({
  page,
}) => {
  // 대표 10곳 중 춘천 외 지점 (진주 192)
  await page.goto("/water?st=192&crop=apple");
  await expect(outlook(page)).toContainText("02시 예보 기준");
  await expect(outlook(page)).toContainText("춘천 값을 빌려 써서 아직 검증 전");

  // 대표 밖 87곳 지점 (강릉 105)
  await page.goto("/water?st=105&crop=apple");
  await expect(outlook(page)).toContainText("02시 예보 기준");
  await expect(outlook(page)).toContainText("춘천 값을 빌려 써서 아직 검증 전");

  // 검증 완료 지점 (춘천 101)
  await page.goto("/water?st=101&crop=apple");
  await expect(outlook(page)).toContainText("02시 예보 기준");
  await expect(outlook(page)).not.toContainText("검증 전");
});

test("물(작물 공통): 토양 물 상태 카드·건조 예상일·토양 변경·추정값·겨울철·390폭", async ({
  page,
}) => {
  await page.goto("/water?st=101&crop=common");

  await expect(now(page)).toContainText("보통");
  await expect(now(page)).toContainText("토양 속 남은 물 48%");
  await expect(now(page)).toContainText(
    "남은 물 31.2 / 토양수분 최대 저장량 65톤",
  );
  await expect(now(page)).toContainText(
    "물이 줄고 있지만 아직 부족하지 않아요.",
  );
  await expect(now(page)).toContainText(
    "비가 오지 않으면 약 6일 뒤 건조 단계에 들어가요.",
  );
  await expect(now(page)).toContainText("최근 7일: 비 3 mm · 증발 수요 24톤");
  await expect(
    page.getByText(
      "※ 작물과 관계없이 겉토양 50 cm만 본 값이에요. 작물별 관수 판단은 작물을 고르세요.",
    ),
  ).toBeVisible();
  await expect(outlook(page)).toContainText(
    "작물 공통은 앞으로 3일 전망을 아직 제공하지 않아요.",
  );

  // 토양을 사토로 바꾸면 값이 바뀐다
  await now(page)
    .getByRole("button", { name: /계산에 쓴 토양: 양토/ })
    .click();
  const soilList = now(page).getByRole("listbox", { name: "토양 고르기" });
  await expect(
    soilList.getByRole("option", { name: /사질식양토.*추정값/ }),
  ).toBeVisible();
  await soilList.getByRole("option", { name: /^사토$/ }).click();

  await expect(page).toHaveURL(/\/water\?st=101&crop=common&soil=sand$/);
  await expect(now(page)).toContainText("건조");
  await expect(now(page)).toContainText("토양 속 남은 물 20%");
  await expect(now(page)).toContainText(
    "남은 물 6 / 토양수분 최대 저장량 30톤",
  );

  // 추정값 토양(사질식양토)을 고르면 '추정값' 배지와 Saxton & Rawls 문구가 보인다
  await now(page)
    .getByRole("button", { name: /계산에 쓴 토양: 사토/ })
    .click();
  await now(page)
    .getByRole("listbox", { name: "토양 고르기" })
    .getByRole("option", { name: /^사질식양토/ })
    .click();
  await expect(page).toHaveURL(
    /\/water\?st=101&crop=common&soil=sandy_clay_loam$/,
  );
  await expect(
    now(page).getByRole("button", {
      name: /계산에 쓴 토양: 사질식양토.*추정값/,
    }),
  ).toBeVisible();
  await expect(
    page.getByText(/Saxton & Rawls \(2006\) 식으로 추정한 값이에요/),
  ).toBeVisible();

  // 겨울 날짜(1월)로 가면 '겨울철' 판정이 나온다
  // (올해 1월 1일: 가짜 자료는 어제만 겨울철이 아니므로 1월 1일은 늘 겨울철)
  await page.goto(
    `/water?st=101&crop=common&d=${e2eToday().slice(0, 4)}-01-01`,
  );
  await expect(now(page)).toContainText("겨울철");
  await expect(now(page)).toContainText("12~2월은 판정하지 않아요.");

  // 휴대폰 폭(390)에서 옆으로 넘치지 않는다
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/water?st=101&crop=common");
  await expect(now(page)).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

// 작기 돌아보기 그래프: 따라 보기 (이슈 #46). 위 칸(data-plot="top")의 안쪽이 날짜 칸이 깔린 자리다.
const seasonPlot = async (page: Page) => {
  const top = page
    .getByRole("region", { name: /작기 돌아보기/ })
    .locator('[data-plot="top"]');
  await top.scrollIntoViewIfNeeded();
  const box = (await top.boundingBox())!;
  return box;
};

test("물: 작기 그래프에 마우스를 올리면 그날 값 상자가 따라오고, 벗어나면 사라지고, 누르면 그날로 간다", async ({
  page,
}) => {
  await page.goto("/water?st=101&crop=apple");
  const box = await seasonPlot(page);
  const tip = page.getByRole("tooltip");
  await expect(tip).toHaveCount(0);

  // 왼쪽 끝 = 첫날(1월 1일), 사과는 휴면기
  await page.mouse.move(box.x + 1, box.y + box.height / 2);
  await expect(tip).toContainText("1월 1일");
  await expect(tip).toContainText("휴면기");
  await expect(tip).toContainText("기준 증발산");
  await expect(tip).toContainText("부족한 물");
  await expect(tip.getByRole("link")).toHaveCount(0);

  // 오른쪽 절반에서는 상자가 왼쪽으로 뒤집혀 그래프 안에 머문다
  await page.mouse.move(box.x + box.width * 0.9, box.y + box.height / 2);
  await expect(tip).not.toContainText("1월 1일");
  await expect(tip).toContainText("부족한 물");
  const t = (await tip.boundingBox())!;
  expect(t.x + t.width).toBeLessThanOrEqual(box.x + box.width + 26);

  await page.mouse.move(box.x + box.width / 2, 5);
  await expect(tip).toHaveCount(0);

  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page).toHaveURL(/&d=\d{4}-\d{2}-\d{2}$/);
});

test.describe("물: 작기 그래프 (휴대폰)", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });

  test("탭하면 값 상자가 고정되고, '이 날 보기'를 눌러야 그날로 간다", async ({
    page,
  }) => {
    await page.goto("/water?st=101&crop=apple");
    const box = await seasonPlot(page);
    const tip = page.getByRole("tooltip");

    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await expect(tip).toContainText("부족한 물");
    const go = tip.getByRole("link", { name: /물 화면 보기/ });
    await expect(go).toContainText("이 날 보기");
    await expect(page).toHaveURL(/\/water\?st=101&crop=apple$/);

    await go.click();
    await expect(page).toHaveURL(/&d=\d{4}-\d{2}-\d{2}$/);
  });
});

// 작물 공통 ③ 작기 돌아보기 (이슈 #45): 사과·배추 그래프 틀을 다시 쓴다.
const commonSeason = (page: Page) =>
  page.getByRole("region", { name: /작기 돌아보기/ });

test("물(작물 공통): ③ 그래프에 기준선 글자·범례·오른쪽 남은 물 눈금이 보인다", async ({
  page,
}) => {
  await page.goto("/water?st=101&crop=common");
  const season = commonSeason(page);
  await expect(season).toBeVisible();
  await expect(season.getByText("건조 시작", { exact: true })).toBeVisible();
  await expect(
    season.getByText("매우 건조 시작", { exact: true }),
  ).toBeVisible();
  await expect(season).toContainText("건조 시작 (남은 물 60%)");
  await expect(season).toContainText("매우 건조 시작 (남은 물 30%)");
  for (const t of ["100%", "60%", "30%", "0%"]) {
    await expect(season.getByText(t, { exact: true })).toBeVisible();
  }
  await expect(season).toContainText("증발 수요");
  await expect(season).not.toContainText("작물이 쓴 물");
  await expect(
    season.getByText("※ 작물과 관계없이 겉토양 50 cm만 본 값이에요."),
  ).toBeVisible();
  // 월별 요약은 ETc·관수 필요 일수 칸을 뺀다
  await expect(season.getByRole("columnheader")).toHaveText([
    "월",
    "증발 수요ETo",
    "비",
  ]);
});

test("물(작물 공통): 마우스를 올리면 ETc 없는 값 상자가 뜨고, 누르면 ① 카드가 그날로 바뀐다", async ({
  page,
}) => {
  await page.goto("/water?st=101&crop=common");
  const top = commonSeason(page).locator('[data-plot="top"]');
  await top.scrollIntoViewIfNeeded();
  const box = (await top.boundingBox())!;
  const tip = page.getByRole("tooltip");

  // 왼쪽 끝 = 1월 1일 (겨울철)
  await page.mouse.move(box.x + 1, box.y + box.height / 2);
  await expect(tip).toContainText("1월 1일");
  await expect(tip).toContainText("겨울철");
  await expect(tip).toContainText("증발 수요");
  await expect(tip).not.toContainText("작물이 쓴 물");

  // 오른쪽 끝 근처 = 어제 (설정값 그대로: DB 33.8 mm → 33.8톤, 남은 물 48%)
  await page.mouse.move(box.x + box.width - 1, box.y + box.height / 2);
  await expect(tip).toContainText("33.8톤 / 건조 시작 26톤");
  await expect(tip).toContainText("흙 속 남은 물");
  await expect(tip).toContainText("48%");

  // 누르면 그날로 간다 (주소에 &d=)
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page).toHaveURL(/&d=\d{4}-\d{2}-\d{2}$/);
  await expect(now(page)).toContainText("관측 물수지");
});

test("물(작물 공통): 추정 토성이면 ③에도 '추정값'이 붙는다", async ({
  page,
}) => {
  await page.goto("/water?st=101&crop=common&soil=sandy_clay_loam");
  await expect(commonSeason(page)).toContainText("토양: 사질식양토 (추정값)");
  await page.goto("/water?st=101&crop=common&soil=loam");
  await expect(commonSeason(page)).not.toContainText("추정값");
});

test.describe("물(작물 공통): ③ 그래프 (휴대폰, 다크)", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    colorScheme: "dark",
  });

  test("390 폭에서 옆으로 넘치지 않고, 탭하면 값 상자가 고정된다", async ({
    page,
  }) => {
    await page.goto("/water?st=101&crop=common");
    await expect(commonSeason(page)).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);

    const box = await seasonPlot(page);
    await page.touchscreen.tap(box.x + box.width * 0.8, box.y + box.height / 2);
    await expect(page.getByRole("tooltip")).toContainText("흙 속 남은 물");
    await expect(page).toHaveURL(/\/water\?st=101&crop=common$/);
  });
});

test("물: filled=true 지점은 '추정 포함' 배지·안내를 보여 주고, CropMon 소개에 정정 한계를 남긴다", async ({
  page,
}) => {
  await page.goto("/water?st=189&crop=apple");
  await expect(now(page)).toContainText("어제까지 기준 (추정 포함)");
  await expect(now(page)).toContainText("추정 포함");
  await expect(now(page)).toContainText("어제 (추정 포함)");
  await expect(now(page)).toContainText(
    "최근 기상 자료 중 빠진 날이 있어 일부를 추정해 계산한 값이에요. 자료가 들어오면 바뀔 수 있어요.",
  );

  await page.goto("/water?st=189&crop=common");
  await expect(now(page)).toContainText("어제까지 기준 (추정 포함)");
  await expect(now(page)).toContainText("추정 포함");
  await expect(now(page)).toContainText(
    "최근 기상 자료 중 빠진 날이 있어 일부를 추정해 계산한 값이에요. 자료가 들어오면 바뀔 수 있어요.",
  );

  await page.getByRole("button", { name: "CropMon 소개" }).click();
  await expect(
    page.getByText(
      "기상청 자료가 뒤늦게 수정·회수되면 기준 날짜가 실제와 하루 어긋날 수 있어요.",
    ),
  ).toBeVisible();
});

test("물: 출발일 filled=true 지점은 앞으로 3일·작기 그래프 범례·툴팁에도 '추정 포함'이 보인다", async ({
  page,
}) => {
  await page.goto("/water?st=146&crop=apple");
  await expect(now(page)).toContainText("추정 포함");
  await expect(outlook(page)).toContainText("추정 포함");
  await expect(outlook(page)).toContainText(
    "최근 기상 자료 중 빠진 날이 있어 추정이 포함된 값에서 이어 계산했어요. 자료가 들어오면 바뀔 수 있어요.",
  );

  const season = page.getByRole("region", { name: /작기 돌아보기/ });
  await expect(season).toContainText("추정 포함");
  await expect(season).toContainText(
    "음영 구간은 최근 기상 자료 일부가 빠져 추정이 포함된 날이에요. 자료가 들어오면 바뀔 수 있어요.",
  );

  const box = await seasonPlot(page);
  const tip = page.getByRole("tooltip");
  // 오른쪽 끝(어제, filled=true)에 마우스를 올리면 툴팁에도 추정 포함 배지
  await page.mouse.move(box.x + box.width - 2, box.y + box.height / 2);
  await expect(tip).toContainText("추정 포함");
  // 왼쪽 끝(1월 1일, 휴면기)에서는 추정 포함 배지를 보이지 않는다
  await page.mouse.move(box.x + 1, box.y + box.height / 2);
  await expect(tip).toContainText("휴면기");
  await expect(tip).not.toContainText("추정 포함");

  await page.goto("/water?st=189&crop=common");
  await expect(season).toContainText(
    "음영 구간은 최근 기상 자료 일부가 빠져 추정이 포함된 날이에요. 자료가 들어오면 바뀔 수 있어요.",
  );
  const soilBox = await seasonPlot(page);
  await page.mouse.move(
    soilBox.x + soilBox.width - 2,
    soilBox.y + soilBox.height / 2,
  );
  await expect(tip).toContainText("추정 포함");
});
