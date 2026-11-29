import { e2eNow, expect, test, type Page } from "./fixtures";

const main = (page: Page) => page.getByRole("main");

/** 자동 전환을 멈춰 두고 본다. */
async function openHome(page: Page, query: string) {
  await page.goto(`/${query}`);
  await page.getByRole("button", { name: "자동 전환 중지" }).click();
}

// 물 판정·적산온도·적산일사 모두 가짜 Supabase(e2e/fake-supabase.mjs) 값이다.

test("종합: 물·온도·햇빛 카드는 DB 값, 준비 중 카드", async ({ page }) => {
  await openHome(page, "?st=101&crop=apple");
  await expect(main(page)).toContainText("02시 단기예보");

  const water = main(page).getByRole("link", { name: /^물/ });
  await expect(water).toContainText("내일 관수 필요");
  await expect(water).toContainText("오늘은 괜찮아요, 내일 물 주세요");
  await expect(water).toContainText("부족한 물 50.7톤 / 관수 시작점 65톤");

  const temp = main(page).getByRole("link", { name: /^온도/ });
  await expect(temp).toContainText("평년보다 +192℃");
  await expect(temp).toContainText("적산온도 4,165 / 평년 3,973℃");
  const sun = main(page).getByRole("link", { name: /^햇빛/ });
  await expect(sun).toContainText("올해 햇빛은 평년의 96%");
  await expect(sun).toContainText("적산일사 3,218 / 평년 3,352 MJ/m²");
  await expect(main(page).getByRole("link", { name: /^토양/ })).toContainText(
    "준비 중",
  );
  await expect(main(page).getByRole("link", { name: /^시세/ })).toContainText(
    "지금 얼마에 팔리고, 앞으로 값은?",
  );
});

test("종합: 카드를 누르면 고른 지역·작물 그대로 그 메뉴로 간다", async ({
  page,
}) => {
  await openHome(page, "?st=136&crop=cabbage");
  await main(page).getByRole("link", { name: /^물/ }).click();
  await expect(page).toHaveURL(/\/water\?st=136&crop=cabbage$/);
});

test("종합: 전국 표에서 줄을 누르면 그 지역으로 바뀐다", async ({ page }) => {
  await openHome(page, "?st=101&crop=apple");
  const table = page.getByRole("region", { name: "전국 물·기상·생육 종합" });
  await expect(table.getByRole("link")).toHaveCount(10);

  // 춘천은 예보가 있어 앞으로 3일 점, 수원은 관측만 (예보 준비 중), 안동은 자료 없음
  await expect(table.getByRole("link", { name: /^춘천/ })).not.toContainText(
    "예보 준비 중",
  );
  await expect(table.getByRole("link", { name: /^수원/ })).toContainText(
    "예보 준비 중",
  );
  await expect(table.getByRole("link", { name: /^안동/ })).toContainText(
    "자료 없음",
  );

  await table.getByRole("link", { name: /^수원/ }).click();
  await expect(page).toHaveURL(/\/\?st=119&crop=apple$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "오늘 수원 사과는 어떤가요?",
  );
  const water = main(page).getByRole("link", { name: /^물/ });
  await expect(water).toContainText("어제까지 관측 기준");
  await expect(water).not.toContainText("3일 동안");
});

test("종합: 자료가 없는 지역은 '자료 없음', 작기가 아니면 안내", async ({
  page,
}) => {
  await openHome(page, "?st=136&crop=apple");
  await expect(main(page).getByRole("link", { name: /^물/ })).toContainText(
    "이 지역의 물 판정 자료가 아직 없어요",
  );
  await openHome(page, "?st=101&crop=cabbage");
  await expect(main(page).getByRole("link", { name: /^물/ })).toContainText(
    "배추 작기가 아니에요",
  );
});

test("종합: '내 밭 단위로 보고 싶다면'을 누르면 내 농장 미리보기로 간다", async ({
  page,
}) => {
  await openHome(page, "?st=101&crop=apple");
  await page.getByRole("link", { name: /내 밭 단위로 보고 싶다면/ }).click();
  await expect(page).toHaveURL(/\/my-farm\?st=101&crop=apple$/);
});

// 예전에는 시안 값(measuresSunlight)으로 태백을 "재지 않는 지점"으로 보았다. 이제 DB 기준이다 (결정 0016·0017).
test("종합: 태백도 DB 에 일사 자료가 있으면 햇빛 카드에 보인다", async ({
  page,
}) => {
  await openHome(page, "?st=216&crop=apple");
  await expect(main(page).getByRole("link", { name: /^햇빛/ })).toContainText(
    "올해 햇빛은 평년의 105%",
  );
});

test("종합: 카드와 전국 표에 '예시' 글자가 없고, 생육 칸은 DB 값", async ({
  page,
}) => {
  await openHome(page, "?st=101&crop=apple");
  await expect(main(page)).not.toContainText("예시");
  const table = page.getByRole("region", { name: "전국 물·기상·생육 종합" });
  const chuncheon = table.getByRole("link", { name: /^춘천/ });
  await expect(chuncheon).toContainText("+192℃");
  await expect(chuncheon).toContainText("96%");
  // 광주는 평년보다 늦고, 진주는 일사 자료(sun_series_daily)가 없다
  await expect(table.getByRole("link", { name: /^광주/ })).toContainText(
    "-50℃",
  );
  // 태백: 작은 차이도 숫자로 보인다
  await expect(table.getByRole("link", { name: /^태백/ })).toContainText(
    "+50℃",
  );
  await expect(table.getByRole("link", { name: /^진주/ })).toContainText(
    "자료 없음",
  );
});

test("종합: 햇빛 자료가 없는 지점은 회색 '자료 없음' (진주)", async ({
  page,
}) => {
  await openHome(page, "?st=192&crop=apple");
  const sun = main(page).getByRole("link", { name: /^햇빛/ });
  await expect(sun).toContainText("자료 없음");
  await expect(sun).toContainText("진주 관측소의 햇빛 자료가 없어요");
});

test("종합(작물 공통): 첫 질문·물 카드·전국 표가 토양 물 상태로 나온다", async ({
  page,
}) => {
  await openHome(page, "?st=101&crop=common");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "오늘 춘천은 어떤가요?",
  );
  const water = main(page).getByRole("link", { name: /^물/ });
  await expect(water).toContainText("보통");
  await expect(water).toContainText("토양 속 남은 물 48%");
  await expect(water).toContainText(
    "양토 기준 · 남은 물 31.2 / 토양수분 최대 저장량 65톤",
  );

  const table = page.getByRole("region", { name: "전국 물·기상·생육 종합" });
  await expect(table).toContainText("남은 물 / 토양수분 최대 저장량");
  const chuncheon = table.getByRole("link", { name: /^춘천/ });
  await expect(chuncheon).toContainText("보통");
  await expect(chuncheon).toContainText("31.2 / 65톤");
});

test("종합: filled=true 물·토양 카드 '추정 포함'과 어제 이전 적산 기준일 안내 (서귀포 189)", async ({
  page,
}) => {
  const threeDaysAgo = new Date(e2eNow() + 9 * 3_600_000 - 3 * 86_400_000);
  const expectedDateNote = `${threeDaysAgo.getUTCMonth() + 1}월 ${threeDaysAgo.getUTCDate()}일까지의 값이에요`;

  await openHome(page, "?st=189&crop=apple");
  await expect(main(page)).toContainText("어제까지 추정 포함");

  const water = main(page).getByRole("link", { name: /^물/ });
  await expect(water).toContainText("추정 포함");
  await expect(water).toContainText("어제까지 기준 (추정 포함)");
  await expect(water).toContainText(
    "최근 기상 자료 중 빠진 날이 있어 일부를 추정해 계산한 값이에요. 자료가 들어오면 바뀔 수 있어요.",
  );

  const temp = main(page).getByRole("link", { name: /^온도/ });
  await expect(temp).toContainText(expectedDateNote);
  const sun = main(page).getByRole("link", { name: /^햇빛/ });
  await expect(sun).toContainText(expectedDateNote);

  await openHome(page, "?st=189&crop=common");
  await expect(main(page)).toContainText("어제까지 추정 포함");
  const soilCard = main(page).getByRole("link", { name: /^물/ });
  await expect(soilCard).toContainText("추정 포함");
  await expect(soilCard).toContainText("어제까지 기준 (추정 포함)");
});

test("종합: 전국 표 추정 포함(안 3)·적산 기준일 예외(후보 3) 표시", async ({
  page,
}) => {
  const threeDaysAgo = new Date(e2eNow() + 9 * 3_600_000 - 3 * 86_400_000);
  const tag = `(${threeDaysAgo.getUTCMonth() + 1}/${threeDaysAgo.getUTCDate()})`;

  await openHome(page, "?st=101&crop=apple");
  const table = page.getByRole("region", { name: "전국 물·기상·생육 종합" });
  await expect(table).toContainText(
    "최근 기상 자료가 빠져 일부 지점은 추정이 포함된 값이에요 (추정 표시). 자료가 들어오면 바뀔 수 있어요.",
  );
  await expect(table).toContainText(
    "적산온도·적산일사: 어제까지 값이에요 (다른 날은 괄호 표시)",
  );

  await expect(table.getByRole("link", { name: /^전주/ })).toContainText(
    "추정",
  );
  await expect(table.getByRole("link", { name: /^서귀포/ })).toContainText(
    "추정",
  );
  await expect(table.getByRole("link", { name: /^서귀포/ })).toContainText(tag);
  await expect(table.getByRole("link", { name: /^춘천/ })).not.toContainText(
    "추정",
  );
  await expect(table.getByRole("link", { name: /^춘천/ })).not.toContainText(
    tag,
  );
  await expect(table.getByRole("link", { name: /^안동/ })).not.toContainText(
    "추정",
  );

  await openHome(page, "?st=101&crop=common");
  await expect(table).toContainText(
    "최근 기상 자료가 빠져 일부 지점은 추정이 포함된 값이에요 (추정 표시). 자료가 들어오면 바뀔 수 있어요.",
  );
  await expect(table.getByRole("link", { name: /^서귀포/ })).toContainText(
    "추정",
  );
  await expect(table.getByRole("link", { name: /^춘천/ })).not.toContainText(
    "추정",
  );
});
