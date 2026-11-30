import { describe, expect, it } from "vitest";

import type {
  FarmDailyRow,
  FarmWaterSource,
} from "@/infra/supabase/farm-water";
import type {
  BalanceRow,
  OutlookRow,
  RunRow,
  SummaryRow,
  WaterSource,
} from "@/infra/supabase/water-source";

import { buildFarmWater, type FarmWaterInput } from "./farm-water";

/** 가짜 값. 농장 값과 기본 조건 값은 일부러 다르게 둔다 (어느 쪽을 보였는지 알 수 있게). */
const plain = (text: string) => text.replace(/ /g, " ");

const RUN: RunRow = {
  run_id: 7,
  run_at: "2026-08-11T17:00:00+00:00", // 8/12 02시
  run_name: "아침",
  result: "정시 성공",
  on_time: true,
  finished_at: "2026-08-11T17:41:00+00:00",
  src_run_at: null,
};
const daily = (date: string, patch: object = {}): FarmDailyRow => ({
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
  ...patch,
});
const SUMMARY: SummaryRow & { run_id: number } = {
  run_id: 7,
  horizon_days: 3,
  start_date: "2026-08-11",
  dr_start_mm: 41,
  status_start: "caution",
  need_center_in: 2,
  need_early_in: 2,
  need_late_in: 2,
  advice_net_mm: 25,
  advice_gross_mm: 26.3,
  etc_sum_mm: 12,
  etc_sum_err_mm: 1,
  rain_sum_mm: 0,
  rain_expected_sum_mm: 0,
};
const OUTLOOK: OutlookRow[] = [0, 1, 2].map((lead) => ({
  target_date: `2026-08-${12 + lead}`,
  lead_day: lead,
  etc_mm: 4,
  etc_err_mm: 0.5,
  rain_fcst_mm: 0,
  pop_pct: 10,
  rain_expected_mm: 0,
  dr_center_mm: 45 + lead * 15,
  dr_early_mm: 46 + lead * 15,
  dr_late_mm: 44 + lead * 15,
  status: lead === 0 ? "caution" : "need",
}));
const SEASON = {
  seasonId: "s-2026",
  start: "2026-04-01",
  end: "2026-11-11",
  source: "default",
  confirmedAt: "2026-04-02T00:00:00Z",
};
const DONE = {
  requestedAt: "2026-08-11T17:00:00Z",
  doneAt: "2026-08-11T17:42:00Z",
  result: "ok",
};
const PENDING = { ...DONE, requestedAt: "2026-08-12T00:00:00Z" };

type Over = Partial<FarmWaterSource>;
function farmSource(over: Over = {}): FarmWaterSource {
  return {
    calc: async () => DONE,
    curve: async () => null,
    currentSeason: async () => SEASON,
    previousSeason: async () => null,
    rows: async () => [daily("2026-08-10"), daily("2026-08-11")],
    outlook: async () => OUTLOOK,
    summary: async () => SUMMARY,
    run: async () => RUN,
    todayLogs: async () => [],
    ...over,
  };
}

const BASE_BALANCE: BalanceRow[] = [
  {
    date: "2026-08-11",
    kc: 0.9,
    ks: 1,
    eto_mm: 3,
    etc_mm: 2.7,
    etc_adj_mm: 2.7,
    rain_mm: 0,
    dr_mm: 20,
    status: "normal",
    filled: false,
  },
];
function publicSource(over: Partial<WaterSource> = {}): WaterSource {
  return {
    kcSets: async () => [
      {
        kc_set_id: "apple-k3",
        set_no: 3,
        name_ko: "초생 재배, 서리 지역",
        note: null,
        is_default: true,
        sort_order: 1,
      },
    ],
    scenarios: async () => [
      {
        scenario_id: "101-apple-2026",
        kc_set_id: "apple-k3",
        taw_mm: 100,
        raw_mm: 50,
        season_start: "2026-04-01",
        season_end: "2026-11-15",
      },
    ],
    recentRuns: async () => [RUN],
    outlook: async () => [],
    summary: async () => null,
    balance: async () => BASE_BALANCE,
    soilTypes: async () => [],
    soilWater: async () => [],
    ...over,
  };
}

const INPUT: FarmWaterInput = {
  selection: { stationId: 101, crop: "apple" },
  station: { id: 101, name: "춘천", measuresSunlight: true },
  query: { date: null, run: null },
  soilName: "사양토",
  areaM2: 3300,
  startEvent: "싹 튼 날",
  yearlyMmdd: "04-01",
  stageDays: [30, 60, 90, 45],
  stageLabels: ["발아·개화기", "신초·유과기", "과실 비대기", "착색·수확기"],
};

async function build(
  over: Over = {},
  input: Partial<FarmWaterInput> = {},
  now = "2026-08-12T09:00:00+09:00",
  base: Partial<WaterSource> = {},
) {
  const payload = await buildFarmWater(
    { ...INPUT, ...input },
    {
      farm: farmSource(over),
      createPublicSource: () => publicSource(base),
      now: () => new Date(now),
    },
  );
  return payload;
}

describe("내 농장 값", () => {
  it("농장 표의 값으로 판정 · 3일 · 돌아보기를 만든다 (기본 조건 표를 섞지 않는다)", async () => {
    const p = await build();
    expect(p).toMatchObject({
      state: "farm",
      pending: false,
      calcPhase: "ok",
      note: null,
      dot: "caution",
      confirm: null,
      offseason: null,
      startChanged: null,
      reviewNote: null,
    });
    expect(p.view.now).toMatchObject({
      status: "caution",
      drMm: 41,
      rawMm: 65,
      tawMm: 130,
    });
    expect(p.view.season.map((d) => d.date)).toEqual([
      "2026-08-10",
      "2026-08-11",
    ]);
    expect(p.view.cultivation).toEqual([]);
    expect(p.view.outlook?.runs).toEqual([]);
    expect(p.view.outlook?.days).toHaveLength(3);
  });

  it("오늘 판정 문장은 '오늘은 관수 불필요' · '오늘 관수 필요'", async () => {
    expect((await build()).view.now?.verdict.text).toBe("오늘은 관수 불필요");
    const need = await build({
      summary: async () => ({
        ...SUMMARY,
        status_start: "need",
        need_center_in: 0,
      }),
    });
    expect(need.view.now?.verdict.text).toBe("오늘 관수 필요");
    expect(need.dot).toBe("need");
  });

  it("지난 날 문장은 지금 화면 그대로", async () => {
    const p = await build({}, { query: { date: "2026-08-10", run: null } });
    expect(p.view.now?.verdict.text).not.toMatch(/관수 (필요|불필요)$/);
    expect(p.confirm).toBeNull();
  });

  it("권장 관수량: 1,000㎡당 + 내 농장 톤, 괄호는 한 덩어리", async () => {
    const advice = (await build()).view.outlook!.advice!;
    expect(plain(advice)).toBe("1,000㎡당 25톤 (공급 26.3톤) · 내 농장 82.5톤");
    expect(advice).toContain("(공급 26.3톤)");
    expect(
      plain((await build({}, { areaM2: null })).view.outlook!.advice!),
    ).toBe("1,000㎡당 25톤 (공급 26.3톤)");
  });

  it("출처 · 발표 · 갱신: 갱신은 성공한 농장 계산이 끝난 시각", async () => {
    const { meta } = (await build()).view;
    expect(meta.source).toContain("기상청 ASOS 춘천(101)");
    expect(meta.issue).toBe("8월 12일 02시 단기예보");
    expect(meta.updated).toBe("8월 12일 02:42");
    expect(meta.short).toBe("02시 예보 · 02:42 갱신");
  });

  it("계산 카드는 ① 의 기준과 같은 최근 관측 줄이고 제목에 그 날을 쓴다", async () => {
    const p = await build();
    expect(p.card?.title).toBe("어제 물 소비량 계산");
    expect(p.card?.result.value).toBe("4.9");
    expect(p.card?.notes[1].text).toContain("과실 비대기");
    const past = await build({}, { query: { date: "2026-08-10", run: null } });
    expect(plain(past.card!.title)).toBe("8월 10일 물 소비량 계산");
  });

  it("화면에 쓰는 값만 담는다: 좌표 · 면적 · 주소 · 농장 번호가 없다", async () => {
    const p = await build();
    expect(Object.keys(p).sort()).toEqual([
      "calcPhase",
      "card",
      "confirm",
      "dot",
      "note",
      "offseason",
      "pending",
      "reviewNote",
      "soil",
      "startChanged",
      "state",
      "view",
    ]);
    const text = JSON.stringify(p);
    expect(text).not.toMatch(/farmId|farm_id|areaM2|address|"lat"|"lon"|3300/);
  });

  it("토성 이름은 농장의 것", async () => {
    expect((await build()).soil).toEqual({ basis: "farm", name: "사양토" });
  });
});

describe("기본 조건 값", () => {
  it.each([
    ["계산 실패", { calc: async () => ({ ...DONE, result: "failed" }) }],
    ["상태 줄 없음", { calc: async () => null }],
    ["ok 인데 0줄", { rows: async () => [] }],
  ])("%s → 같은 지점 · 작형의 값 + 한 줄, 면적 톤 없음", async (_, over) => {
    const p = await build(over as Over);
    expect(p.state).toBe("base");
    expect(p.note).toBe(
      "기본 조건 값이에요 · 같은 지점 · 재배 방식, 양토 · 작물 기본 뿌리 깊이 값이에요",
    );
    expect(p.view.rawMm).toBe(50);
    expect(p.soil).toEqual({ basis: "base", name: "양토", chosen: "사양토" });
    expect(p.view.outlook?.advice ?? "").not.toContain("내");
    expect(p.dot).toBeNull();
    expect(p.view.now?.verdict.text).toBe("오늘은 관수 불필요");
  });

  it("처음 계산 중이면 그렇게 적고 반영 중으로 알린다", async () => {
    const p = await build({
      calc: async () => ({
        requestedAt: "2026-08-12T00:00:00Z",
        doneAt: null,
        result: null,
      }),
      rows: async () => [],
    });
    expect(p).toMatchObject({
      state: "base",
      pending: true,
      note: "기본 조건 값이에요 · 내 농장 값을 계산하고 있어요 · 보통 2~4분 걸려요",
      dot: "pending",
    });
  });
});

describe("계산 반영 중", () => {
  it("바뀌기 전 모양 그대로 + 상태 줄, 칩 점은 회색", async () => {
    const p = await build({ calc: async () => PENDING });
    expect(p).toMatchObject({
      state: "reflecting",
      pending: true,
      calcPhase: "pending",
      note: "계산 반영 중 · 보통 2~4분 걸려요",
      dot: "pending",
      startChanged: null,
    });
    expect(p.view.now).not.toBeNull();
    expect(p.view.outlook?.days).toHaveLength(3);
    expect(p.view.season).toHaveLength(2);
    expect(p.card).not.toBeNull();
  });
  it("오늘 관수 기록이 있으면 그 양을 적는다", async () => {
    const p = await build({
      calc: async () => PENDING,
      todayLogs: async () => [3000],
    });
    expect(p.note).toBe(
      "오늘 물 줬어요(3톤) · 계산 반영 중 · 보통 2~4분 걸려요",
    );
  });
  it("올해만 시작일을 바꾼 직후: 안내 카드, 계산 카드는 숨긴다", async () => {
    const p = await build({
      calc: async () => PENDING,
      currentSeason: async () => ({
        ...SEASON,
        start: "2026-04-10",
        source: "this_year",
        confirmedAt: "2026-08-12T00:00:00Z",
      }),
    });
    expect(plain(p.startChanged!.title)).toBe(
      "올해 시작일을 바꿨어요 · 4월 10일",
    );
    expect(p.card).toBeNull();
  });
});

describe("올해 시작일 확인 줄", () => {
  const fresh = async () => ({ ...SEASON, confirmedAt: null });
  it("시작 뒤 30일 안 · 확인 전이면 시트에 쓸 값까지 준다", async () => {
    const p = await build(
      { currentSeason: fresh },
      {},
      "2026-04-15T09:00:00+09:00",
    );
    expect(plain(p.confirm!.title)).toBe("올해 싹 튼 날이 4월 1일 맞나요?");
    expect(p.confirm).toMatchObject({
      cropName: "사과",
      startEvent: "싹 튼 날",
      yearlyMmdd: "04-01",
      start: "2026-04-01",
      today: "2026-04-15",
    });
  });
  it("30일이 지났으면 없다", async () => {
    expect((await build({ currentSeason: fresh })).confirm).toBeNull();
  });
});

describe("작기 전", () => {
  const NEXT = {
    seasonId: "s-2027",
    start: "2027-04-01",
    end: "2027-11-11",
    source: "default",
    confirmedAt: null,
  };
  const NOVEMBER = "2026-11-30T14:00:00+09:00";

  it("휴면기 카드 + 전망 없음, 지난 농장 줄이 없으면 돌아보기는 기본 조건 값", async () => {
    const p = await build(
      { currentSeason: async () => NEXT, rows: async () => [] },
      {},
      NOVEMBER,
    );
    expect(p.state).toBe("offseason");
    expect(p.offseason?.title).toBe("지금은 휴면기예요");
    expect(plain(p.offseason!.sub)).toContain("내년 4월 1일부터");
    expect(p.reviewNote).toBe(
      "기본 조건 값이에요 · 지난 작기의 내 농장 값은 아직 없어요",
    );
    expect(p.view.now).toBeNull();
    expect(p.view.outlook).toBeNull();
    expect(p.view.season).toHaveLength(1);
    expect(p.card).toBeNull();
    expect(p.confirm).toBeNull();
    expect(p.dot).toBe("dormant");
    // 고른 흙을 함께 넘겨 말풍선이 "고를 수 있어요" 대신 언제 반영되는지 말한다 (11/30 시연 버그)
    expect(p.soil).toEqual({
      basis: "base",
      name: "양토",
      chosen: "사양토",
      seasonStart: "2027-04-01",
    });
  });

  it("지난 작기의 농장 줄이 있으면 그것으로 돌아본다", async () => {
    const p = await build(
      {
        currentSeason: async () => NEXT,
        previousSeason: async () => SEASON,
        rows: async (id) =>
          id === "s-2026" ? [daily("2026-11-10"), daily("2026-11-11")] : [],
      },
      {},
      NOVEMBER,
    );
    expect(p.reviewNote).toBeNull();
    expect(p.view.season.map((d) => d.date)).toEqual([
      "2026-11-10",
      "2026-11-11",
    ]);
    expect(p.view.rawMm).toBe(65);
  });

  it("지난 날을 고르면 돌아보기 자료의 그날 값을 보여 준다", async () => {
    const p = await build(
      { currentSeason: async () => NEXT, rows: async () => [] },
      { query: { date: "2026-08-11", run: null } },
      NOVEMBER,
    );
    expect(p.offseason).toBeNull();
    expect(p.view.now?.drMm).toBe(20);
    expect(p.reviewNote).toBe(
      "기본 조건 값이에요 · 지난 작기의 내 농장 값은 아직 없어요",
    );
  });
});

describe("해를 넘는 작기 (기준일 2027-02-10)", () => {
  const WINTER = {
    seasonId: "s-w",
    start: "2026-12-01",
    end: "2027-06-08",
    source: "default",
    confirmedAt: "2026-12-02T00:00:00Z",
  };
  it("작기 범위를 넘겨 주고, 월별 요약은 시작 달부터", async () => {
    const p = await build(
      {
        currentSeason: async () => WINTER,
        rows: async () => [
          daily("2026-12-01"),
          daily("2027-01-15"),
          daily("2027-02-09"),
        ],
        outlook: async () => [],
        summary: async () => null,
      },
      {},
      "2027-02-10T09:00:00+09:00",
    );
    expect(p.view.seasonSpan).toEqual({
      start: "2026-12-01",
      end: "2027-06-08",
    });
    expect(p.view.months.map((m) => m.month.split(" ")[0])).toEqual([
      "12월",
      "1월",
      "2월",
    ]);
  });
});
