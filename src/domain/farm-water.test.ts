import { describe, expect, it } from "vitest";

import {
  advisedWithFarm,
  baseNote,
  calcPending,
  calcPhase,
  confirmCopy,
  consumptionCard,
  farmVerdictText,
  farmWaterState,
  offseasonCopy,
  reflectingNote,
  showStartConfirm,
  startChangedCopy,
} from "./farm-water";

/** 줄바꿈 금지 공백을 보통 공백으로 (글 비교용). */
const plain = (text: string) => text.replace(/ /g, " ");

const T = "2026-08-12";
const calc = (
  requestedAt: string | null,
  doneAt: string | null,
  result: string | null = "ok",
) => ({ requestedAt, doneAt, result });
const DONE = calc("2026-08-11T17:00:00Z", "2026-08-11T17:05:00Z");
const PENDING = calc("2026-08-12T01:00:00Z", "2026-08-11T17:05:00Z");
const season = (patch: object = {}) => ({
  seasonId: "s1",
  start: "2026-04-01",
  end: "2026-11-11",
  source: "default",
  confirmedAt: null as string | null,
  ...patch,
});

describe("calcPending — 요청이 끝난 시각보다 늦거나 끝난 적이 없으면 반영 중", () => {
  it("요청 = 완료는 반영 중이 아니다", () => {
    expect(
      calcPending(calc("2026-08-11T17:00:00Z", "2026-08-11T17:00:00Z")),
    ).toBe(false);
    expect(calcPending(DONE)).toBe(false);
  });
  it("요청이 늦거나 끝난 적이 없으면 반영 중", () => {
    expect(calcPending(PENDING)).toBe(true);
    expect(calcPending(calc("2026-08-12T01:00:00Z", null, null))).toBe(true);
  });
  it("상태 줄이 없거나 요청이 없으면 아니다", () => {
    expect(calcPending(null)).toBe(false);
    expect(calcPending(calc(null, null, null))).toBe(false);
  });
});

describe("farmWaterState", () => {
  const of = (patch: object = {}) =>
    farmWaterState({
      calc: DONE,
      season: season(),
      today: T,
      hasRows: true,
      ...patch,
    });

  it("완료 · ok · 지금 작기 줄 값이 있으면 내 농장 값", () => {
    expect(of()).toEqual({
      state: "farm",
      pending: false,
      startChanged: false,
    });
  });
  it("상태 줄 없음 · failed · ok 인데 0줄은 기본 조건 값", () => {
    expect(of({ calc: null }).state).toBe("base");
    expect(of({ calc: { ...DONE, result: "failed" } }).state).toBe("base");
    expect(of({ hasRows: false }).state).toBe("base");
    expect(of({ season: null, hasRows: false }).state).toBe("base");
  });
  it("한 번도 계산 전이면 기본 조건 값 + 반영 중", () => {
    expect(
      of({ calc: calc("2026-08-12T01:00:00Z", null, null), hasRows: false }),
    ).toMatchObject({ state: "base", pending: true });
  });
  it("반영 중이고 농장 값이 남아 있으면 바뀌기 전 모양", () => {
    expect(of({ calc: PENDING })).toMatchObject({
      state: "reflecting",
      pending: true,
      startChanged: false,
    });
    expect(of({ calc: PENDING, hasRows: false }).state).toBe("base");
  });
  it("지금 작기 줄 시작이 오늘보다 뒤면 작기 밖 (시작 당일은 작기 중)", () => {
    const next = season({ start: "2027-04-01", end: "2027-11-11" });
    expect(of({ season: next, hasRows: false }).state).toBe("offseason");
    expect(of({ season: next, calc: PENDING })).toMatchObject({
      state: "offseason",
      pending: true,
    });
    expect(of({ season: season({ start: T }) }).state).toBe("farm");
  });
  it("올해만 시작일을 바꾼 직후: 반영 중 · this_year · 확인 시각이 완료보다 뒤", () => {
    const changed = season({
      source: "this_year",
      confirmedAt: "2026-08-12T01:00:00Z",
    });
    expect(of({ calc: PENDING, season: changed }).startChanged).toBe(true);
    // 계산이 끝났거나, 확인이 마지막 계산보다 앞이거나, 올해만이 아니면 아니다
    expect(of({ season: changed }).startChanged).toBe(false);
    expect(
      of({
        calc: PENDING,
        season: season({
          source: "this_year",
          confirmedAt: "2026-04-02T00:00:00Z",
        }),
      }).startChanged,
    ).toBe(false);
    expect(
      of({
        calc: PENDING,
        season: season({ confirmedAt: "2026-08-12T01:00:00Z" }),
      }).startChanged,
    ).toBe(false);
  });
});

describe("올해 시작일 확인 줄", () => {
  const show = (today: string, patch: object = {}, crop = "apple") =>
    showStartConfirm({ crop, season: season(patch), today });

  it("시작 당일부터 30일째까지, 31일째부터는 없다", () => {
    expect(show("2026-03-31")).toBe(false);
    expect(show("2026-04-01")).toBe(true);
    expect(show("2026-04-30")).toBe(true);
    expect(show("2026-05-01")).toBe(false);
  });
  it("확인했거나 작물 공통이거나 작기 줄이 없으면 없다", () => {
    expect(show("2026-04-02", { confirmedAt: "2026-04-01T00:00:00Z" })).toBe(
      false,
    );
    expect(show("2026-04-02", {}, "common")).toBe(false);
    expect(
      showStartConfirm({ crop: "apple", season: null, today: "2026-04-02" }),
    ).toBe(false);
  });
  it("문장: 작형 말(DB)에 맞는 조사", () => {
    const apple = confirmCopy("싹 튼 날", "2026-04-01");
    expect(plain(apple.title)).toBe("올해 싹 튼 날이 4월 1일 맞나요?");
    expect(apple.title).toContain("4월 1일");
    expect(apple.sub).toBe(
      "작기는 싹 튼 날부터 세요. 다르면 올해만 바꿀 수 있어요.",
    );
    expect(plain(confirmCopy("심은 날(정식일)", "2026-07-01").title)).toBe(
      "올해 심은 날(정식일)이 7월 1일 맞나요?",
    );
    expect(plain(confirmCopy("꽃 핀 때", "2026-04-01").title)).toBe(
      "올해 꽃 핀 때가 4월 1일 맞나요?",
    );
  });
  it("시작일을 바꾼 뒤의 카드 문장", () => {
    const copy = startChangedCopy("2026-04-10");
    expect(plain(copy.title)).toBe("올해 시작일을 바꿨어요 · 4월 10일");
    expect(copy.sub).toBe(
      "새 시작일로 다시 계산하고 있어요. 계산이 끝나면 판정이 다시 나와요.",
    );
  });
});

describe("calcPhase — 요청 · 완료 · 결과 비교만 (이슈 #230)", () => {
  it("반영 중 · ok · failed · 모름", () => {
    expect(calcPhase(PENDING)).toBe("pending");
    expect(calcPhase(DONE)).toBe("ok");
    expect(calcPhase({ ...DONE, result: "failed" })).toBe("failed");
    expect(calcPhase({ ...DONE, result: null })).toBe("unknown");
    expect(calcPhase(null)).toBe("unknown");
  });
});

describe("상태 줄 글", () => {
  it("반영 중: 걸리는 시간과 함께, 오늘 기록이 있으면 톤으로 적는다 (L 합 → 톤)", () => {
    expect(reflectingNote([])).toBe("계산 반영 중 · 보통 2~4분 걸려요");
    expect(reflectingNote([2000, 1000])).toBe(
      "오늘 물 줬어요(3톤) · 계산 반영 중 · 보통 2~4분 걸려요",
    );
    expect(reflectingNote([300])).toBe(
      "오늘 물 줬어요(0.3톤) · 계산 반영 중 · 보통 2~4분 걸려요",
    );
  });
  it("기본 조건 값: 처음 계산 중인지에 따라 한 줄 — 오류 말은 없다", () => {
    expect(baseNote(true)).toBe(
      "기본 조건 값이에요 · 내 농장 값을 계산하고 있어요 · 보통 2~4분 걸려요",
    );
    expect(baseNote(false)).toBe(
      "기본 조건 값이에요 · 같은 지점 · 재배 방식, 양토 · 작물 기본 뿌리 깊이 값이에요",
    );
    expect(baseNote(false)).not.toMatch(/오류|실패/);
  });
  it("작기 밖: 작물마다 문장이 다르고 해가 바뀌면 '내년'", () => {
    const apple = offseasonCopy("apple", "2027-04-01", "2026-11-30");
    expect(apple.title).toBe("지금은 휴면기예요");
    expect(plain(apple.sub)).toBe(
      "사과나무가 겨울잠을 자는 중이에요. 내년 4월 1일부터 다시 물을 계산해요.",
    );
    const cabbage = offseasonCopy("cabbage", "2027-07-01", "2027-02-01");
    expect(cabbage.title).toBe("지금은 배추 작기가 아니에요");
    expect(plain(cabbage.sub)).toBe("7월 1일 정식부터 물을 계산해요.");
  });
});

describe("farmVerdictText — 내 농장 보기의 오늘 문장 (판정은 DB 상태)", () => {
  it("관수 필요 · 불필요", () => {
    expect(farmVerdictText("need", null)).toBe("오늘 관수 필요");
    expect(farmVerdictText("caution", 0)).toBe("오늘 관수 필요");
    expect(farmVerdictText("caution", 1)).toBe("오늘은 관수 불필요");
    expect(farmVerdictText("normal", null)).toBe("오늘은 관수 불필요");
  });
  it("과습 · 휴면기는 지금 문장 그대로", () => {
    expect(farmVerdictText("wet", null)).toBeNull();
    expect(farmVerdictText("dormant", null)).toBeNull();
  });
});

describe("consumptionCard — 오늘 물 소비량 계산 (DB 값을 나란히 놓기만)", () => {
  // 일부러 곱이 맞지 않는 값: 화면이 곱하면 이 시험이 깨진다
  const row = (patch: object = {}) => ({
    date: T,
    status: "caution",
    kc: 1.17,
    ks: 1,
    etoMm: 4.2,
    etcMm: 9.9,
    etcAdjMm: 7.7,
    filled: false,
    ...patch,
  });
  const card = (patch: object = {}, extra: object = {}) =>
    consumptionCard({
      row: row(patch),
      today: T,
      past: false,
      stage: "과실 비대기",
      ...extra,
    })!;

  it("ks 가 있으면 etc_adj_mm, 모자라지 않으면 칸 셋", () => {
    const c = card();
    expect(c.title).toBe("오늘 물 소비량 계산");
    expect(c.result).toEqual({
      label: "작물 물 소비량",
      value: "7.7",
      unit: "톤",
    });
    expect(c.factors).toEqual([
      { label: "날씨 증발량 (기준)", value: "4.2", unit: "톤" },
      { label: "작물 계수", value: "1.17", unit: "" },
    ]);
    expect(c.notes.map((n) => n.term)).toEqual(["날씨 증발량", "작물 계수"]);
    expect(c.notes[0].text).toBe(
      "기온·일사·바람·습도로 계산한 일일 기준 손실량",
    );
    expect(c.notes[1].text).toBe(
      "기준 대비 현재 생육단계(과실 비대기)의 수분 흡수 비율",
    );
    expect(c.filled).toBe(false);
  });
  it("물 모자란 날(ks < 1)은 토양 건조 계수 칸과 설명이 붙는다", () => {
    const c = card({ ks: 0.8 });
    expect(c.factors[2]).toEqual({
      label: "토양 건조 계수",
      value: "0.80",
      unit: "",
    });
    expect(c.notes[2]).toEqual({
      term: "토양 건조 계수",
      text: "토양이 말라 물 흡수가 줄어든 비율 (1이면 부족 없음)",
    });
  });
  it("ks 가 없으면 etc_mm", () => {
    const c = card({ ks: null });
    expect(c.result.value).toBe("9.9");
    expect(c.factors).toHaveLength(2);
  });
  it("제목은 그 줄의 날: 어제 · 그 밖의 날 · 지난 날 보기", () => {
    expect(card({ date: "2026-08-11" }).title).toBe("어제 물 소비량 계산");
    expect(plain(card({ date: "2026-08-10" }).title)).toBe(
      "8월 10일 물 소비량 계산",
    );
    const past = card({ date: "2026-08-11" }, { past: true });
    expect(plain(past.title)).toBe("8월 11일 물 소비량 계산");
    expect(past.notes[1].text).toBe(
      "기준 대비 이날 생육단계(과실 비대기)의 수분 흡수 비율",
    );
  });
  it("단계 이름을 모르면 괄호를 뺀다", () => {
    expect(card({}, { stage: null }).notes[1].text).toBe(
      "기준 대비 현재 생육단계의 수분 흡수 비율",
    );
  });
  it("값이 없으면 '자료 없음'(단위 없음), 아주 작은 값은 '미만'을 단위 뒤에", () => {
    const missing = card({ etoMm: null, kc: null, etcAdjMm: null });
    expect(missing.result).toMatchObject({ value: "자료 없음", unit: "" });
    expect(missing.factors[0]).toMatchObject({ value: "자료 없음", unit: "" });
    expect(missing.factors[1].value).toBe("자료 없음");
    expect(card({ etcAdjMm: 0.04 }).result).toMatchObject({
      value: "0.1",
      unit: "톤 미만",
    });
  });
  it("추정 포함 날은 표시한다", () => {
    expect(card({ filled: true }).filled).toBe(true);
  });
  it("줄이 없거나 휴면기 · 쓰는 물이면 카드를 두지 않는다", () => {
    const none = { today: T, past: false, stage: null };
    expect(consumptionCard({ row: null, ...none })).toBeNull();
    expect(
      consumptionCard({ row: row({ status: "dormant" }), ...none }),
    ).toBeNull();
    expect(
      consumptionCard({ row: row({ status: "etc_only" }), ...none }),
    ).toBeNull();
  });
});

describe("advisedWithFarm — 권장 관수량 + 내 농장 톤 (U1 단위 바꾸기 함수)", () => {
  const base = "1,000㎡당 25톤 (공급 26.3톤)";
  it("면적이 있으면 DB 순 관수량 × 면적 ÷ 1,000", () => {
    expect(plain(advisedWithFarm(base, 25, 3300))).toBe(
      `${base} · 내 농장 82.5톤`,
    );
    expect(advisedWithFarm(base, 25, 3300)).toContain("내 농장 82.5톤");
  });
  it("면적이나 값이 없으면 1,000㎡당만", () => {
    expect(advisedWithFarm(base, 25, null)).toBe(base);
    expect(advisedWithFarm(base, null, 3300)).toBe(base);
  });
});
