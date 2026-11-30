"use client";

import { badgeText } from "@/domain/notifications";

import { UnreadBadge } from "./NoticeParts";
import { useNotices } from "./notices-store";

/** 휴대폰 위 바의 제목 「알림」 옆 안 읽음 숫자. */
export function NoticeTitleBadge() {
  const badge = badgeText(useNotices().unread);
  return badge ? <UnreadBadge text={badge} /> : null;
}
