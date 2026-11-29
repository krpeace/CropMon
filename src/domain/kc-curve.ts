/**
 * "물 소비 달력"의 선 모양 (이슈 #219, 결정 0079). **값은 만들지 않는다** — DB 가 준 꼭짓점(또는 재배 방식 표값) 셋을
 * 다섯 점에 놓고 곧은 선으로 잇기 위한 좌표만 만든다.
 */
export type KcCurve = {
  ini: number;
  mid: number;
  end: number;
  dates: {
    start: string;
    dev: string;
    mid: string;
    late: string;
    end: string;
  };
};

export type KcPoint = { date: string; kc: number };

/**
 * 물 계수를 **글자로** 보일 때의 표시 함수 하나: 소수 둘째 자리 반올림(절반은 올림).
 * DB(croplib-dp)는 반올림하지 않은 값을 준다 — 말풍선 · 꼬리표 · "같음" 비교는 이 함수를 쓰고, 그래프 좌표는 받은 값 그대로 쓴다.
 */
export const kcText = (value: number): string =>
  // 부동소수 오차(1.005 * 100 = 100.4999…)에 흔들리지 않게 아주 작은 값을 더한다
  (Math.round(value * 100 + 1e-9) / 100).toFixed(2);

/** 시작(ini) → 발육 시작(ini) → 중기 시작(mid) → 후기 시작(mid) → 끝(end). */
export function curvePoints(c: KcCurve): KcPoint[] {
  return [
    { date: c.dates.start, kc: c.ini },
    { date: c.dates.dev, kc: c.ini },
    { date: c.dates.mid, kc: c.mid },
    { date: c.dates.late, kc: c.mid },
    { date: c.dates.end, kc: c.end },
  ];
}

/** 네 구간. 중기 값이 미확정이면 중기 구간, 후기 값이 미확정이면 후기 구간을 점선으로. */
export function curveSegments(
  points: readonly KcPoint[],
  final: { midFinal: boolean; endFinal: boolean },
) {
  const dashed = [false, false, !final.midFinal, !final.endFinal];
  return dashed.map((d, i) => ({
    from: points[i],
    to: points[i + 1],
    dashed: d,
  }));
}

const DAY = 86_400_000;
/** 세로축의 아래 · 위 (물 계수). */
const KC_MIN = 0.2;
const KC_MAX = 1.35;
export const KC_TICKS = [0.4, 0.8, 1.2] as const;
/** 달 글자 하나가 차지하는 가로 자리(%)와, 오른쪽 끝에서 남겨 둘 자리(%). */
const LABEL_ROOM = 9;
const LABEL_EDGE = 3;

/** 가로 0~100 = 작기 시작 ~ 끝(날짜 순서), 세로 0~100 (0 이 위). */
export function kcGeometry(start: string, end: string) {
  const from = Date.parse(start);
  const span = Math.max(DAY, Date.parse(end) - from);
  const x = (date: string) => ((Date.parse(date) - from) / span) * 100;
  const y = (kc: number) =>
    100 -
    ((Math.min(KC_MAX, Math.max(KC_MIN, kc)) - KC_MIN) / (KC_MAX - KC_MIN)) *
      100;
  // 눈금: 첫 달은 시작 자리, 그 뒤는 매달 1일
  const months = [{ label: `${Number(start.slice(5, 7))}월`, left: 0 }];
  let year = Number(start.slice(0, 4));
  let month = Number(start.slice(5, 7));
  for (;;) {
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
    const first = `${year}-${String(month).padStart(2, "0")}-01`;
    if (first > end) break;
    months.push({ label: `${month}월`, left: x(first) });
  }
  // 시작 달 글자가 다음 달 글자와 겹치면 빼고, 오른쪽 끝에 붙어 밖으로 나가는 글자도 뺀다
  if (months.length > 1 && months[1].left < LABEL_ROOM) months.shift();
  return { x, y, months: months.filter((m) => m.left <= 100 - LABEL_EDGE) };
}
