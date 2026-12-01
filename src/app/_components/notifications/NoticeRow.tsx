"use client";

import { badgeText, runningSub } from "@/domain/notifications";

import { NavRow } from "../shell/Sheets";
import { UnreadBadge } from "./NoticeParts";
import { useNotices } from "./notices-store";

/** 내 계정 시트 · PC 설정 레일의 「알림」 줄: 알림 센터로, 안 읽음 숫자 + 「진행 중인 계산 1개」 (이슈 #240). */
export function NoticeRow({
  active = false,
  onClose,
}: {
  active?: boolean;
  onClose: () => void;
}) {
  const { unread, pending } = useNotices();
  const badge = badgeText(unread);
  return (
    <NavRow
      href="/notifications"
      icon="bell"
      label="알림"
      sub={runningSub(pending) ?? undefined}
      trailing={
        badge && (
          <>
            <UnreadBadge text={badge} />
            <span className="sr-only">안 읽음 {unread}개</span>
          </>
        )
      }
      active={active}
      onClose={onClose}
    />
  );
}
