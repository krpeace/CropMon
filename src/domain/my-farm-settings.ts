/**
 * 「내 농장 설정」 한 화면의 순수 규칙 (이슈 #235, 결정 0083). 화면 · DB · 네트워크를 모른다.
 * 밭 · 흙(`/auth/farm`)과 올해 작기(`/auth/farm/crop`) 두 저장 길을 **저장 한 번**에 차례로 부른다.
 */
import { monthDay } from "./datetime";
import { DEFAULT_FARM_NAME, type FarmInput } from "./farm-settings";
import { addDays } from "./water-outlook";

export type SettingsTab = "field" | "season";

/** `?tab=` 읽기. `season` 만 「올해 작기」, 없거나 모르는 값은 「밭 · 흙」. */
export function parseTab(value: string | string[] | undefined): SettingsTab {
  const v = Array.isArray(value) ? value[0] : value;
  return v === "season" ? "season" : "field";
}

const nameOf = (i: FarmInput) => i.name.trim() || DEFAULT_FARM_NAME;

/** 작목이나 작형을 바꿨나 (저장된 농장이 있을 때만). */
export const seasonChanged = (saved: FarmInput | null, input: FarmInput) =>
  saved !== null &&
  (saved.cropId !== input.cropId || saved.seasonTypeId !== input.seasonTypeId);

/** 밭 · 흙에서 바뀐 곳의 이름 (화면 순서). 등록 전은 세지 않는다. 면적 단위만 바꾼 것은 값이 같아 빠진다. */
export function farmItems(saved: FarmInput | null, input: FarmInput): string[] {
  if (saved === null) return [];
  const items: string[] = [];
  if (
    saved.address !== input.address ||
    saved.bjdCode !== input.bjdCode ||
    saved.lat !== input.lat ||
    saved.lon !== input.lon ||
    saved.stnId !== input.stnId
  ) {
    items.push("주소");
  }
  if (seasonChanged(saved, input)) items.push("작목 · 작형");
  if (saved.areaM2 !== input.areaM2) items.push("관수 면적");
  if (
    saved.soilCode !== input.soilCode ||
    saved.soilSource !== input.soilSource
  ) {
    items.push("흙의 종류");
  }
  if (saved.zrM !== input.zrM) items.push("뿌리 깊이");
  if (saved.irrigationMethod !== input.irrigationMethod)
    items.push("관수 방법");
  if (nameOf(saved) !== nameOf(input)) items.push("농장 이름");
  return items;
}

/** 「흙과 뿌리」 카드에서 고르는 것 (#252). 나머지 밭 쪽 바뀜은 「농장 정보」 카드다. */
const SOIL_ITEMS: readonly string[] = ["흙의 종류", "뿌리 깊이"];

/** 카드 제목 옆 「아직 저장 전」 — `farmItems` · `cropItems` 가 낸 이름을 카드 셋으로 가른다. */
export const cardDirty = (
  field: readonly string[],
  season: readonly string[],
) => ({
  farm: field.some((i) => !SOIL_ITEMS.includes(i)),
  soil: field.some((i) => SOIL_ITEMS.includes(i)),
  season: season.length > 0,
});

/** 올해 작기에서 바뀐 곳의 이름. */
export function cropItems(changed: {
  start: boolean;
  days: boolean;
  kc: boolean;
}): string[] {
  return [
    changed.start && "시작일",
    changed.days && "단계 일수",
    changed.kc && "재배 방식",
  ].filter((x): x is string => typeof x === "string");
}

/** 저장 바 왼쪽 글자: 「바뀐 곳 n · 이름, 이름 외」. */
export function barText(items: readonly string[]): string {
  if (items.length === 0) return "바꾼 것이 없어요";
  const names = items.slice(0, 2).join(", ");
  return `바뀐 곳 ${items.length} · ${names}${items.length > 2 ? " 외" : ""}`;
}

export type SaveStep = "farm" | "crop";

/**
 * 저장 한 번에 부를 길과 순서: 밭 · 흙 → 올해 작기. 작목 · 작형을 바꾼 저장은 밭 · 흙만이다 —
 * 새 작형의 올해 작기는 저장된 뒤에 생긴다. (작물 → 뿌리 깊이 두 번 쓰기는 `/auth/farm` 이 서버 안에서 한다, 결정 0076-7.)
 */
export function savePlan(dirty: {
  farm: boolean;
  crop: boolean;
  seasonChanged: boolean;
}): SaveStep[] {
  const steps: SaveStep[] = [];
  if (dirty.farm) steps.push("farm");
  if (dirty.crop && !dirty.seasonChanged) steps.push("crop");
  return steps;
}

export type StepResult = "ok" | "failed";

/**
 * 저장 뒤 잠깐 알림. 첫 저장이 실패하면 알림 없이(그 칸의 오류 줄이 말한다), 밭 · 흙만 되고 올해 작기가 실패하면 그렇게 말한다.
 * 고친 값을 화면에 남기는 것은 각 칸이 스스로 한다(성공한 칸만 저장된 값으로 바뀜, #243 검토).
 */
export function saveOutcome(
  results: Partial<Record<SaveStep, StepResult>>,
  registering: boolean,
): { toast: string | null } {
  const ran = (["farm", "crop"] as const).filter((s) => results[s]);
  const first = ran[0];
  if (!first || results[first] === "failed") return { toast: null };
  if (results.crop === "failed") {
    return { toast: "농장 정보는 저장했어요. 올해 작기는 저장하지 못했어요" };
  }
  return { toast: registering ? "농장을 등록했어요" : "저장했어요" };
}

/** PC 2단 기준 (#236): 폭 1024 이상(`desktop`)이고 큰 글씨(130% 이상, `data-fz-big`)가 아닐 때. CSS 변형 `two-col` 과 같은 규칙이다. */
export const TWO_COLUMN_MIN_WIDTH = 1024;
export const isTwoColumn = (screen: { width: number; big: boolean }) =>
  screen.width >= TWO_COLUMN_MIN_WIDTH && !screen.big;

/** 작목을 바꿔 올해 작기에서 고친 값을 지웠을 때 한 번 띄우는 알림. */
export const SEASON_EDITS_CLEARED =
  "올해 작기에서 고친 값은 작목을 바꿔서 지웠어요";

/** 작목 · 작형을 바꾼 채 「올해 작기」 탭을 열면 보이는 한 줄. */
export const SEASON_LOCKED_NOTE =
  "작목을 바꿨어요. 저장하면 새 작형의 올해 작기를 맞출 수 있어요";

/** 「물을 가장 많이 쓰는 때 ○월 ○일 ~ ○월 ○일」 = 중기 시작 ~ 후기 시작 전날. 꼭짓점 · 단계 경계 날짜 그대로(새 값 없음). */
export const peakWindow = (dates: { mid: string; late: string }) =>
  `물을 가장 많이 쓰는 때 ${monthDay(dates.mid)} ~ ${monthDay(addDays(dates.late, -1))}`;
