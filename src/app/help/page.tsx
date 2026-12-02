import type { Metadata } from "next";
import { Suspense } from "react";

import { parseSelection, withSelection } from "@/domain/selection";
import { STATION_ENTRIES } from "@/services/shell";

import { HelpScreen } from "../_components/shell/HelpScreen";

// 문구를 채우기 전까지는 검색에 올리지 않는다 (이슈 #274)
export const metadata: Metadata = {
  title: "도움말",
  robots: { index: false, follow: true },
};

/**
 * 도움말 `/help` (이슈 #274, 결정 0092). 지금은 뼈대만 — 「도움말을 준비하고 있어요」. 로그인 없이 열리고 회원제 끔에서도 있다.
 * 「그동안 물 판정 보기」가 고른 지역 · 작물을 이으려고 주소창을 읽는다(요청 때 읽으므로 `<Suspense>` 안).
 */
export default function Page(props: PageProps<"/help">) {
  return (
    <Suspense fallback={<HelpScreen waterHref="/water" />}>
      <Help searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Help({
  searchParams,
}: {
  searchParams: PageProps<"/help">["searchParams"];
}) {
  const selection = parseSelection(await searchParams, STATION_ENTRIES);
  return <HelpScreen waterHref={withSelection("/water", selection)} />;
}
