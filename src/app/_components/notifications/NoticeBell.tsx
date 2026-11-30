"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { badgeText, bellState } from "@/domain/notifications";

import { Icon } from "../ui/Icon";
import { ProgressChip } from "../ui/ProgressChip";
import { NoticeLine, UnreadBadge, useOpenNotice } from "./NoticeParts";
import { markRead, openedNotices, useNotices } from "./notices-store";

/** PC 팝오버에 보이는 알림 수. */
const POPOVER_ITEMS = 5;

/**
 * 머리 줄의 벨 (이슈 #240, 시안 `BellPlacement`): 프로필 왼쪽 44 원. 안 읽음 숫자(9 넘으면 「9+」),
 * 계산 중이고 안 읽음이 없으면 모래시계 점. 휴대폰은 알림 센터로, PC 는 팝오버.
 * **회원제를 끄면 없다.** 자리(44)는 서버 HTML 에 두고 CSS(`[data-bell]`)가 `<html data-members>` 로 가른다 — 밀림 없음.
 */
export function NoticeBell({ variant }: { variant: "desktop" | "mobile" }) {
  const { mode } = useNotices();
  return (
    <span data-bell={variant} className="relative size-11 flex-none">
      {mode !== "off" &&
        (variant === "mobile" ? <MobileBell /> : <DesktopBell />)}
    </span>
  );
}

function useBell() {
  const { unread, pending } = useNotices();
  return bellState(unread, pending);
}

function BellFace({
  state,
  className,
}: {
  state: ReturnType<typeof bellState>;
  className: string;
}) {
  return (
    <>
      <span
        className={`text-ink flex size-11 items-center justify-center rounded-full ${className}`}
      >
        <Icon name="bell" size={23} strokeWidth={2.1} />
      </span>
      {state.badge && (
        <UnreadBadge
          text={state.badge}
          className="ring-bg absolute -top-0.75 -right-0.75 ring-2"
        />
      )}
      {state.hourglass && (
        <span
          data-testid="bell-hourglass"
          className="bg-need-dot ring-bg absolute -top-1 -right-1 flex size-5.5 items-center justify-center rounded-full text-black ring-2"
        >
          <svg
            width="13"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M6 2h12M6 22h12M7 2c0 6 5 7 5 10s-5 4-5 10M17 2c0 6-5 7-5 10s5 4 5 10" />
          </svg>
        </span>
      )}
    </>
  );
}

function MobileBell() {
  const state = useBell();
  return (
    <Link
      href="/notifications"
      aria-label={state.label}
      className="relative block size-11 rounded-full"
    >
      <BellFace state={state} className="bg-card shadow-hairline" />
    </Link>
  );
}

function DesktopBell() {
  const state = useBell();
  const pathname = usePathname();
  // 연 화면에서만 열려 있다 (다른 화면으로 옮기면 닫힘)
  const [openAt, setOpenAt] = useState<string | null>(null);
  const open = openAt === pathname;
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpenAt(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpenAt(null);
      button.current?.focus();
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={root}>
      <button
        ref={button}
        type="button"
        aria-label={state.label}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          if (!open) openedNotices();
          setOpenAt(open ? null : pathname);
        }}
        className="relative block size-11 cursor-pointer rounded-full"
      >
        <BellFace
          state={state}
          className={`bg-fill/12 ${open ? "ring-lime ring-2" : ""}`}
        />
      </button>
      {open && <Popover onClose={() => setOpenAt(null)} />}
    </div>
  );
}

function Popover({ onClose }: { onClose: () => void }) {
  const { items, unread, pending, times, stalled, ready, canPromise, now } =
    useNotices();
  const openNotice = useOpenNotice();
  const badge = badgeText(unread);
  return (
    <div
      role="dialog"
      aria-label="알림"
      className="fz-follow rounded-card bg-card shadow-popover absolute top-13 right-0 z-30 flex max-h-[75vh] w-102 flex-col gap-2.5 overflow-y-auto p-3.5"
    >
      <div className="flex min-h-9 items-center gap-2 px-1">
        <span className="text-18 font-bold">알림</span>
        {badge && <UnreadBadge text={badge} />}
        <span className="flex-1" />
        <button
          type="button"
          disabled={unread === 0}
          onClick={() => markRead(items)}
          className="text-14 text-brand-ink h-9 cursor-pointer font-bold disabled:cursor-default disabled:opacity-40"
        >
          모두 읽음
        </button>
        <Link
          href="/notifications/settings"
          aria-label="알림 설정"
          onClick={onClose}
          className="text-ink flex size-9 items-center justify-center rounded-full"
        >
          <Icon name="sliders" size={20} strokeWidth={2.1} />
        </Link>
      </div>
      {pending && (
        <ProgressChip
          size="m"
          phase="pending"
          times={times}
          stalled={stalled}
          closeHint={canPromise}
        />
      )}
      {ready && items.length === 0 && !pending && (
        <p className="text-15 text-ink-2/85 m-0 px-1 py-4 text-center">
          새 알림이 없어요
        </p>
      )}
      {items.length > 0 && (
        <div className="flex flex-col">
          {items.slice(0, POPOVER_ITEMS).map((item) => (
            <NoticeLine
              key={item.key}
              item={item}
              now={now}
              onOpen={(i) => {
                onClose();
                openNotice(i);
              }}
            />
          ))}
        </div>
      )}
      <Link
        href="/notifications"
        onClick={onClose}
        className="border-ink-2/15 text-16 text-brand-ink flex min-h-11 flex-none items-center justify-center border-t-(length:--hairline) font-bold"
      >
        알림 센터 열기 ›
      </Link>
    </div>
  );
}
