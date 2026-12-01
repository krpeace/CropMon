import type { Metadata } from "next";

import { NotificationCenter } from "../_components/notifications/NotificationCenter";
import { SettingsFrame } from "../_components/shell/SettingsFrame";

export const metadata: Metadata = {
  title: "알림",
  robots: { index: false, follow: false },
};

/**
 * 알림 센터 (이슈 #240, 결정 0085). **관문 밖** — 비회원은 사용 안내만 본다. 값은 화면이 뜬 뒤 브라우저가 읽는다
 * (회원 `GET /auth/notifications`, 비회원은 기기). 회원제를 끄면 프록시가 없는 주소로 다시 써서 404 다.
 */
export default function Page() {
  return (
    <SettingsFrame current="notices">
      <NotificationCenter />
    </SettingsFrame>
  );
}
