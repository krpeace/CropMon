"use client";

import { KEEP_DAYS, type NotifySettings } from "@/domain/notifications";

import { Badge } from "../ui/Badge";
import { saveNotifySettings, useNotices } from "./notices-store";

/** `key` 가 null 이면 1/1 에 해당 알림이 없는 줄 — 「준비 중」. */
const ROWS: readonly {
  key: keyof NotifySettings | null;
  title: string;
  sub: string;
}[] = [
  {
    key: "farmCalc",
    title: "내 농장 계산 결과",
    sub: "계산이 끝났거나 하지 못했을 때",
  },
  {
    key: "todo",
    title: "답이 필요한 일",
    sub: "올해 시작일 확인처럼 답을 기다리는 것",
  },
  {
    key: null,
    title: "서비스 안내",
    sub: "자료가 늦거나 점검할 때, 약관이 바뀔 때",
  },
  {
    key: "tips",
    title: "사용 방법 팁",
    sub: "글씨 크기 · 화면 구성 같은 안내",
  },
];

const PUSH: readonly string[] = [
  "오늘 관수가 필요할 때",
  "내 농장 계산이 끝났을 때",
];

const GROUP = "rounded-card bg-card m-0 flex list-none flex-col px-4 py-0";
const ROW =
  "border-ink-2/18 fh-72 flex items-center gap-3 border-t-(length:--hairline) py-2.5 first:border-t-0";
const NOTE = "text-13 text-ink-2/75 m-0 px-1 leading-normal";

function Texts({ title, sub }: { title: string; sub: string }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
      <span className="text-17 leading-snug font-bold">{title}</span>
      <span className="text-14 text-ink-2/85 leading-snug">{sub}</span>
    </span>
  );
}

/**
 * 알림 설정 `/notifications/settings` (이슈 #240, 시안 `NotifSettings`). 끄면 **센터에만** 안 쌓인다 —
 * 화면에 바로 보이는 진행 표시와 잠깐 알림은 그대로다. 비회원은 기기에, 회원은 계정에 저장한다.
 */
export function NotificationSettingsScreen() {
  const { mode, ready, failed, settings } = useNotices();
  const toggle = (key: keyof NotifySettings) =>
    saveNotifySettings({ ...settings, [key]: !settings[key] }, mode === "anon");
  return (
    <div className="mx-auto flex w-full max-w-150 flex-col gap-3.5 pt-1.5 pb-7">
      <h1 className="text-24 max-desktop:sr-only m-0 font-bold">알림 설정</h1>
      <h2 className="text-14 text-ink-2/85 m-0 px-1 font-bold">
        알림 센터에 모아 둘 알림
      </h2>
      {failed && !ready && (
        <p role="alert" className="text-15 text-warn m-0 px-1 font-bold">
          설정을 불러오지 못했어요. 잠시 뒤 다시 확인해 주세요.
        </p>
      )}
      <ul className={GROUP}>
        {ROWS.map((row) => {
          const { key } = row;
          return (
            <li key={row.title} className={`${ROW} ${key ? "" : "opacity-60"}`}>
              <Texts title={row.title} sub={row.sub} />
              {key ? (
                <Switch
                  label={row.title}
                  on={settings[key]}
                  disabled={!ready}
                  onToggle={() => toggle(key)}
                />
              ) : (
                <Badge>준비 중</Badge>
              )}
            </li>
          );
        })}
      </ul>
      <p className={NOTE}>
        끄면 알림 센터에 쌓이지 않아요. 화면에 바로 보이는 진행 표시와 잠깐
        알림은 그대로예요.
      </p>

      <h2 className="text-14 text-ink-2/85 m-0 px-1 pt-2 font-bold">
        휴대폰으로 받는 알림 (푸시)
      </h2>
      <ul className={GROUP}>
        {PUSH.map((title) => (
          <li key={title} className={`${ROW} opacity-60`}>
            <Texts title={title} sub="앱을 설치하면 쓸 수 있어요" />
            <Badge>준비 중</Badge>
          </li>
        ))}
      </ul>
      <p className={NOTE}>
        알림은 {KEEP_DAYS}일 동안 보관하고, 열어 보면 읽음으로 바뀌어요.
      </p>
    </div>
  );
}

function Switch({
  label,
  on,
  disabled,
  onToggle,
}: {
  label: string;
  on: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={onToggle}
      className="flex h-11 w-13 flex-none cursor-pointer items-center disabled:cursor-default disabled:opacity-55"
    >
      <span
        className={`relative h-8 w-13 rounded-full ${on ? "bg-ok-dot" : "bg-fill/30"}`}
      >
        <span
          className={`absolute top-0.5 left-0.5 size-7 rounded-full bg-white shadow-[0_1px_3px_rgb(0_0_0/0.3)] motion-safe:transition-transform ${on ? "translate-x-5" : ""}`}
        />
      </span>
    </button>
  );
}
