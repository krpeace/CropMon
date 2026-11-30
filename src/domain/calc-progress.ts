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

/* ── 진행 부품 (이슈 #239, 시안 15절) ── */

/** 저장 바의 끝 · 실패 칩이 평소 글로 돌아가기까지 (긴 잠깐 알림과 같은 길이, #240). 결과는 알림 센터에 남는다. */
export const BAR_RESULT_MS = 7_000;

/** 「보통」 구간의 끝이자 막대가 다 차는 때. 넘으면 늦어짐. */
export const CALC_SLOW_MS = 4 * 60_000;

/** DB 의 다시 계산 요청 · 끝난 시각 (본인 농장, `farm_calc_status`). */
export type CalcTimes = { requestedAt: string | null; doneAt: string | null };

export type ProgressKind = "running" | "late" | "done" | "failed";
export type Progress = {
  kind: ProgressKind;
  /** 막대 0 ~ 1 = 흐른 시간 ÷ 4분 (끝 · 실패는 1). */
  ratio: number;
  /** 「1분 35초째」 (반영 중 · 늦어짐만). */
  elapsedText: string | null;
  /** 「2분 40초 걸렸어요」 (끝만). */
  tookText: string | null;
};

export const PROGRESS_RUNNING = "계산 반영 중";
export const PROGRESS_LATE = "조금 늦어지고 있어요";
export const PROGRESS_LATE_SUB =
  "계산은 계속 하고 있어요. 끝나면 알려 드릴게요";
export const PROGRESS_DONE = CHANGED;
/** 실패 글은 지금 운영 문구 그대로 (작게 · 가운데). */
export const PROGRESS_FAILED = FAILED;
/** 크게(알림 센터)의 실패 설명 줄에만 더한다 (#239 승인 답 2). */
export const PROGRESS_FAILED_RETRY =
  "하루 두 번(오전 2시 · 오후 5시) 자동으로 다시 해 봐요";
/** 15분 다시 읽은 뒤에도 반영 중이면. */
export const PROGRESS_STALLED =
  "계산이 늦어지고 있어요. 잠시 뒤 다시 열어 보세요";

/** 「35초」 「1분 35초」 「4분」. */
export function durationText(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(s / 60);
  const r = s % 60;
  if (m === 0) return `${r}초`;
  return r === 0 ? `${m}분` : `${m}분 ${r}초`;
}

/**
 * 진행 부품의 값. 화면이 만드는 숫자는 **흐른 시간(지금 − requested_at)** 과 **걸린 시간(done_at − requested_at)** 뿐이다.
 * 기기 시계가 어긋나 음수면 0, 막대는 0 ~ 1 로 자른다. 남은 시간은 약속하지 않는다. 상태를 모르면 null.
 */
export function progressOf(
  phase: CalcPhase,
  times: CalcTimes | null,
  now: number,
): Progress | null {
  if (phase === "failed") {
    return { kind: "failed", ratio: 1, elapsedText: null, tookText: null };
  }
  if (!times?.requestedAt) return null;
  const req = Date.parse(times.requestedAt);
  if (phase === "pending") {
    const elapsed = Math.max(0, now - req);
    return {
      kind: elapsed > CALC_SLOW_MS ? "late" : "running",
      ratio: Math.min(1, elapsed / CALC_SLOW_MS),
      elapsedText: `${durationText(elapsed)}째`,
      tookText: null,
    };
  }
  if (phase === "ok") {
    const took = times.doneAt ? Date.parse(times.doneAt) - req : null;
    return {
      kind: "done",
      ratio: 1,
      elapsedText: null,
      tookText: took === null ? null : `${durationText(took)} 걸렸어요`,
    };
  }
  return null;
}

/** 화면 읽기 프로그램이 읽는 짧은 글 — 분이 바뀔 때만 달라진다(초마다 읽지 않게). */
export function progressAnnounce(p: Progress): string {
  if (p.kind === "late") return PROGRESS_LATE;
  if (p.kind === "done") return PROGRESS_DONE;
  if (p.kind === "failed") return PROGRESS_FAILED;
  const minutes = Math.floor((p.ratio * CALC_SLOW_MS) / 60_000);
  return minutes === 0
    ? `${PROGRESS_RUNNING}, 1분 안`
    : `${PROGRESS_RUNNING}, ${minutes}분째`;
}
