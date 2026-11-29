"use client";

import { FarmPromoCard } from "./FarmPromoCard";
import { useFarmPromo } from "./use-farm-promo";

/** 물 화면 맨 위의 권하기 카드 (이슈 #218). 물에는 다른 알리기 카드가 없다. */
export function WaterFarmPromo({ from }: { from: string }) {
  return useFarmPromo() === "show" ? <FarmPromoCard from={from} /> : null;
}
