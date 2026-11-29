/** 종합 화면 자동 순환 및 주기적 자료 갱신 판정 로직. */

export type RotationCondition = {
  auto: boolean;
  visible: boolean;
  sheet: boolean;
  popover: boolean;
  pos: number | null;
  /** 데스크톱 폭(1024 이상)인가. 휴대폰에서는 자동 전환을 돌리지 않는다 (결정 0053). */
  desktop: boolean;
};

/** 종합 화면 자동 전환(5초 순환)을 계속 돌릴지 판단한다. 데스크톱 폭이 아니면 늘 멈춘다. */
export function shouldRunRotation({
  auto,
  visible,
  sheet,
  popover,
  pos,
  desktop,
}: RotationCondition): boolean {
  return desktop && auto && visible && !sheet && !popover && pos !== null;
}

/** 단추로 고른 값. 내 농장을 볼 때와 지역 보기를 따로 기억한다(고른 적 없으면 null). */
export type RotateChoice = { mine: boolean | null; region: boolean | null };

/** 자동 전환 켬/끔: 지역 보기 · 비회원은 켜진 채, **내 농장을 보면 꺼진 채** 시작한다 (이슈 #220). */
export function autoRotateOn(viewingMine: boolean, choice: RotateChoice) {
  return viewingMine ? (choice.mine ?? false) : (choice.region ?? true);
}

export type RefreshCondition = {
  isHidden: boolean;
  lastRefreshedAt: number;
  now: number;
  intervalMs: number;
};

/** 켜 둔 화면에서 서버 자료를 새로고침(router.refresh)할 시점인지 판단한다. */
export function shouldRefreshData({
  isHidden,
  lastRefreshedAt,
  now,
  intervalMs,
}: RefreshCondition): boolean {
  if (isHidden) return false;
  return now - lastRefreshedAt >= intervalMs;
}
