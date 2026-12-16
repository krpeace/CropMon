"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { parseSelection, withSelection } from "@/domain/selection";
import { STATION_ENTRIES } from "@/services/shell";

const CLASS =
  "bg-brand text-18 fh-56 flex w-full max-w-90 items-center justify-center rounded-full font-bold text-white";
const LABEL = "그동안 물 판정 보기";

/**
 * 도움말의 「그동안 물 판정 보기」 (이슈 #274 · #291). 고른 지역 · 작물을 브라우저가 주소창에서 읽어 잇는다 —
 * 서버가 읽지 않으므로 `/help` 본문은 빌드 때 만든 정적 조각이 된다(결정 0095). 부르는 쪽이 `<Suspense>` 로 감싸고
 * 대체 화면에 `HelpWaterLinkFallback`(검색어 없는 `/water`)을 둔다.
 */
export function HelpWaterLink() {
  const selection = parseSelection(useSearchParams(), STATION_ENTRIES);
  return (
    <Link href={withSelection("/water", selection)} className={CLASS}>
      {LABEL}
    </Link>
  );
}

/** 주소창을 읽기 전(정적 조각)의 같은 버튼. */
export function HelpWaterLinkFallback() {
  return (
    <Link href="/water" className={CLASS}>
      {LABEL}
    </Link>
  );
}
