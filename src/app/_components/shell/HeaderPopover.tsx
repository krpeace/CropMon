"use client";

import { usePathname } from "next/navigation";
import { type ReactNode, type RefObject, useEffect, useRef } from "react";

/**
 * PC 머리 줄 아이콘(알림 · 내 계정) 아래의 팝오버 — 같은 모양(폭 400 · 모서리 · 그림자)과 같은 닫기 규칙
 * (이슈 #251, 시안 v0.4.9 규칙 ②). 바깥을 누르면 · Esc · 화면을 옮기면 닫히고, Esc 는 연 단추로 포커스를 돌려준다.
 * `anchorRef` 는 연 단추와 이 팝오버를 함께 감싼 상자다. **함께 열리지 않는 것**은 열림을 `sheet-context` 의 한 값으로 두기 때문이다.
 */
export function HeaderPopover({
  label,
  anchorRef,
  onClose,
  children,
}: {
  label: string;
  anchorRef: RefObject<HTMLDivElement | null>;
  onClose: () => void;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const openedAt = useRef(pathname);

  useEffect(() => {
    if (pathname !== openedAt.current) onClose();
  }, [pathname, onClose]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (!anchorRef.current?.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      onClose();
      anchorRef.current?.querySelector("button")?.focus();
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [anchorRef, onClose]);

  return (
    <div
      role="dialog"
      aria-label={label}
      className="fz-follow rounded-card bg-card shadow-popover absolute top-13 right-0 z-30 flex max-h-[75vh] w-100 flex-col gap-2.5 overflow-y-auto p-3.5 text-left"
    >
      {children}
    </div>
  );
}
