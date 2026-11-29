"use client";

import { useFarmContext } from "../shell/farm-context-store";
import { useClosedNotices } from "../shell/notice-store";

/** `wait` 아직 확인 중(카드를 그리지 않는다) · `show` 권하기 카드 · `skip` 권하지 않음. */
export type FarmPromoState = "wait" | "show" | "skip";

/**
 * "농장 등록 권하기" 카드를 보여도 되는지 (이슈 #218, 결정 0078): 회원 · 동의함 · 농장 미등록 · 닫지 않음.
 * 등록 여부는 "내 농장 맥락"(이슈 #220)이 읽은 `GET /auth/farm` 의 답을 같이 쓴다 — **로그인한 사람만** 부른다.
 * 동의 전(403) · 읽기 실패는 권하지 않는다.
 */
export function useFarmPromo(): FarmPromoState {
  const { signedIn, state, loading } = useFarmContext();
  const closed = useClosedNotices().includes("farmPromo");

  if (!signedIn || closed) return "skip";
  if (loading) return "wait";
  return state.status === "ready" && !state.registered ? "show" : "skip";
}
