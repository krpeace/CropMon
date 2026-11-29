"use client";

import { useState } from "react";

import { isFarmView } from "@/domain/farm-context";
import type { Selection } from "@/domain/selection";
import type { WaterQuery } from "@/domain/water-outlook";

import { useFarmContext } from "../shell/farm-context-store";
import { FarmWaterBoard } from "./FarmWaterBoard";

/**
 * 지역 보기와 내 농장 보기를 가르는 문 (이슈 #221, 결정 0081). `children` 은 서버가 그린 지역 본문이다.
 * 로그인한 회원이 **자기 작목 농장의 값이 붙은 주소**를 볼 때만 내 농장 본문으로 바꾼다 —
 * 비회원 · 지역 보기 · 작물 공통은 그대로이고 `/auth/farm/water` 요청도 없다.
 */
export function FarmWaterGate({
  selection,
  query,
  children,
}: {
  selection: Selection;
  query: WaterQuery;
  children: React.ReactNode;
}) {
  const { farm, loading } = useFarmContext();
  // 저장 뒤 농장 맥락을 다시 읽는 동안에는 앞의 값으로 본다 (화면이 지역 본문으로 깜빡이지 않게)
  const [kept, setKept] = useState(farm);
  if (!loading && farm !== kept) setKept(farm);
  const known = farm ?? (loading ? kept : null);

  if (selection.crop === "common" || !isFarmView(selection, known)) {
    return <>{children}</>;
  }
  return (
    <FarmWaterBoard selection={selection} query={query} fallback={children} />
  );
}
