/**
 * "계산 반영 중"의 공통 글과 끝남 알림 (이슈 #230). 화면 · DB · 네트워크를 모른다.
 * 상태는 `farm_calc_status` 의 `requested_at` · `done_at` · `result` 비교로만 정한다(`calcPhase`, `farm-water.ts`).
 */

/** 저장 뒤 계산이 끝날 때까지(깨우기 2분 창 + 실행) 보통 걸리는 시간. */
export const CALC_DURATION = "보통 2~4분 걸려요";

export const CALC_PENDING_LINE = `계산 반영 중 · ${CALC_DURATION}`;

/** `unknown` = 상태를 읽지 못했거나 계산한 적을 알 수 없다. 끝남으로 치지 않는다. */
export type CalcPhase = "pending" | "ok" | "failed" | "unknown";

const CHANGED = "새 값으로 바뀌었어요";
/** 계산은 끝났는데 그 화면에 보일 농장 값이 없다(작기 전 등). */
const FINISHED = "계산이 끝났어요";
/** 곧바로 다시 계산하지 않으므로 다시 하겠다고 약속하지 않는다 (이슈 #230 승인 1). */
const FAILED = "계산하지 못했어요. 설정은 저장돼 있어요";

/** 열어 둔 화면에서 반영 중 → 끝남이 된 때의 알림 한 줄. 그 밖(처음부터 끝남 포함)은 null. */
export function calcDoneNotice(
  before: CalcPhase | null,
  after: CalcPhase,
  hasValue: boolean,
): string | null {
  if (before !== "pending") return null;
  if (after === "ok") return hasValue ? CHANGED : FINISHED;
  return after === "failed" ? FAILED : null;
}
