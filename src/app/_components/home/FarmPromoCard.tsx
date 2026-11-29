"use client";

import { closeNotice } from "../shell/notice-store";
import { NoticeCard } from "./NoticeCard";

export const FARM_PROMO_TEXT = "내 농장을 등록하면 내 밭 기준으로 보여 드려요";

/** 권하기 카드 한 장 (이슈 #218). `from` = 저장한 뒤 돌아올 화면. */
export function FarmPromoCard({ from }: { from: string }) {
  return (
    <NoticeCard
      id="farmPromo"
      text={FARM_PROMO_TEXT}
      buttonLabel="농장 등록"
      href={`/farm/settings?from=${encodeURIComponent(from)}`}
      onClose={() => closeNotice("farmPromo")}
    />
  );
}
