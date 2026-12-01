import type { Metadata } from "next";

import { NotificationSettingsScreen } from "../../_components/notifications/NotificationSettingsScreen";
import { SettingsFrame } from "../../_components/shell/SettingsFrame";

export const metadata: Metadata = {
  title: "알림 설정",
  robots: { index: false, follow: false },
};

/** 알림 설정 (이슈 #240). 알림 센터 오른쪽 위 ⚙ 에서 온다. 회원제를 끄면 404. */
export default function Page() {
  return (
    <SettingsFrame current="notices" inner>
      <NotificationSettingsScreen />
    </SettingsFrame>
  );
}
