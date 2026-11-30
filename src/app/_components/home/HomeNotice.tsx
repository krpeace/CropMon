"use client";

import { pickNotice } from "@/domain/notice";

import { useMembersState } from "../shell/members-state";
import { closeNotice, useClosedNotices } from "../shell/notice-store";
import { NoticeCard } from "./NoticeCard";

/**
 * 종합 맨 위 알리기 카드 (이슈 #168, 결정 0055) — **회원제를 끈 화면(지금 알파)에만** 있다.
 * 회원제를 켜면 알리기 카드(글씨 크기 · 농장 등록 권하기)는 알림 센터로 옮겨 가고 종합에는 없다 (이슈 #240, 결정 0085).
 * 서버가 카드를 그려 두고, 이미 닫은 사람 · 켠 서버에서는 CSS 가 첫 그리기부터 숨긴다(밀림 · 깜박임 없음).
 */
export function HomeNotice({ fontSizeHref }: { fontSizeHref: string }) {
  const closed = useClosedNotices();
  const members = useMembersState();
  if (members.mode !== "off") return null;
  if (pickNotice({ fontSize: !closed.includes("fontSize") }) !== "fontSize") {
    return null;
  }
  return (
    <div data-home-notice="" className="contents">
      <NoticeCard
        id="fontSize"
        text="글씨가 작으면 크게 볼 수 있어요"
        buttonLabel="글씨 크기"
        href={fontSizeHref}
        onClose={() => closeNotice("fontSize")}
      />
    </div>
  );
}
