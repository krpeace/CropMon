import type { ReactNode } from "react";

import { MemberGate } from "../../_components/shell/MemberGate";

/**
 * 작물 설정 쪽(`/farm/crop`)은 로그인한 동의 회원만 (이슈 #191, 결정 0065).
 * 농장 설정(`/farm/settings`)은 이 관문 밖이다 — 비회원 · 동의 전에게 잠긴 미리보기를 보여 준다(이슈 #218, 결정 0078).
 * 화면(F2)이 아직 없어 지금은 404 지만, 들어오면 이 관문이 자동으로 막는다.
 */
export default function Layout({ children }: { children: ReactNode }) {
  return <MemberGate>{children}</MemberGate>;
}
