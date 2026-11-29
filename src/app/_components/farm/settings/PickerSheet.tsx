"use client";

import type { ReactNode } from "react";

import { CenterWindow, MobileSheet, useIsDesktop } from "../../shell/Sheets";

/** 농장 설정의 고르기 창: 휴대폰은 아래 시트(결정 0050), 데스크톱은 가운데 창. */
export function PickerSheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const desktop = useIsDesktop();
  const Window = desktop ? CenterWindow : MobileSheet;
  return (
    <Window title={title} onClose={onClose}>
      {children}
    </Window>
  );
}

/** 시트의 한 줄: 이름 · 설명 · 오른쪽 작은 글 · 고른 줄 ✓. */
export function OptionRow({
  label,
  note,
  right,
  selected,
  onClick,
}: {
  label: string;
  note?: string;
  right?: string;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <li className="border-ink-2/12 border-b-(length:--hairline) last:border-b-0">
      <button
        type="button"
        aria-pressed={selected}
        onClick={onClick}
        className="flex min-h-13 w-full cursor-pointer items-center gap-2.5 py-2.5 text-left"
      >
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-17 font-bold">{label}</span>
          {note && (
            <span className="text-14 text-ink-2/85 leading-snug">{note}</span>
          )}
        </span>
        {right && (
          <span className="text-14 text-gray-ink flex-none">{right}</span>
        )}
        <span
          aria-hidden="true"
          className="text-brand-ink text-18 w-5 flex-none text-center font-bold"
        >
          {selected ? "✓" : ""}
        </span>
      </button>
    </li>
  );
}
