"use client";

import { type ComponentProps, createContext, useContext } from "react";

import { toggleOpen } from "@/domain/inline-select";

import { InlineSelect } from "../ui/InlineSelect";

type Value = {
  openId: string | null;
  setOpenId: (id: string | null) => void;
};

const OpenContext = createContext<Value>({
  openId: null,
  setOpenId: () => {},
});

/**
 * 「농장/작기 설정」의 펼침(고르기 칸 · 시작일 달력)은 **한 번에 하나**다 (이슈 #253).
 * 값은 화면(`MyFarmSettingsScreen`)이 들고 있어, 저장 · 되돌리기 때 한 곳에서 닫는다.
 */
export const InlineOpenProvider = OpenContext.Provider;

export function useInlineOpen(id: string) {
  const { openId, setOpenId } = useContext(OpenContext);
  return {
    open: openId === id,
    onToggle: () => setOpenId(toggleOpen(openId, id)),
    onClose: () => {
      if (openId === id) setOpenId(null);
    },
  };
}

/** 이 화면의 「펼침 선택」 — 열림을 화면의 한 값에 묶는다. */
export function Chooser(
  props: Omit<
    ComponentProps<typeof InlineSelect>,
    "open" | "onToggle" | "onClose"
  >,
) {
  return <InlineSelect {...props} {...useInlineOpen(props.name)} />;
}
