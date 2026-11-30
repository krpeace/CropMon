/**
 * 물 화면의 "내 농장" 규칙 (이슈 #221, 결정 0081). 화면 · DB · 네트워크를 모른다.
 * **계산하지 않는다**: 어느 DB 값을 보여 줄지(날짜 · 시각 비교), 어떤 말로 부를지만 정한다.
 * 하는 셈은 단위 바꾸기뿐이다 — 관수 기록 L → 톤(오늘 기록의 합), 권장 관수량 mm × 면적(U1, `farmTotalTons`).
 */
import {
  CALC_DURATION,
  CALC_PENDING_LINE,
  type CalcPhase,
} from "./calc-progress";
import { monthDay } from "./datetime";
import { farmTotalTons, NBSP, waterNumber } from "./display";
import { kcText } from "./kc-curve";
import type { Crop } from "./selection";
import { dormantCopy } from "./water-verdict";
import { addDays } from "./water-outlook";
import { convertWater, formatWaterAmount } from "./water-amount";
import type { WaterStatus } from "./water-status";

export type FarmCalc = {
  requestedAt: string | null;
  doneAt: string | null;
  /** `ok` · `failed`. 한 번도 계산 전이면 null. */
  result: string | null;
};

export type FarmSeasonLine = {
  seasonId: string;
  start: string;
  end: string;
  /** `default` · `yearly` · `this_year`. */
  source: string;
  confirmedAt: string | null;
};

/** "계산 반영 중" = 요청이 끝난 시각보다 늦거나, 끝난 적이 없다 (데이터 계약 `farm_calc_status`). */
export function calcPending(calc: FarmCalc | null): boolean {
  if (!calc?.requestedAt) return false;
  return !calc.doneAt || Date.parse(calc.requestedAt) > Date.parse(calc.doneAt);
}

/** 상태 줄의 네 갈래. 요청 · 완료 · 결과 비교만 한다 (이슈 #230). */
export function calcPhase(calc: FarmCalc | null): CalcPhase {
  if (calcPending(calc)) return "pending";
  return calc?.result === "ok" || calc?.result === "failed"
    ? calc.result
    : "unknown";
}

/** `farm` 내 농장 값 · `reflecting` 바뀌기 전 값 + 계산 반영 중 · `base` 기본 조건 값 · `offseason` 작기 전. */
export type FarmWaterKind = "farm" | "reflecting" | "base" | "offseason";

export type FarmWaterState = {
  state: FarmWaterKind;
  pending: boolean;
  /** 방금 "올해만" 시작일을 바꿨다 — 판정 카드 자리에 안내 카드. */
  startChanged: boolean;
};

export function farmWaterState(input: {
  calc: FarmCalc | null;
  season: FarmSeasonLine | null;
  today: string;
  /** 지금 작기 줄의 농장 관측 값이 하나라도 있는가. */
  hasRows: boolean;
}): FarmWaterState {
  const { calc, season, today, hasRows } = input;
  const pending = calcPending(calc);
  if (season && season.start > today) {
    return { state: "offseason", pending, startChanged: false };
  }
  const startChanged = Boolean(
    pending &&
    season?.source === "this_year" &&
    season.confirmedAt &&
    (!calc?.doneAt || Date.parse(season.confirmedAt) > Date.parse(calc.doneAt)),
  );
  const state: FarmWaterKind = pending
    ? hasRows && calc?.doneAt
      ? "reflecting"
      : "base"
    : calc?.result === "ok" && hasRows
      ? "farm"
      : "base";
  return { state, pending, startChanged };
}

// ── 올해 시작일 확인 줄 ──────────────────────────────────────

/** 시작일부터 30일째까지(시작 당일이 1일째), 확인 전, 작목 농장에만. */
const CONFIRM_DAYS = 30;

export function showStartConfirm(input: {
  crop: Crop | string;
  season: FarmSeasonLine | null;
  today: string;
}): boolean {
  const { crop, season, today } = input;
  if (crop === "common" || !season || season.confirmedAt) return false;
  return (
    today >= season.start &&
    today <= season.end &&
    today <= addDays(season.start, CONFIRM_DAYS - 1)
  );
}

/** 마지막 한글 글자의 받침을 보고 "이" · "가". 괄호 · 숫자는 건너뛴다. */
function subjectParticle(word: string): "이" | "가" {
  const last = word.match(/[가-힣](?=[^가-힣]*$)/)?.[0];
  return last && (last.charCodeAt(0) - 0xac00) % 28 !== 0 ? "이" : "가";
}

/** `startEvent` 는 DB `crop_seasons.start_event_label` ("싹 튼 날" · "심은 날(정식일)"). */
export function confirmCopy(startEvent: string, start: string) {
  return {
    title: `올해 ${startEvent}${subjectParticle(startEvent)} ${monthDay(start, { tied: true })} 맞나요?`,
    sub: `작기는 ${startEvent}부터 세요. 다르면 올해만 바꿀 수 있어요.`,
  };
}

export function startChangedCopy(start: string) {
  return {
    title: `올해 시작일을 바꿨어요 · ${monthDay(start, { tied: true })}`,
    sub: "새 시작일로 다시 계산하고 있어요. 계산이 끝나면 판정이 다시 나와요.",
  };
}

// ── 상태 줄 · 작기 밖 · 판정 문장 ────────────────────────────

/** `todayLiters` = 오늘 관수 기록의 양(L). 있으면 합을 톤으로 적는다. */
export function reflectingNote(todayLiters: readonly number[]): string {
  const total = todayLiters.reduce((sum, v) => sum + v, 0);
  const tons = total > 0 ? convertWater(total, "L", "ton") : null;
  const text = tons === null ? null : formatWaterAmount(tons, "ton");
  return text
    ? `오늘 물 줬어요(${text}) · ${CALC_PENDING_LINE}`
    : CALC_PENDING_LINE;
}

/** 기본 조건 값의 한 줄. 계산이 실패한 때도 오류 말은 하지 않는다. */
export function baseNote(computing: boolean): string {
  return computing
    ? `기본 조건 값이에요 · 내 농장 값을 계산하고 있어요 · ${CALC_DURATION}`
    : "기본 조건 값이에요 · 같은 지점 · 재배 방식, 양토 · 작물 기본 뿌리 깊이 값이에요";
}

/** 작기 전 내 농장 카드 (날짜는 `farm_seasons` 의 다음 작기 시작일). */
export function offseasonCopy(crop: Crop, start: string, today: string) {
  const next = start.slice(0, 4) > today.slice(0, 4) ? "내년 " : "";
  const copy = dormantCopy(crop, next + monthDay(start, { tied: true }), false);
  return { title: copy.text, sub: copy.sub };
}

/** 내 농장 보기의 오늘 판정 문장. 판정은 DB 상태(+ 예상일 "지금")이고, 과습 · 휴면기는 지금 문장을 둔다(null). */
export function farmVerdictText(
  status: WaterStatus,
  needIn: number | null,
): string | null {
  if (status === "wet" || status === "dormant") return null;
  return status === "need" || needIn === 0
    ? "오늘 관수 필요"
    : "오늘은 관수 불필요";
}

// ── 오늘 물 소비량 계산 ──────────────────────────────────────

export type ConsumptionRow = {
  date: string;
  status: string;
  kc: number | null;
  ks: number | null;
  etoMm: number | null;
  etcMm: number | null;
  etcAdjMm: number | null;
  filled: boolean;
};

export type CardTerm = { label: string; value: string; unit: string };

export type ConsumptionCard = {
  title: string;
  filled: boolean;
  /** 작물 물 소비량. */
  result: CardTerm;
  /** 날씨 증발량 × 작물 계수 (× 토양 건조 계수). 화면은 곱하지 않고 나란히 놓기만 한다. */
  factors: CardTerm[];
  notes: { term: string; text: string }[];
};

const NO_DATA = "자료 없음";

/** 숫자와 단위를 나눈다. "0.1 미만"은 "0.1" + "톤 미만". */
function tonTerm(label: string, mm: number | null): CardTerm {
  const text = waterNumber(mm);
  if (text === NO_DATA) return { label, value: text, unit: "" };
  return text.endsWith("미만")
    ? { label, value: "0.1", unit: `톤${NBSP}미만` }
    : { label, value: text, unit: "톤" };
}

const factorTerm = (label: string, value: number | null): CardTerm => ({
  label,
  value: value === null ? NO_DATA : kcText(value),
  unit: "",
});

export function consumptionCard(input: {
  row: ConsumptionRow | null;
  today: string;
  /** 지난 날을 골라 보는 중. */
  past: boolean;
  /** 그날의 생육 단계 이름 (DB `stage_labels`). 모르면 null. */
  stage: string | null;
}): ConsumptionCard | null {
  const { row, today, past, stage } = input;
  if (!row || row.status === "dormant" || row.status === "etc_only") {
    return null;
  }
  const recent = past
    ? null
    : row.date === today
      ? "오늘"
      : row.date === addDays(today, -1)
        ? "어제"
        : null;
  const when = recent ?? monthDay(row.date, { tied: true });
  const stressed = row.ks !== null && row.ks < 1;
  const phase = `${past ? "이날" : "현재"} 생육단계${stage ? `(${stage})` : ""}`;
  const result = tonTerm(
    "작물 물 소비량",
    row.ks !== null ? row.etcAdjMm : row.etcMm,
  );
  return {
    title: `${when} 물 소비량 계산`,
    filled: row.filled,
    result,
    factors: [
      tonTerm("날씨 증발량 (기준)", row.etoMm),
      factorTerm("작물 계수", row.kc),
      ...(stressed ? [factorTerm("토양 건조 계수", row.ks)] : []),
    ],
    notes: [
      {
        term: "날씨 증발량",
        text: "기온·일사·바람·습도로 계산한 일일 기준 손실량",
      },
      { term: "작물 계수", text: `기준 대비 ${phase}의 수분 흡수 비율` },
      ...(stressed
        ? [
            {
              term: "토양 건조 계수",
              text: "토양이 말라 물 흡수가 줄어든 비율 (1이면 부족 없음)",
            },
          ]
        : []),
    ],
  };
}

/** 권장 관수량 줄 뒤에 "· 내 농장 ○톤" (DB 순 관수량 mm × 관수 면적 ÷ 1,000 — U1 의 단위 바꾸기). */
export function advisedWithFarm(
  advice: string,
  netMm: number | null,
  areaM2: number | null,
): string {
  const total = farmTotalTons(netMm, areaM2);
  return total === null ? advice : `${advice} · 내${NBSP}농장${NBSP}${total}`;
}
