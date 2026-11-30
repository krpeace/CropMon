"use client";

import { useEffect } from "react";

import { usePendingPoll } from "../shell/pending-poll";
import {
  refreshNotices,
  refreshNoticesIfStale,
  setNoticesStalled,
  useNotices,
} from "./notices-store";

/**
 * 알림을 다시 읽는 때를 정하는 **한 곳** (이슈 #240). 보이는 것이 없고 layout 에 하나만 둔다.
 * 반영 중에는 기존 다시 읽기 규칙(`startPendingPoll`), 그 밖에는 탭으로 돌아왔고 읽은 지 1분이 넘었을 때만.
 */
export function NoticeSync() {
  const { mode, pending } = useNotices();
  const stalled = usePendingPoll(pending, refreshNotices);
  useEffect(() => setNoticesStalled(stalled), [stalled]);
  useEffect(() => {
    if (mode !== "in" || pending) return;
    const onVisible = () => {
      if (document.visibilityState === "visible") refreshNoticesIfStale();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [mode, pending]);
  return null;
}
