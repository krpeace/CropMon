/**
 * 저장 전 물 소비 달력 미리보기의 순수 규칙 (이슈 #237, 결정 0084). **물 계수 값을 만들지 않는다** —
 * 같은 꼭짓점(DB 값, 재배 방식을 바꿨으면 그 방식의 표값)을 새 시작일 · 단계 일수로 정한 **날짜 경계**에 놓을 뿐이다.
 */
import { type StageDays, seasonDates } from "./crop-settings";
import type { KcCurve } from "./kc-curve";

const DAY = 86_400_000;
const daysBetween = (a: string, b: string) =>
  Math.round((Date.parse(b) - Date.parse(a)) / DAY);

/**
 * 미리보기 곡선. `start` · `days` 가 없으면(날짜를 안 바꿈) 저장된 곡선의 날짜 그대로,
 * `kc` 가 있으면(재배 방식을 바꿈) 그 방식의 표값, 없으면 저장된 곡선의 꼭짓점 그대로.
 * 둘 다 안 바꿨으면 저장된 곡선 자체를 돌려준다.
 */
export function previewCurve(o: {
  saved: KcCurve;
  kc: { ini: number; mid: number; end: number } | null;
  start: string | null;
  days: StageDays | null;
}): KcCurve {
  if (!o.kc && (o.start === null || o.days === null)) return o.saved;
  const values = o.kc ?? o.saved;
  let dates = o.saved.dates;
  if (o.start !== null && o.days !== null) {
    const d = seasonDates(o.start, o.days);
    dates = {
      start: o.start,
      dev: d.stageStarts[1],
      mid: d.stageStarts[2],
      late: d.stageStarts[3],
      end: d.end,
    };
  }
  return { ini: values.ini, mid: values.mid, end: values.end, dates };
}

/**
 * 가로축 창. 곡선이 **모두** 그 해 3/15 ~ 12/15 안이면 그 고정 창(월 눈금 4월 ~ 12월),
 * 하나라도 밖이면(해를 넘는 작기 등) 지금 규칙 — 곡선들을 덮는 작기 길이.
 */
export function axisWindow(curves: readonly KcCurve[]): {
  start: string;
  end: string;
  fixed: boolean;
} {
  const year = curves[0].dates.start.slice(0, 4);
  const from = `${year}-03-15`;
  const to = `${year}-12-15`;
  if (curves.every((c) => c.dates.start >= from && c.dates.end <= to)) {
    return { start: from, end: to, fixed: true };
  }
  const starts = curves.map((c) => c.dates.start).sort();
  const ends = curves.map((c) => c.dates.end).sort();
  return { start: starts[0], end: ends[ends.length - 1], fixed: false };
}

/** 그래프 아래 바꿈 칩: 「시작 9일 늦춤」 「발아·개화기 +3일」 「과실 비대기 −2일」 「{재배 방식}」. */
export function changeChips(o: {
  savedStart: string;
  start: string;
  savedDays: StageDays;
  days: StageDays;
  stageNames: readonly string[];
  kcName: string | null;
}): string[] {
  const chips: string[] = [];
  const shift = daysBetween(o.savedStart, o.start);
  if (shift !== 0) {
    chips.push(`시작 ${Math.abs(shift)}일 ${shift > 0 ? "늦춤" : "앞당김"}`);
  }
  o.days.forEach((d, i) => {
    const diff = d - o.savedDays[i];
    if (diff !== 0) {
      chips.push(
        `${o.stageNames[i]} ${diff > 0 ? "+" : "−"}${Math.abs(diff)}일`,
      );
    }
  });
  if (o.kcName) chips.push(o.kcName);
  return chips;
}

export const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

const mixDate = (a: string, b: string, t: number) =>
  new Date(Date.parse(a) + (Date.parse(b) - Date.parse(a)) * t).toISOString();

/** 움직임의 한 칸: 꼭짓점 값과 날짜를 `t`(0~1) 만큼 사이로. 끝(1)이면 `b` 그대로, 처음(0)이면 `a` 와 같은 값. */
export function tweenCurve(a: KcCurve, b: KcCurve, t: number): KcCurve {
  if (t >= 1) return b;
  if (t <= 0) return { ...a, dates: { ...a.dates } };
  const mix = (x: number, y: number) => x + (y - x) * t;
  return {
    ini: mix(a.ini, b.ini),
    mid: mix(a.mid, b.mid),
    end: mix(a.end, b.end),
    dates: {
      start: mixDate(a.dates.start, b.dates.start, t),
      dev: mixDate(a.dates.dev, b.dates.dev, t),
      mid: mixDate(a.dates.mid, b.dates.mid, t),
      late: mixDate(a.dates.late, b.dates.late, t),
      end: mixDate(a.dates.end, b.dates.end, t),
    },
  };
}
