"use client";

import { type ReactNode, useEffect, useRef } from "react";

import { Icon } from "../../ui/Icon";
import { reveal } from "../../ui/reveal";
import { useInlineOpen } from "../inline-open";

/**
 * 「올해 작기」의 시작일 칸 (이슈 #253, 시안 v0.4.9 `MiniCal`): PC · 휴대폰 모두 접어 두고, 누르면 그 자리에서 달력이 펼쳐진다.
 * 날을 눌러도 열려 있고(그래프가 바로 움직인다), 칸을 다시 누르거나 저장하면 닫힌다. 다른 고르기 칸과 함께 열리지 않는다.
 * 휴대폰(한 단)에서는 제목 줄이 한 줄에 들어가도록 제목 24 · 화살표 없음(「바꾸기 ↔ 접기」 글과 `aria-expanded` 가 알린다, 이슈 #261).
 */
export function StartField({
  title,
  sub,
  intro,
  children,
}: {
  /** 「올해 시작 4월 1일」. */
  title: string;
  sub: string;
  /** 달력 맨 위 한 줄: 무슨 날부터 작기를 세는지. */
  intro: string;
  /** 달력. */
  children: ReactNode;
}) {
  const { open, onToggle, onClose } = useInlineOpen("시작일");
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (open && root.current) reveal(root.current);
  }, [open]);

  return (
    <div
      ref={root}
      onKeyDown={(e) => {
        if (!open || e.key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation();
        onClose();
        toggle.current?.focus();
      }}
      className={`rounded-box bg-tile flex flex-col ${open ? "ring-brand-ink ring-[1.5px]" : ""}`}
    >
      <button
        ref={toggle}
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="rounded-box flex min-h-18 w-full cursor-pointer items-center gap-2 px-4 py-2.5 text-left disabled:cursor-default"
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span
            data-testid="start-headline"
            className="text-24 two-col:text-28 leading-tight font-bold"
          >
            {title}
          </span>
          <span className="text-14 text-ink-2/80">{sub}</span>
        </span>
        <span className="text-16 text-brand-ink flex-none font-bold">
          {open ? "접기" : "바꾸기"}
        </span>
        <Icon
          name="chevronDown"
          size={18}
          className={`one-col:hidden flex-none motion-safe:transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open && (
        <div
          data-testid="start-panel"
          className="border-ink-2/15 flex flex-col gap-1.5 border-t-(length:--hairline) px-3 pt-2 pb-3"
        >
          <p className="text-14 text-ink-2/85 m-0 leading-snug">{intro}</p>
          {children}
        </div>
      )}
    </div>
  );
}
