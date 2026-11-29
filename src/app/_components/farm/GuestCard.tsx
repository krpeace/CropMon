"use client";

import Link from "next/link";

import { consentHref } from "@/domain/consent";

import { useSheet } from "../shell/sheet-context";
import { Icon } from "../ui/Icon";

/** 잠긴 미리보기의 맨 위 카드 (농장 설정 · 작물 설정, 결정 0078 · 0079). 비회원은 로그인, 동의 전은 동의하러 가기. */
export function GuestCard({
  consent,
  note,
  next,
}: {
  consent: boolean;
  note: string | null;
  /** 동의한 뒤 돌아올 주소. */
  next: string;
}) {
  const { open } = useSheet();
  const button =
    "bg-brand-ink text-card text-16 fh-44 flex cursor-pointer items-center self-start rounded-full px-5 font-bold";
  return (
    <section
      aria-label="로그인 안내"
      className="rounded-card bg-lime/12 ring-lime/50 flex flex-col gap-2.5 p-4 ring-1 ring-inset"
    >
      <div className="flex gap-2.5">
        <Icon name="lock" size={20} className="mt-0.5 flex-none" />
        <div className="flex flex-col gap-0.5">
          <b className="text-17 leading-snug">
            {consent
              ? "약관에 동의하면 내 밭에 맞춰 바꿀 수 있어요"
              : "로그인하면 내 밭에 맞춰 바꿀 수 있어요"}
          </b>
          <span className="text-14 text-ink-2/85">{note}</span>
        </div>
      </div>
      {consent ? (
        <Link href={consentHref(next)} className={button}>
          동의하러 가기
        </Link>
      ) : (
        <button type="button" onClick={() => open("login")} className={button}>
          로그인
        </button>
      )}
    </section>
  );
}
