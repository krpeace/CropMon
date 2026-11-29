/** 물 화면의 올해 시작일 확인 줄이 보내는 요청 (이슈 #221). */
import { daysInMonth, type StartChoice } from "./crop-settings";

export type SeasonAction =
  { action: "confirm" } | ({ action: "start" } & StartChoice);

export const TOO_LATE_TEXT = "오늘까지만 고를 수 있어요";

const KEYS: Record<string, readonly string[]> = {
  confirm: ["action"],
  start: ["action", "scope", "mmdd"],
};

function isMmdd(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{2}-\d{2}$/.test(value)) return false;
  const [month, day] = value.split("-").map(Number);
  return month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(month);
}

/** 모양이 틀리면 null. 모르는 칸은 받지 않는다(농장 번호를 넘길 길이 없게). */
export function parseSeasonAction(body: unknown): SeasonAction | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const o = body as Record<string, unknown>;
  const keys = typeof o.action === "string" ? KEYS[o.action] : undefined;
  if (!keys || Object.keys(o).some((k) => !keys.includes(k))) return null;
  if (o.action === "confirm") return { action: "confirm" };
  if (o.scope !== "this" && o.scope !== "yearly") return null;
  return isMmdd(o.mmdd)
    ? { action: "start", scope: o.scope, mmdd: o.mmdd }
    : null;
}
