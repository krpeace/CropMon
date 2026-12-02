"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { type Selection, withSelection } from "@/domain/selection";

import { Icon } from "../ui/Icon";

/**
 * PC 머리줄의 도움말 아이콘 (이슈 #274): 종 · 프로필과 같은 44 원, 누르면 `/help`. 종(회원제 켬에서만)과 달리
 * **회원제 끔 · 비회원에도 보인다.** 휴대폰 머리줄은 자리가 모자라 더보기의 「도움말」 줄만 둔다.
 */
export function HelpLink({ selection }: { selection: Selection | null }) {
  const active = usePathname() === "/help";
  return (
    <Link
      href={withSelection("/help", selection)}
      aria-label="도움말"
      aria-current={active ? "page" : undefined}
      className={`bg-fill/12 text-ink flex size-11 flex-none items-center justify-center rounded-full ${
        active ? "ring-lime ring-2" : ""
      }`}
    >
      <Icon name="help" size={23} strokeWidth={2.1} />
    </Link>
  );
}
