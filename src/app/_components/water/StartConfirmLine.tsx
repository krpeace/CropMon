"use client";

import { useState } from "react";

import { SAVE_FAILED_TEXT, type StartChoice } from "@/domain/crop-settings";
import type { SeasonAction } from "@/domain/season-action";
import type { StartConfirm } from "@/services/farm-water";

import { StartSheet } from "../farm/crop/StartSheet";
import { refreshNotices } from "../notifications/notices-store";
import { refreshFarmContext } from "../shell/farm-context-store";
import { showToast } from "../ui/Toast";

const BUTTON =
  "text-16 fh-44 cursor-pointer rounded-full px-4 font-bold whitespace-nowrap disabled:cursor-default disabled:opacity-55";

/**
 * 올해 시작일 확인 줄 (이슈 #221): 판정 카드 위, 닫기 없음.
 * [맞아요]는 확인만 남기고, [다른 날이었어요]는 작물 설정의 시작일 시트("올해만"이 골라진 채, 오늘까지)를 연다.
 */
export function StartConfirmLine({
  confirm,
  onSaved,
}: {
  confirm: StartConfirm;
  /** 저장 뒤 내 농장 값을 다시 읽는다. */
  onSaved: () => Promise<void>;
}) {
  const [sheet, setSheet] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async (action: SeasonAction, done: string) => {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/auth/farm/season", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(action),
      });
      if (res.status === 204) {
        showToast(done);
        // 시작일이 바뀌면 위 "내 농장" 단계 글자도 달라진다
        if (action.action === "start") refreshFarmContext();
        refreshNotices(); // 답한 확인 알림은 사라지고, 날짜를 바꿨으면 진행 중이 된다 (#240)
        await onSaved();
      } else {
        const body = (await res.json().catch(() => null)) as {
          startError?: string;
        } | null;
        setError(body?.startError ?? SAVE_FAILED_TEXT);
      }
    } catch {
      setError(SAVE_FAILED_TEXT);
    }
    setSaving(false);
  };

  const pick = (choice: StartChoice) => {
    setSheet(false);
    void send({ action: "start", ...choice }, "저장했어요");
  };

  return (
    <section
      aria-label="올해 시작일 확인"
      className="bg-card ring-lime flex flex-col gap-3 rounded-[18px] p-4 ring-[1.5px] ring-inset"
    >
      <div className="flex flex-col gap-0.75">
        <p className="text-17 m-0 leading-snug font-bold">{confirm.title}</p>
        <p className="text-14 text-ink-2/85 m-0 leading-snug">{confirm.sub}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={saving}
          onClick={() => void send({ action: "confirm" }, "확인했어요")}
          className={`${BUTTON} bg-brand flex-[1_1_120px] text-white`}
        >
          맞아요
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => setSheet(true)}
          className={`${BUTTON} bg-tile text-ink flex-[1_1_150px]`}
        >
          다른 날이었어요
        </button>
      </div>
      {error && (
        <p role="alert" className="text-15 text-warn m-0 font-bold">
          {error}
        </p>
      )}
      {sheet && (
        <StartSheet
          cropName={confirm.cropName}
          startEvent={confirm.startEvent}
          yearlyMmdd={confirm.yearlyMmdd}
          initial={{
            month: Number(confirm.start.slice(5, 7)),
            scope: "this",
          }}
          latest={{ date: confirm.today, base: confirm.start }}
          onPick={pick}
          onClose={() => setSheet(false)}
        />
      )}
    </section>
  );
}
