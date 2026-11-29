"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import {
  farmDefaultHref,
  hasSelectionQuery,
  isFarmDefaultPath,
} from "@/domain/farm-context";
import type { Selection } from "@/domain/selection";

import { ensureFarmContext, useFarmContext } from "./farm-context-store";

/**
 * "내 농장이 기본값" (이슈 #220 승인 1, 결정 0080). 공개 화면은 주소만 보고 그리므로(서버는 로그인 정보를 안 읽음),
 * **주소에 지역 · 작물 값이 하나도 없을 때만** 로그인한 브라우저가 맥락을 읽은 뒤 같은 화면을 내 농장 주소로 바꾼다
 * (`replace` — 뒤로 가기에 남지 않음). 맥락을 못 읽으면(401 · 403 · 오류) 그대로 둔다.
 *
 * 돌려주는 값은 위 머리말(칩 · 메뉴 링크)이 쓸 선택값이다. null = "불러오는 중" 모양.
 */
export function useFarmDefault(
  pathname: string,
  params: URLSearchParams,
  parsed: Selection,
): Selection | null {
  const router = useRouter();
  const { signedIn, farm, loading } = useFarmContext();
  const fromAddress = hasSelectionQuery(params);
  const target =
    !fromAddress && farm && isFarmDefaultPath(pathname)
      ? farmDefaultHref(pathname, params, farm.selection)
      : null;

  useEffect(() => {
    if (signedIn) ensureFarmContext(true);
  }, [signedIn, pathname]);

  useEffect(() => {
    if (target) router.replace(target, { scroll: false });
  }, [target, router]);

  if (fromAddress) return parsed;
  if (loading || target) return null;
  return farm ? farm.selection : parsed;
}
