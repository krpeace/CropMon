"use client";

import { type KeyboardEvent, useEffect, useId, useRef } from "react";

import { moveIndex } from "@/domain/inline-select";

import { Icon } from "./Icon";
import { reveal } from "./reveal";

export type InlineOption = {
  key: string;
  label: string;
  note?: string;
  right?: string;
  selected: boolean;
};

/**
 * 「펼침 선택」 (이슈 #253, 결정 0088 · 시안 v0.4.9 `InlineSelect`): 칸을 누르면 바로 아래로 펼치고, 고르면 접는다.
 * 창을 띄우지 않고 칸 안에 따로 스크롤도 없다. 열림은 바깥이 들고 있다(한 번에 하나만).
 * 키보드: Enter · Space 열기(고른 줄에 포커스) · ↑↓ · Home · End 옮기기 · Enter · Space 고르기 · Esc 접고 칸으로.
 */
export function InlineSelect({
  name,
  value,
  right,
  guide,
  foot,
  options,
  open,
  disabled = false,
  testId,
  onToggle,
  onClose,
  onPick,
}: {
  /** 칸 이름 (「흙의 종류」). 단추 이름은 「{name} 고르기: {value}」. */
  name: string;
  value: string;
  /** 접혀 있을 때 값 오른쪽의 짧은 글. */
  right?: string;
  /** 목록 위 안내 · 아래 덧붙임. */
  guide?: string;
  foot?: string;
  options: readonly InlineOption[];
  open: boolean;
  disabled?: boolean;
  testId?: string;
  onToggle: () => void;
  onClose: () => void;
  onPick: (key: string) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const items = useRef<(HTMLLIElement | null)[]>([]);
  const listId = useId();
  const shown = open && !disabled;
  const selectedAt = Math.max(
    0,
    options.findIndex((o) => o.selected),
  );

  // 펼치면 고른 줄에 포커스를 두고, 목록이 머리말 · 저장 바에 가리지 않게 스크롤한다
  useEffect(() => {
    if (!shown) return;
    items.current[selectedAt]?.focus({ preventScroll: true });
    if (root.current) reveal(root.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 펼치는 때에만
  }, [shown]);

  // 접고 칸으로 돌아간다. 긴 목록이 접히면 칸이 화면 밖일 수 있어 접힌 뒤에 보이게 한다
  const close = () => {
    onClose();
    const el = trigger.current;
    el?.focus({ preventScroll: true });
    requestAnimationFrame(() => el && reveal(el));
  };
  const pick = (key: string) => {
    onPick(key);
    close();
  };

  const onRowKey = (e: KeyboardEvent, index: number) => {
    const next = moveIndex(index, e.key, options.length);
    if (next !== null) {
      e.preventDefault();
      const el = items.current[next];
      el?.focus({ preventScroll: true });
      if (el) reveal(el);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      pick(options[index].key);
    }
  };

  return (
    <div
      ref={root}
      data-inline-select={name}
      onKeyDown={(e) => {
        if (!shown || e.key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation();
        close();
      }}
      className={`rounded-row bg-tile flex flex-col ${shown ? "ring-brand-ink ring-[1.5px]" : ""}`}
    >
      <button
        ref={trigger}
        type="button"
        data-testid={testId}
        aria-label={`${name} 고르기: ${value}`}
        aria-haspopup="listbox"
        aria-expanded={shown}
        aria-controls={shown ? listId : undefined}
        disabled={disabled}
        onClick={onToggle}
        className="rounded-row text-17 flex min-h-13 w-full cursor-pointer items-center gap-2 px-3.5 py-2 text-left disabled:cursor-default"
      >
        <span className="min-w-0 flex-1">{value}</span>
        {right && !shown && (
          <span className="text-14 text-ink-2/80">{right}</span>
        )}
        <Icon
          name="chevronDown"
          size={18}
          className={`flex-none motion-safe:transition-transform ${shown ? "rotate-180" : ""}`}
        />
      </button>
      {shown && (
        <div className="border-ink-2/15 flex flex-col gap-0.5 border-t-(length:--hairline) p-1.5">
          {guide && (
            <p className="text-14 text-ink-2/85 m-0 px-2.5 py-1 leading-snug">
              {guide}
            </p>
          )}
          <ul
            id={listId}
            role="listbox"
            aria-label={name}
            className="m-0 flex list-none flex-col gap-0.5 p-0"
          >
            {options.map((o, i) => (
              <li
                key={o.key}
                ref={(el) => {
                  items.current[i] = el;
                }}
                role="option"
                aria-selected={o.selected}
                tabIndex={i === selectedAt ? 0 : -1}
                onClick={() => pick(o.key)}
                onKeyDown={(e) => onRowKey(e, i)}
                className={`flex min-h-12 cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 py-1.5 ${
                  o.selected ? "bg-lime/20" : ""
                }`}
              >
                <span className="flex min-w-0 flex-1 flex-col gap-px">
                  <span className="text-16 leading-snug font-bold">
                    {o.label}
                  </span>
                  {o.note && (
                    <span className="text-14 text-ink-2/85 leading-snug">
                      {o.note}
                    </span>
                  )}
                </span>
                {o.right && (
                  <span className="fz-cap text-13 text-ink-2/85 flex-none whitespace-nowrap">
                    {o.right}
                  </span>
                )}
                <span
                  aria-hidden="true"
                  className="text-brand-ink text-18 w-5 flex-none text-center font-bold"
                >
                  {o.selected ? "✓" : ""}
                </span>
              </li>
            ))}
          </ul>
          {foot && (
            <p className="text-13 text-ink-2/80 m-0 px-2.5 py-1 leading-snug">
              {foot}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
