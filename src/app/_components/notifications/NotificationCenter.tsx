"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import {
  badgeText,
  filterFeed,
  FOOT_GUEST,
  FOOT_MEMBER,
  groupFeed,
  NOTICE_FILTERS,
  type FeedItem,
  type NoticeFilter,
} from "@/domain/notifications";

import { useSheet } from "../shell/sheet-context";
import { Icon } from "../ui/Icon";
import { ProgressChip } from "../ui/ProgressChip";
import { NoticeCard, UnreadBadge, useOpenNotice } from "./NoticeParts";
import { markRead, openedNotices, useNotices } from "./notices-store";

const LABEL = "fz-cap text-14 text-ink-2/85 m-0 px-1 pt-1.5 font-bold";

/**
 * 알림 센터 `/notifications` (이슈 #240, 시안 `NotifCenter` · `NotifStates`, 규칙 14절).
 * 칩 [전체 · 내 농장 · 계정 · 안내] + 「모두 읽음」 → (비회원) 로그인 카드 → 「진행 중」 → 「오늘」 「이전」.
 * 진행 카드는 저장하지 않고 계산 상태를 그때 보여 준다 — 끝나면 카드가 없어지고 결과 한 줄이 생긴다.
 * 휴대폰은 위 바가 뒤로 · 제목 · 숫자 · ⚙ 를 갖고, 데스크톱은 이 화면의 제목 줄이 갖는다.
 */
export function NotificationCenter() {
  const n = useNotices();
  const [filter, setFilter] = useState<NoticeFilter>("all");
  const openNotice = useOpenNotice();
  const { open } = useSheet();
  // 센터를 열 때 다시 읽는다
  useEffect(() => openedNotices(), []);

  const guest = n.mode === "anon";
  const badge = badgeText(n.unread);
  const showRunning = n.pending && (filter === "all" || filter === "farm");
  const empty = n.ready && !guest && n.items.length === 0 && !n.pending;
  const shown = filterFeed(n.items, filter);
  const { today, earlier } = groupFeed(shown, n.now);

  const section = (label: string, list: FeedItem[]) =>
    list.length > 0 && (
      <section aria-label={label} className="flex flex-col gap-2.5">
        <h2 className={LABEL}>{label}</h2>
        {list.map((item) => (
          <NoticeCard
            key={item.key}
            item={item}
            now={n.now}
            onOpen={openNotice}
          />
        ))}
      </section>
    );

  return (
    <div className="mx-auto flex w-full max-w-150 flex-col gap-2.5 pb-6">
      <div className="desktop:flex desktop:items-center desktop:gap-2 desktop:pt-1">
        <h1 className="text-24 max-desktop:sr-only m-0 font-bold">알림</h1>
        {badge && <UnreadBadge text={badge} className="max-desktop:hidden" />}
        <span className="flex-1" />
        <Link
          href="/notifications/settings"
          aria-label="알림 설정"
          className="bg-card text-ink shadow-hairline max-desktop:hidden flex size-11 items-center justify-center rounded-full"
        >
          <Icon name="sliders" size={22} strokeWidth={2.1} />
        </Link>
      </div>

      {!n.ready && (
        <p role="status" className="text-16 text-ink-2/85 m-0 px-1 py-6">
          {n.failed
            ? "알림을 불러오지 못했어요. 잠시 뒤 다시 확인해 주세요."
            : "불러오는 중"}
        </p>
      )}

      {n.ready && !empty && (
        <div className="flex flex-wrap items-center gap-1.5">
          <div
            role="group"
            aria-label="알림 갈래"
            className="flex flex-wrap items-center gap-1.5"
          >
            {NOTICE_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={`fz-cap text-15 min-h-10 cursor-pointer rounded-full px-3.5 font-bold whitespace-nowrap ring-[1.5px] ring-inset ${
                  filter === f.id
                    ? "bg-brand ring-brand text-white"
                    : "bg-card text-ink ring-ink-2/18"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <span className="flex-1" />
          <button
            type="button"
            disabled={n.unread === 0}
            onClick={() => markRead(n.items)}
            className="fz-cap text-14 text-brand-ink min-h-11 cursor-pointer px-0.5 font-bold whitespace-nowrap disabled:cursor-default disabled:opacity-40"
          >
            모두 읽음
          </button>
        </div>
      )}

      {guest && (
        <section
          aria-label="로그인 안내"
          className="rounded-card bg-lime/12 ring-lime flex flex-col gap-2.5 p-4 ring-[1.5px] ring-inset"
        >
          <div className="flex gap-2.5">
            <Icon
              name="lock"
              size={22}
              className="text-brand-ink mt-0.5 flex-none"
            />
            <div className="flex flex-col gap-0.75">
              <b className="text-17 leading-snug">
                로그인하면 내 농장 알림도 여기 모여요
              </b>
              <span className="text-14 text-ink-2/85 leading-snug">
                지금은 사용 안내만 보여요 · 이 기기에 저장돼요
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => open("login")}
            className="bg-brand text-16 fh-44 cursor-pointer self-start rounded-full px-5.5 font-bold text-white"
          >
            로그인
          </button>
        </section>
      )}

      {showRunning && (
        <section aria-label="진행 중" className="flex flex-col gap-2.5">
          <h2 className={LABEL}>진행 중</h2>
          <ProgressChip
            size="l"
            phase="pending"
            times={n.times}
            stalled={n.stalled}
            closeHint={n.canPromise}
          />
        </section>
      )}

      {empty && (
        <div className="flex flex-col items-center gap-2.5 px-6 pt-20 text-center">
          <span className="bg-fill/14 text-ink-2/60 flex size-21 items-center justify-center rounded-full">
            <Icon name="bell" size={40} strokeWidth={1.8} />
          </span>
          <b className="text-20 leading-snug">새 알림이 없어요</b>
          <span className="text-15 text-ink-2/85 leading-normal text-pretty">
            농장 계산이 끝나거나 알려 드릴 일이 생기면 여기에 모여요
          </span>
          <Link
            href="/notifications/settings"
            className="text-16 text-brand-ink fh-44 flex items-center px-2 font-bold"
          >
            알림 설정 ›
          </Link>
        </div>
      )}

      {n.ready && !empty && shown.length === 0 && !showRunning && (
        <p className="text-16 text-ink-2/85 m-0 px-1 py-8 text-center">
          {filter === "all" ? "새 알림이 없어요" : "이 갈래의 알림이 없어요"}
        </p>
      )}

      {section("오늘", today)}
      {section("이전", earlier)}

      {n.ready && !empty && (
        <p className="text-13 text-ink-2/75 m-0 pt-2.5 text-center leading-normal">
          {guest ? FOOT_GUEST : FOOT_MEMBER}
        </p>
      )}
    </div>
  );
}
