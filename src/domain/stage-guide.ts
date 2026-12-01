/**
 * 물 소비 달력의 단계 설명 (이슈 #254, 결정 0084). **물 계수를 만들지 않는다** — 지금 그리는 곡선의 꼭짓점을
 * 글자로 적고, 기간 · 일수는 그 곡선의 날짜 경계에서 날짜만 뺀다. 화면 · DB · 네트워크를 모른다.
 */
import { STAGE_FAO } from "./crop-settings";
import { monthDay } from "./datetime";
import { type KcCurve, kcText } from "./kc-curve";
import { addDays } from "./water-outlook";

type Dates = KcCurve["dates"];

/** 작물 공통 한 줄 풀이 (검토 확정). */
export const STAGE_NOTES = [
  "싹이 트고 잎이 아직 적어서 물을 적게 써요",
  "잎과 가지가 자라면서 물 쓰는 양이 날마다 늘어요",
  "잎이 다 자라서 같은 날씨에도 물을 가장 많이 써요",
  "거둘 때가 가까워지면서 물 쓰는 양이 줄어요",
] as const;

export const PEAK_STAGE = 2;
export const PEAK_BADGE = "물을 가장 많이 쓰는 때";

const startsOf = (d: Dates) => [d.start, d.dev, d.mid, d.late];

/** 처음 고른 단계: 오늘이 속한 단계, 작기 밖이면 중기. 경계일은 새 단계, 작기 끝(끝 포함)은 후기. */
export function initialStage(today: string, dates: Dates): number {
  if (today < dates.start || today > dates.end) return PEAK_STAGE;
  const starts = startsOf(dates);
  let stage = 0;
  starts.forEach((from, i) => {
    if (today >= from) stage = i;
  });
  return stage;
}

export type StageSpan = { from: string; to: string; days: number };

/** 단계의 첫날 ~ 끝날(다음 경계 전날, 후기는 작기 끝)과 일수. */
export function stageSpan(dates: Dates, stage: number): StageSpan {
  const starts = startsOf(dates);
  const from = starts[stage];
  const to = stage < 3 ? addDays(starts[stage + 1], -1) : dates.end;
  const days = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
  return { from, to, days };
}

/** 초기 = ini, 발육기 = 「ini → mid」, 중기 = mid, 후기 = 「mid → end」. 사이 값은 만들지 않는다. */
export function stageKcText(
  curve: Pick<KcCurve, "ini" | "mid" | "end">,
  stage: number,
): string {
  const [ini, mid, end] = [curve.ini, curve.mid, curve.end].map(kcText);
  return [ini, `${ini} → ${mid}`, mid, `${mid} → ${end}`][stage];
}

/** 「중기 · 과실 비대기」. 작물 단계 이름이 없거나 같으면 「중기」만. */
export function stageTitle(stage: number, labels: readonly string[]): string {
  const fao = STAGE_FAO[stage];
  const label = labels[stage];
  return label && label !== fao ? `${fao} · ${label}` : fao;
}

export const stagePeriodText = (s: StageSpan) =>
  `${monthDay(s.from)} ~ ${monthDay(s.to)} · ${s.days}일`;

const slash = (iso: string) =>
  `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;

/** 휴대폰 한 줄의 짧은 날짜 「6/30 ~ 9/27」. */
export const stageShortText = (s: StageSpan) =>
  `${slash(s.from)} ~ ${slash(s.to)}`;
