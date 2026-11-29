"use client";

import { useEffect, useState } from "react";

import { useMembersState } from "../shell/members-state";
import { useClosedNotices } from "../shell/notice-store";

/** `wait` 아직 확인 중(카드를 그리지 않는다) · `show` 권하기 카드 · `skip` 권하지 않음. */
export type FarmPromoState = "wait" | "show" | "skip";

/**
 * "농장 등록 권하기" 카드를 보여도 되는지 (이슈 #218, 결정 0078): 회원 · 동의함 · 농장 미등록 · 닫지 않음.
 * **로그인한 사람만** `GET /auth/farm` 을 한 번 부른다 — 비회원 · 회원제 끔은 요청이 없다.
 * 동의 전(403) · 읽기 실패는 권하지 않는다.
 */
export function useFarmPromo(): FarmPromoState {
  const signedIn = useMembersState().mode === "in";
  const closed = useClosedNotices().includes("farmPromo");
  const [answer, setAnswer] = useState<boolean | null>(null);
  const ask = signedIn && !closed;

  useEffect(() => {
    if (!ask) return;
    let alive = true;
    fetch("/auth/farm")
      .then(async (res) =>
        res.ok
          ? ((await res.json()) as { registered?: boolean }).registered ===
            false
          : false,
      )
      .catch(() => false)
      .then((eligible) => {
        if (alive) setAnswer(eligible);
      });
    return () => {
      alive = false;
    };
  }, [ask]);

  if (!ask) return "skip";
  if (answer === null) return "wait";
  return answer ? "show" : "skip";
}
