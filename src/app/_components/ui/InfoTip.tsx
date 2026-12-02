"use client";

import Link from "next/link";
import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import {
  type HelpCopyOverride,
  type HelpKey,
  helpTip,
} from "@/domain/help-copy";

import { Icon } from "./Icon";

declare global {
  interface Window {
    /** 화면 시험이 문구를 채워 볼 때만 쓰는 틈 — 문구 파일(`domain/help-copy.ts`)이 비어 있어도 ⓘ 를 볼 수 있게. */
    __cropmonHelpCopy?: HelpCopyOverride;
  }
}

const subscribe = () => () => {};
const readOverride = () => window.__cropmonHelpCopy ?? null;
const readServer = () => null;

/**
 * 용어 옆 ⓘ 와 말풍선 (이슈 #274, 결정 0092). **문구는 `domain/help-copy.ts` 한 파일**에서 읽고, 문구가 비어 있으면 아무것도 그리지 않는다.
 * 누르면 열리고(휴대폰의 기본) PC 는 올려도 열린다. Esc · 바깥 누르기로 닫힌다. 말풍선은 글자로만 그리며(HTML 로 해석하지 않음)
 * 「자세히 ›」는 사이트 안 주소만 받는다(`helpTip` 이 거른다). 움직임 없음.
 */
export function InfoTip({
  k,
  className = "",
}: {
  k: HelpKey;
  className?: string;
}) {
  // 서버 그림 · 첫 그림은 시험용 덮어쓰기가 없는 모양 — 덮어쓰기는 그 뒤에 한 번 적용(hydration 경고 없음)
  const override = useSyncExternalStore(subscribe, readOverride, readServer);
  const tip = helpTip(k, override ?? undefined);
  const [pinned, setPinned] = useState(false);
  const [hover, setHover] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  const open = pinned || hover;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) {
        setPinned(false);
        setHover(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setPinned(false);
      setHover(false);
      button.current?.focus();
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!tip) return null;
  return (
    <span
      ref={root}
      className={`relative inline-flex align-middle ${className}`}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <button
        ref={button}
        type="button"
        aria-label={`${tip.term} 설명`}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onClick={() => setPinned((p) => !p)}
        className="hit-44 text-ink-2/70 flex size-5 cursor-pointer items-center justify-center rounded-full"
      >
        <Icon name="info" size={16} />
      </button>
      {open && (
        <span
          id={id}
          role="tooltip"
          className="rounded-box bg-card text-14 text-ink shadow-popover absolute top-full left-0 z-30 mt-1.5 flex w-max max-w-[min(18rem,80vw)] flex-col gap-1 p-3 text-left leading-snug font-normal whitespace-normal"
        >
          <span>{tip.text}</span>
          {tip.more && (
            <Link href={tip.more} className="text-brand-ink font-bold">
              자세히 ›
            </Link>
          )}
        </span>
      )}
    </span>
  );
}
