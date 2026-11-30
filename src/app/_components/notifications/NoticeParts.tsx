"use client";

import { useRouter } from "next/navigation";

import {
  CATEGORY_LABEL,
  itemTimeLabel,
  type FeedItem,
} from "@/domain/notifications";

import { Icon } from "../ui/Icon";
import { markRead } from "./notices-store";

/** 안 읽음 숫자 (주황 바탕 · 검정 글자, 대비 4.5:1 이상). */
export function UnreadBadge({
  text,
  className = "",
}: {
  text: string;
  className?: string;
}) {
  return (
    <span
      data-testid="unread-badge"
      aria-hidden="true"
      className={`bg-need-dot text-13 inline-flex h-5 min-w-5 flex-none items-center justify-center rounded-full px-1.25 leading-none font-bold text-black ${className}`}
    >
      {text}
    </span>
  );
}

/** 알림을 누름: 읽음으로 바꾸고 그 화면으로. 비회원의 농장 등록은 로그인 시트부터(마치면 `href` 로). */
export function useOpenNotice() {
  const router = useRouter();
  return (item: FeedItem) => {
    markRead([item]);
    router.push(
      item.login
        ? `/notifications?login=1&next=${encodeURIComponent(item.href)}`
        : item.href,
    );
  };
}

const iconTone = (item: FeedItem) =>
  item.category === "farm"
    ? "bg-lime/32 text-brand-ink"
    : "bg-fill/14 text-gray-ink";

type Props = {
  item: FeedItem;
  now: number;
  onOpen: (item: FeedItem) => void;
};

/** 알림 센터의 카드 한 장 (시안 `NotifCenter`). 안 읽음 = 흰 카드 + 연두 테두리 + 주황 점, 읽음 = 옅은 칠 + 가는 선. */
export function NoticeCard({ item, now, onOpen }: Props) {
  return (
    <button
      type="button"
      data-testid="notice-card"
      data-key={item.key}
      data-read={item.read}
      onClick={() => onOpen(item)}
      className={`text-ink flex w-full cursor-pointer items-start gap-3 rounded-[20px] p-3.5 text-left ring-inset ${
        item.read
          ? "bg-tile ring-ink-2/18 ring-1"
          : "bg-card ring-lime ring-[1.5px]"
      }`}
    >
      <span
        className={`flex size-11 flex-none items-center justify-center rounded-full ${iconTone(item)}`}
      >
        <Icon name={item.icon} size={22} strokeWidth={2.1} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.75">
        <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
          <span className="text-13 text-ink-2/85 font-bold">
            {CATEGORY_LABEL[item.category]}
          </span>
          {item.todo && (
            <span className="bg-need-bg text-need-fg text-12 rounded-full px-2 py-px font-bold">
              할 일
            </span>
          )}
          <span className="flex-1" />
          <span className="text-13 text-ink-2/75 whitespace-nowrap">
            {itemTimeLabel(item, now)}
          </span>
        </span>
        <span className="text-17 leading-snug font-bold">{item.title}</span>
        <span className="text-15 text-ink-2/85 leading-normal">
          {item.body}
        </span>
        <span className="text-15 text-brand-ink pt-1 font-bold">
          {item.action} ›
        </span>
      </span>
      {!item.read && (
        <span className="bg-need-dot mt-1.5 size-2.5 flex-none rounded-full">
          <span className="sr-only">안 읽음</span>
        </span>
      )}
    </button>
  );
}

/** PC 팝오버의 줄 (시안 `BellPlacement`). */
export function NoticeLine({ item, now, onOpen }: Props) {
  return (
    <button
      type="button"
      data-testid="notice-line"
      data-read={item.read}
      onClick={() => onOpen(item)}
      className="border-ink-2/15 text-ink flex w-full cursor-pointer items-start gap-2.5 border-t-(length:--hairline) px-1 py-2 text-left"
    >
      <span
        className={`flex size-9 flex-none items-center justify-center rounded-full ${iconTone(item)}`}
      >
        <Icon name={item.icon} size={19} strokeWidth={2.1} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-15 leading-snug font-bold">{item.title}</span>
        <span className="text-13 text-ink-2/85 leading-snug">
          {itemTimeLabel(item, now)} ·{" "}
          {item.todo ? "할 일" : CATEGORY_LABEL[item.category]}
        </span>
      </span>
      {!item.read && (
        <span className="bg-need-dot mt-1.5 size-2.25 flex-none rounded-full">
          <span className="sr-only">안 읽음</span>
        </span>
      )}
    </button>
  );
}
