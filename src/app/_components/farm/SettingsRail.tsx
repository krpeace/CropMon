"use client";

import { withSelection } from "@/domain/selection";
import type { SettingsTab } from "@/domain/my-farm-settings";

import { Icon } from "../ui/Icon";
import { NoticeRow } from "../notifications/NoticeRow";
import { ThemeRow } from "../shell/MoreList";
import { GROUP, NavRow, useSheetSelection } from "../shell/Sheets";

const SUB =
  "text-15 fh-44 flex w-full cursor-pointer items-center justify-between rounded-[12px] pr-2 pl-10 text-left font-semibold";

/**
 * 「내 농장 설정」 PC 왼쪽 레일 (이슈 #236, 시안 v0.4.8 13절 · `MyFarmSettings` PC): 「내 설정」 —
 * 내 농장 설정(밭과 흙 · 올해 작기: 누르면 입력 열의 그 묶음으로, 바뀌면 「바뀜」) · 알림(#240) ·
 * 화면 구성 · 글씨 크기 · 다크 모드(내 계정 시트와 같은 줄 부품, 기기에 바로 적용 · 저장 바 없음) · 회원 정보.
 */
export function SettingsRail({
  dirty,
  showSeason,
  onGo,
}: {
  dirty: Record<SettingsTab, boolean>;
  showSeason: boolean;
  onGo: (tab: SettingsTab) => void;
}) {
  const selection = useSheetSelection();
  const groups: { id: SettingsTab; label: string }[] = [
    { id: "field", label: "밭과 흙" },
    ...(showSeason ? [{ id: "season" as const, label: "올해 작기" }] : []),
  ];
  return (
    <nav aria-label="내 설정" className="flex flex-col gap-3">
      <span className="text-13 text-ink-2/70 px-3 font-bold tracking-wide">
        내 설정
      </span>
      <div className="bg-lime/12 ring-lime flex flex-col gap-0.5 rounded-[16px] p-1.5 ring-[1.5px] ring-inset">
        <span className="text-17 text-brand-ink flex h-11 items-center gap-2.5 px-2 font-bold">
          <Icon name="farm" size={22} className="flex-none" />내 농장 설정
        </span>
        {groups.map((g) => (
          <button
            key={g.id}
            type="button"
            onClick={() => onGo(g.id)}
            className={SUB}
          >
            {g.label}
            {dirty[g.id] && (
              <span className="text-12 text-warn font-bold">바뀜</span>
            )}
          </button>
        ))}
      </div>
      <ul className={GROUP}>
        <NoticeRow onClose={() => {}} />
        <NavRow
          href={withSelection("/layout", selection)}
          icon="layout"
          label="화면 구성"
          onClose={() => {}}
        />
        <NavRow
          href={withSelection("/font-size", selection)}
          icon="text"
          label="글씨 크기"
          onClose={() => {}}
        />
        <ThemeRow />
      </ul>
      <ul className={GROUP}>
        <NavRow
          href="/account"
          icon="user"
          label="회원 정보"
          onClose={() => {}}
        />
      </ul>
    </nav>
  );
}
