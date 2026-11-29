import { describe, expect, it } from "vitest";

import {
  buildCropSave,
  canStep,
  daysInMonth,
  kcSetNote,
  logsOutside,
  peakBubble,
  seasonDates,
  seasonLine,
  seasonStartError,
  startHeadline,
  startSubline,
  type StageDays,
  startInYearOf,
  stepDays,
  validateCropInput,
} from "./crop-settings";
import { NBSP } from "./display";

const APPLE: StageDays = [30, 60, 90, 45];

describe("단계 일수 [−][+]", () => {
  it("하루씩, 각 5~200, 합 366 이하", () => {
    expect(stepDays(APPLE, 1, 1)).toEqual([30, 61, 90, 45]);
    expect(stepDays(APPLE, 0, -1)).toEqual([29, 60, 90, 45]);
    expect(canStep([5, 60, 90, 45], 0, -1)).toBe(false);
    expect(canStep([200, 60, 60, 45], 0, 1)).toBe(false);
    expect(canStep([30, 100, 190, 46], 3, 1)).toBe(false);
    expect(canStep([30, 100, 190, 45], 3, 1)).toBe(true);
    expect(stepDays([5, 60, 90, 45], 0, -1)).toEqual([5, 60, 90, 45]);
  });
});

describe("날짜 더하기만", () => {
  it("사과 4/1 · 30/60/90/45 → 5/1 · 6/30 · 9/28 · 끝 11/11 (끝 포함)", () => {
    expect(seasonDates("2026-04-01", APPLE)).toEqual({
      stageStarts: ["2026-04-01", "2026-05-01", "2026-06-30", "2026-09-28"],
      end: "2026-11-11",
    });
  });

  it("시트의 날: 2월은 28일까지", () => {
    expect([1, 2, 4, 12].map(daysInMonth)).toEqual([31, 28, 30, 31]);
  });

  it("월-일을 지금 작기 줄 시작 해에 대입", () => {
    expect(startInYearOf("04-10", "2026-04-01")).toBe("2026-04-10");
  });
});

describe("말풍선: DB 두 값을 소수 둘째 자리로 견주기만 한다", () => {
  it("보정값이 작으면 '적게', 크면 '많게' — 숫자는 받은 값 그대로", () => {
    expect(peakBubble(1.2, 1.17, "과실 비대기")).toEqual({
      kind: "adjusted",
      title: "최대 물 요구기 · 과실 비대기",
      line: "표준 1.20 → 지역 보정 1.17",
      text: "표준보다 물 소모를 적게 보정",
    });
    expect(peakBubble(1.05, 1.0834, "결구기")).toMatchObject({
      line: "표준 1.05 → 지역 보정 1.08",
      text: "표준보다 물 소모를 많게 보정",
    });
  });

  it("둘째 자리까지 같으면 말풍선 대신 회색 칸", () => {
    expect(peakBubble(1.05, 1.0549, "결구기")).toEqual({
      kind: "same",
      text: "선택 지역 기상이 표준 조건과 유사해 표준값 적용",
    });
  });
});

describe("올해만 시작일 오류 → 쉬운 말", () => {
  it.each([
    [
      "22023",
      "start date out of range",
      "작형 기본 시작일에서 60일 안으로 골라 주세요",
    ],
    [
      "22023",
      "start date overlaps previous season",
      "지난 작기와 겹쳐요. 더 늦은 날로 골라 주세요",
    ],
    [
      "22023",
      "season would already be over",
      "이 날로 하면 작기가 이미 끝나요",
    ],
    ["22023", "start date required", "날짜를 골라 주세요"],
    ["P0002", "no current season", "지금 바꿀 작기가 없어요"],
    ["42501", "consent required", "약관에 동의해야 저장할 수 있어요"],
    ["28000", "not authenticated", "로그인이 풀렸어요. 다시 로그인해 주세요"],
    ["P0002", "no farm", "저장하지 못했어요. 잠시 뒤 다시 해 주세요"],
    ["XX000", "boom", "저장하지 못했어요. 잠시 뒤 다시 해 주세요"],
  ])("%s %s", (code, message, text) => {
    expect(seasonStartError(code, message)).toBe(text);
  });
});

describe("작기 밖이 되는 관수 기록 (날짜 비교만)", () => {
  const now = { start: "2026-04-01", end: "2026-11-11" };

  it("지금 작기 안의 기록 중 새 시작 · 끝 밖인 것만 센다", () => {
    expect(
      logsOutside(
        ["2026-03-20", "2026-04-01", "2026-04-09", "2026-04-10", "2026-11-05"],
        now,
        { start: "2026-04-10", end: "2026-10-31" },
      ),
    ).toBe(3);
  });

  it("창이 그대로면 0", () => {
    expect(logsOutside(["2026-05-01"], now, now)).toBe(0);
  });
});

describe("저장할 것 가르기", () => {
  const saved = {
    kcSetId: null,
    stageDays: null,
    yearlyMmdd: "04-01",
  };
  const input = { kcSetId: null, stageDays: null, start: null };
  const START = "2026-04-01";

  it("바꾼 것이 없으면 아무것도", () => {
    expect(buildCropSave(saved, input, START)).toEqual({
      farm: null,
      thisYear: null,
    });
  });

  it("재배 방식 · 일수는 farms 한 번에 (일수는 넷 함께, 기본값이면 넷 다 빈칸)", () => {
    expect(
      buildCropSave(
        saved,
        { ...input, kcSetId: "apple-k1", stageDays: [30, 67, 90, 45] },
        START,
      ).farm,
    ).toEqual({
      kc_set_id: "apple-k1",
      l_ini_d: 30,
      l_dev_d: 67,
      l_mid_d: 90,
      l_late_d: 45,
    });
    expect(
      buildCropSave({ ...saved, stageDays: [30, 67, 90, 45] }, input, START)
        .farm,
    ).toEqual({
      l_ini_d: null,
      l_dev_d: null,
      l_mid_d: null,
      l_late_d: null,
    });
  });

  it("'매년 이 날로'는 farms 에 source user 와 함께 (날짜가 같아도 출처를 쓴다)", () => {
    expect(
      buildCropSave(
        saved,
        { ...input, start: { scope: "yearly", mmdd: "04-10" } },
        START,
      ),
    ).toEqual({
      farm: { season_start_mmdd: "04-10", season_start_source: "user" },
      thisYear: null,
    });
  });

  it("'올해만 이 날로'는 farms 가 아니라 함수로: 지금 줄 시작 해의 날짜", () => {
    expect(
      buildCropSave(
        saved,
        {
          ...input,
          kcSetId: "apple-k1",
          start: { scope: "this", mmdd: "04-10" },
        },
        START,
      ),
    ).toEqual({ farm: { kc_set_id: "apple-k1" }, thisYear: "2026-04-10" });
  });
});

describe("저장 요청 검사", () => {
  const ok = { kcSetId: null, stageDays: null, start: null };

  it("바른 모양", () => {
    expect(validateCropInput(ok)).toEqual({ ok: true, value: ok });
    expect(
      validateCropInput({
        kcSetId: "apple-k2",
        stageDays: [30, 60, 90, 45],
        start: { scope: "this", mmdd: "04-10" },
      }).ok,
    ).toBe(true);
  });

  it.each([
    [{ ...ok, kcSetId: 3 }],
    [{ ...ok, stageDays: [30, 60, 90] }],
    [{ ...ok, stageDays: [4, 60, 90, 45] }],
    [{ ...ok, stageDays: [200, 200, 5, 5] }],
    [{ ...ok, start: { scope: "both", mmdd: "04-10" } }],
    [{ ...ok, start: { scope: "this", mmdd: "02-29" } }],
    [{ ...ok, start: { scope: "this", mmdd: "13-01" } }],
    [{ ...ok, extra: 1 }],
    [null],
  ])("틀린 모양 %j 거절", (body) => {
    expect(validateCropInput(body).ok).toBe(false);
  });
});

describe("재배 방식 설명", () => {
  it("사과 넷은 시안 말, 모르는 것은 DB note", () => {
    expect(kcSetNote("apple-k3", "db")).toBe(
      "초생재배(바닥 피복) · 봄 서리 지역",
    );
    expect(kcSetNote("apple-k1", "db")).toBe("청경재배(맨땅) · 봄 서리 지역");
    expect(kcSetNote("apple-k2", "db")).toBe("청경재배(맨땅) · 서리 드문 지역");
    expect(kcSetNote("apple-k4", "db")).toBe(
      "초생재배(바닥 피복) · 서리 드문 지역",
    );
    expect(kcSetNote("kimchi_cabbage-k1", "DB 설명")).toBe("DB 설명");
  });
});

describe("올해 작기 카드의 글자", () => {
  it("시작 사건에 괄호가 있으면 큰 칸은 괄호를 떼고, 괄호 말은 아랫줄 앞에 (배추)", () => {
    expect(startHeadline("심은 날(정식일)", "2026-07-01")).toEqual({
      // 날짜는 줄바꿈 금지 공백으로 묶는다 — "7월 / 1일"로 갈라지지 않게
      title: `올해 심은 날 7월${NBSP}1일`,
      subPrefix: "정식일 · ",
    });
    expect(startHeadline("싹 튼 날", "2026-04-01")).toEqual({
      title: `올해 시작 4월${NBSP}1일`,
      subPrefix: "",
    });
  });

  it("아랫줄: 올해만 바꾼 것이면 매년 날짜를 함께", () => {
    expect(startSubline("this_year", "04-01")).toBe(
      "올해만 바꿈 · 매년 기본 4월 1일",
    );
    expect(startSubline("default", "04-01")).toBe("매년 기본");
    expect(startSubline("yearly", "04-10")).toBe("매년 기본");
  });

  it("작기 줄: '2026년 4월 1일 시작 · 11월 중순 끝 예정' 과 상태 (날짜 비교만)", () => {
    const w = { start: "2026-04-01", end: "2026-11-11" };
    expect(seasonLine(w, "2026-08-12")).toEqual({
      badge: "작기 중",
      text: "2026년 4월 1일 시작 · 11월 중순 끝 예정",
    });
    expect(seasonLine(w, "2026-03-01").badge).toBe("시작 전");
    expect(seasonLine(w, "2026-11-11").badge).toBe("작기 중");
    expect(seasonLine(w, "2026-11-12").badge).toBe("끝난 작기");
  });
});

describe("말풍선의 '같음'은 표시 함수로 반올림한 값끼리", () => {
  it("1.175 와 1.18 은 둘 다 1.18 로 보이므로 같음", () => {
    expect(peakBubble(1.18, 1.175, "결구기").kind).toBe("same");
  });
});
