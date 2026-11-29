/**
 * 작물 설정의 순수 규칙 (이슈 #219, 결정 0079). 화면 · DB · 네트워크를 모른다.
 * 하는 일은 입력 검사, **날짜 더하기 · 날짜 비교**, DB 값 두 개의 크기 비교, DB 에 쓸 것 가르기뿐이다.
 * 물 계수는 만들지 않는다.
 */
import { monthDay, tenDayPeriod } from "./datetime";
import { kcText } from "./kc-curve";
import { addDays } from "./water-outlook";

export type StageDays = [number, number, number, number];

/** FAO 단계 이름 (화면 고정 글자 — 작물에 맞는 이름은 DB `stage_labels`). */
export const STAGE_FAO = ["초기", "발육기", "중기", "후기"] as const;

export const STAGE_MIN = 5;
export const STAGE_MAX = 200;
export const SEASON_MAX = 366;

export const totalDays = (days: StageDays): number =>
  days.reduce((a, b) => a + b, 0);

/** [−][+] 를 누를 수 있는지: 각 5~200일, 합 366 이하. */
export function canStep(days: StageDays, index: number, delta: 1 | -1) {
  const next = days[index] + delta;
  return (
    next >= STAGE_MIN &&
    next <= STAGE_MAX &&
    totalDays(days) + delta <= SEASON_MAX
  );
}

export function stepDays(
  days: StageDays,
  index: number,
  delta: 1 | -1,
): StageDays {
  if (!canStep(days, index, delta)) return days;
  return days.map((d, i) => (i === index ? d + delta : d)) as StageDays;
}

export const sameDays = (a: StageDays, b: StageDays) =>
  a.every((d, i) => d === b[i]);

/** 단계 시작 날짜 넷과 작기 끝(**끝 포함** = 시작 + 합 − 1, DB 와 같음). 날짜 더하기만 한다. */
export function seasonDates(start: string, days: StageDays) {
  const [ini, dev, mid] = days;
  return {
    stageStarts: [
      start,
      addDays(start, ini),
      addDays(start, ini + dev),
      addDays(start, ini + dev + mid),
    ],
    end: addDays(start, totalDays(days) - 1),
  };
}

/** 시작일 시트의 일 칸 수. 2월은 28일까지(02-29 는 DB 가 거절한다). */
export const daysInMonth = (month: number): number =>
  [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];

/** "04-10" 을 지금 작기 줄 시작 해의 날짜로. */
export const startInYearOf = (mmdd: string, currentStart: string): string =>
  `${currentStart.slice(0, 4)}-${mmdd}`;

const isMmdd = (v: unknown): v is string => {
  const m = typeof v === "string" ? /^(\d\d)-(\d\d)$/.exec(v) : null;
  if (!m) return false;
  const month = Number(m[1]);
  const day = Number(m[2]);
  return month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(month);
};

// ── 말풍선 ────────────────────────────────────────────────────

export type PeakBubble =
  | { kind: "adjusted"; title: string; line: string; text: string }
  | { kind: "same"; text: string };

export const SAME_AS_STANDARD =
  "선택 지역 기상이 표준 조건과 유사해 표준값 적용";

/**
 * 중기 말풍선. **DB 의 두 값(표준 = 저장된 재배 방식의 `kc_mid`, 보정 = `kc_mid_adj`)을 소수 둘째 자리로 견주기만** 한다.
 * 지역 이유 문장(바람 · 습도)은 쓰지 않는다 — DB 에 근거 값이 없다(응답 문서 6-1).
 */
export function peakBubble(
  standard: number,
  adjusted: number,
  stageName: string,
): PeakBubble {
  const a = kcText(standard);
  const b = kcText(adjusted);
  if (a === b) return { kind: "same", text: SAME_AS_STANDARD };
  return {
    kind: "adjusted",
    title: `최대 물 요구기 · ${stageName}`,
    line: `표준 ${a} → 지역 보정 ${b}`,
    text:
      Number(b) < Number(a)
        ? "표준보다 물 소모를 적게 보정"
        : "표준보다 물 소모를 많게 보정",
  };
}

// ── 재배 방식 ─────────────────────────────────────────────────

/** 사과 재배 방식의 줄인 설명 (시안 v0.4.7). 여기 없는 것은 DB `note`. */
const KC_SET_NOTES: Readonly<Record<string, string>> = {
  "apple-k1": "청경재배(맨땅) · 봄 서리 지역",
  "apple-k2": "청경재배(맨땅) · 서리 드문 지역",
  "apple-k3": "초생재배(바닥 피복) · 봄 서리 지역",
  "apple-k4": "초생재배(바닥 피복) · 서리 드문 지역",
};

export const kcSetNote = (kcSetId: string, dbNote: string): string =>
  KC_SET_NOTES[kcSetId] ?? dbNote;

// ── 저장 ──────────────────────────────────────────────────────

export type StartChoice = { scope: "this" | "yearly"; mmdd: string };

/** 화면이 보내는 저장 요청. `null` 인 `kcSetId` · `stageDays` 는 "작물 기본". */
export type CropInput = {
  kcSetId: string | null;
  stageDays: StageDays | null;
  /** 시작일을 새로 골랐을 때만. */
  start: StartChoice | null;
};

export type SavedCrop = {
  kcSetId: string | null;
  stageDays: StageDays | null;
  yearlyMmdd: string | null;
};

const sameStored = (a: StageDays | null, b: StageDays | null) =>
  a === null || b === null ? a === b : sameDays(a, b);

export type CropSave = {
  /** `farms` 한 번의 update. 없으면 null. */
  farm: Record<string, string | number | null> | null;
  /** 그다음 `set_this_season_start` 에 넘길 날짜. */
  thisYear: string | null;
};

/**
 * 저장할 것 가르기 (DB 규칙, 결정 0076). 순서는 **① farms → ② 올해만** 이다 — ①에서 매년 날짜가 바뀌면 올해만이 풀린다.
 * 바뀐 것만 보낸다. 일수는 넷이 함께이거나 넷 다 빈칸(작물 기본).
 */
export function buildCropSave(
  saved: SavedCrop,
  input: CropInput,
  currentStart: string,
): CropSave {
  const farm: Record<string, string | number | null> = {};
  if (saved.kcSetId !== input.kcSetId) farm.kc_set_id = input.kcSetId;
  if (!sameStored(saved.stageDays, input.stageDays)) {
    const [ini, dev, mid, late] = input.stageDays ?? [null, null, null, null];
    Object.assign(farm, {
      l_ini_d: ini,
      l_dev_d: dev,
      l_mid_d: mid,
      l_late_d: late,
    });
  }
  if (input.start?.scope === "yearly") {
    farm.season_start_mmdd = input.start.mmdd;
    farm.season_start_source = "user";
  }
  return {
    farm: Object.keys(farm).length > 0 ? farm : null,
    thisYear:
      input.start?.scope === "this"
        ? startInYearOf(input.start.mmdd, currentStart)
        : null,
  };
}

const isStageDays = (v: unknown): v is StageDays =>
  Array.isArray(v) &&
  v.length === 4 &&
  v.every((d) => Number.isInteger(d) && d >= STAGE_MIN && d <= STAGE_MAX) &&
  totalDays(v as StageDays) <= SEASON_MAX;

export function validateCropInput(
  body: unknown,
): { ok: true; value: CropInput } | { ok: false; field: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, field: "body" };
  }
  const o = body as Record<string, unknown>;
  const unknown = Object.keys(o).find(
    (k) => !["kcSetId", "stageDays", "start"].includes(k),
  );
  if (unknown) return { ok: false, field: unknown };
  if (
    o.kcSetId !== null &&
    !(typeof o.kcSetId === "string" && /^[A-Za-z0-9_-]{1,60}$/.test(o.kcSetId))
  ) {
    return { ok: false, field: "kcSetId" };
  }
  if (o.stageDays !== null && !isStageDays(o.stageDays)) {
    return { ok: false, field: "stageDays" };
  }
  if (o.start !== null) {
    const s = o.start as Partial<StartChoice> | undefined;
    if (!s || (s.scope !== "this" && s.scope !== "yearly") || !isMmdd(s.mmdd)) {
      return { ok: false, field: "start" };
    }
  }
  return { ok: true, value: o as unknown as CropInput };
}

const START_ERRORS: Readonly<Record<string, string>> = {
  "start date out of range": "작형 기본 시작일에서 60일 안으로 골라 주세요",
  "start date overlaps previous season":
    "지난 작기와 겹쳐요. 더 늦은 날로 골라 주세요",
  "season would already be over": "이 날로 하면 작기가 이미 끝나요",
  "start date required": "날짜를 골라 주세요",
  "no current season": "지금 바꿀 작기가 없어요",
  "consent required": "약관에 동의해야 저장할 수 있어요",
  "not authenticated": "로그인이 풀렸어요. 다시 로그인해 주세요",
};

export const SAVE_FAILED_TEXT = "저장하지 못했어요. 잠시 뒤 다시 해 주세요";

/** `set_this_season_start` 오류(`code` · `message`) → 쉬운 말 (이슈 #219 승인 표). */
export function seasonStartError(
  code: string | null | undefined,
  message: string | null | undefined,
): string {
  void code; // 같은 코드가 여러 뜻이라 글(message)로 가른다
  return START_ERRORS[message ?? ""] ?? SAVE_FAILED_TEXT;
}

// ── 작기 밖이 되는 관수 기록 ──────────────────────────────────

type Window = { start: string; end: string };

/** 지금 작기 안의 관수 기록 중 새 작기 밖이 되는 것의 수 (날짜 비교만). */
export function logsOutside(
  dates: readonly string[],
  now: Window,
  next: Window,
): number {
  return dates.filter(
    (d) => d >= now.start && d <= now.end && (d < next.start || d > next.end),
  ).length;
}

// ── 올해 작기 카드의 글자 ─────────────────────────────────────

/** 큰 칸 글자. 시작 사건에 괄호가 있으면("심은 날(정식일)") 괄호 말은 아랫줄 앞에 붙인다. */
export function startHeadline(startEvent: string, start: string) {
  const date = monthDay(start, { tied: true });
  const m = /^(.+?)\((.+)\)$/.exec(startEvent);
  return m
    ? { title: `올해 ${m[1]} ${date}`, subPrefix: `${m[2]} · ` }
    : { title: `올해 시작 ${date}`, subPrefix: "" };
}

export function startSubline(
  source: "default" | "yearly" | "this_year",
  yearlyMmdd: string | null,
): string {
  return source === "this_year" && yearlyMmdd
    ? `올해만 바꿈 · 매년 기본 ${monthDay(`2000-${yearlyMmdd}`)}`
    : "매년 기본";
}

/** "지금 작기" 칸의 상태 꼬리표와 한 줄 (날짜 비교만). */
export function seasonLine(
  window: { start: string; end: string },
  today: string,
) {
  const badge =
    today < window.start
      ? "시작 전"
      : today <= window.end
        ? "작기 중"
        : "끝난 작기";
  return {
    badge: badge as "시작 전" | "작기 중" | "끝난 작기",
    text: `${window.start.slice(0, 4)}년 ${monthDay(window.start)} 시작 · ${Number(window.end.slice(5, 7))}월 ${tenDayPeriod(window.end)} 끝 예정`,
  };
}
