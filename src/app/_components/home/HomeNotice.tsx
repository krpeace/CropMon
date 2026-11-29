"use client";

import { useSyncExternalStore } from "react";

import { pickNotice } from "@/domain/notice";

import { closeNotice, useClosedNotices } from "../shell/notice-store";
import { FarmPromoCard } from "./FarmPromoCard";
import { NoticeCard } from "./NoticeCard";
import { useFarmPromo } from "./use-farm-promo";

const noSubscribe = () => () => {};
/** 브라우저에서 화면이 살아난 뒤에만 참 (서버 HTML 과 첫 그리기는 거짓). */
const useHydrated = () =>
  useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false,
  );

/**
 * 종합 맨 위 알리기 카드 (이슈 #168, 결정 0055). 카드는 한 번에 하나 — 고르는 규칙은 `domain/notice.ts` 의 `pickNotice`.
 * ① 농장 등록 권하기(이슈 #218) ③ 글씨 크기. ②(가온 시작일)는 W4 에서 만든다.
 * 서버가 글씨 크기 카드를 그려 두고, 이미 닫은 사람에게는 CSS 가 첫 그리기부터 숨긴다(밀림 · 깜박임 없음).
 * **로그인한 사람은 농장이 있는지 확인하기 전에는 두 카드를 모두 숨긴다**(카드가 바뀌어 보이지 않게) —
 * 첫 그리기는 `data-notice-await` 와 CSS(`globals.css`)가, 그 뒤는 이 부품이 맡는다.
 */
export function HomeNotice({
  fontSizeHref,
  from,
}: {
  fontSizeHref: string;
  /** 농장 등록을 저장한 뒤 돌아올 주소. */
  from: string;
}) {
  const hydrated = useHydrated();
  const closed = useClosedNotices();
  const farm = useFarmPromo();
  if (farm === "wait") return null;
  const id = pickNotice({
    farmPromo: farm === "show",
    fontSize: !closed.includes("fontSize"),
  });
  if (id === "farmPromo") return <FarmPromoCard from={from} />;
  if (id !== "fontSize") return null;
  return (
    <div data-notice-await={hydrated ? undefined : ""} className="contents">
      <NoticeCard
        id="fontSize"
        text="글씨가 작으면 크게 볼 수 있어요"
        buttonLabel="글씨 크기"
        href={fontSizeHref}
        onClose={() => closeNotice("fontSize")}
      />
    </div>
  );
}
