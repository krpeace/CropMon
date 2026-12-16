import type { Metadata } from "next";

import { HelpScreen } from "../_components/shell/HelpScreen";

// 문구를 채우기 전까지는 검색에 올리지 않는다 (이슈 #274)
export const metadata: Metadata = {
  title: "도움말",
  robots: { index: false, follow: true },
};

/**
 * 도움말 `/help` (이슈 #274, 결정 0092). 지금은 뼈대만 — 「도움말을 준비하고 있어요」. 로그인 없이 열리고 회원제 끔에서도 있다.
 * 「그동안 물 판정 보기」가 고른 지역 · 작물을 잇는 일은 브라우저가 한다(`HelpWaterLink`) — 서버는 주소창을 읽지 않아
 * 본문이 정적 조각이 된다(이슈 #291, 결정 0095).
 */
export default function Page() {
  return <HelpScreen />;
}
