"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { CALC_DURATION } from "@/domain/calc-progress";
import {
  barText,
  SEASON_EDITS_CLEARED,
  SEASON_LOCKED_NOTE,
  saveOutcome,
  savePlan,
  type SaveStep,
  type SettingsTab,
  type StepResult,
} from "@/domain/my-farm-settings";
import type { CropSettingsView } from "@/services/crop-view";
import type { FarmSettingsView } from "@/services/farm-view";

import { useSettingsCalcRefresh } from "../shell/pending-poll";
import { showToast } from "../ui/Toast";
import { SeasonPanel } from "./crop/SeasonPanel";
import {
  FieldPanel,
  type FieldReport,
  type PanelHandle,
} from "./settings/FieldPanel";

const TABS: readonly { id: SettingsTab; label: string }[] = [
  { id: "field", label: "밭 · 흙" },
  { id: "season", label: "올해 작기" },
];

const NO_FIELD: FieldReport = { items: [], seasonChanged: false, ready: false };

/**
 * 「내 농장 설정」 한 화면 (이슈 #235, 결정 0083 · 시안 v0.4.8 13절). 휴대폰 먼저:
 * 탭 둘(밭 · 흙 / 올해 작기, 바꾼 탭 옆 주황 점) · 아래 고정 저장 바 하나(「바뀐 곳 n · 항목」 + [저장]).
 * 저장 한 번에 `/auth/farm` → `/auth/farm/crop` 을 차례로 부르고(바뀐 쪽만), **저장 뒤 이 화면에 머문다**.
 * 두 칸은 늘 그려 두고 고른 탭만 보인다 — 탭을 오가도 고친 값이 남는다. PC 2단은 #236.
 */
export function MyFarmSettingsScreen({
  farm,
  crop,
  tab: initialTab,
}: {
  farm: FarmSettingsView;
  crop: CropSettingsView;
  tab: SettingsTab;
}) {
  const router = useRouter();
  const registering = farm.mode === "register";
  const locked = farm.mode === "preview" || farm.mode === "consent";
  const [tab, setTab] = useState<SettingsTab>(
    registering ? "field" : initialTab,
  );
  const [field, setField] = useState<FieldReport>(NO_FIELD);
  const [season, setSeason] = useState<string[]>([]);
  const [seasonKey, setSeasonKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const fieldRef = useRef<PanelHandle>(null);
  const seasonRef = useRef<PanelHandle>(null);
  const seasonItems = useRef<string[]>([]);
  const wasSwitched = useRef(false);

  // 계산 반영 중 자동 갱신 · 끝남 알림은 이 화면에 하나 (두 칸이 따로 부르면 알림이 두 번 뜬다)
  const hasValue =
    tab === "season" && crop.kind === "farm"
      ? crop.curve !== null
      : farm.farmValue !== null;
  useSettingsCalcRefresh(farm.calcPhase, hasValue);

  // 잠깐 알림이 저장 바를 가리지 않게 그 높이만큼 올린다 (Toast 의 --toast-lift)
  useEffect(() => {
    if (locked) return;
    const root = document.documentElement;
    root.style.setProperty("--toast-lift", "88px");
    return () => {
      root.style.removeProperty("--toast-lift");
    };
  }, [locked]);

  const onSeason = useCallback((items: string[]) => {
    seasonItems.current = items;
    setSeason(items);
  }, []);
  const onField = useCallback((r: FieldReport) => {
    // 작목 · 작형을 바꾸는 순간: 올해 작기에서 고친 값은 지우고 한 번 알린다 (조용히 사라지지 않게, #235 승인 2)
    if (r.seasonChanged && !wasSwitched.current) {
      if (seasonItems.current.length > 0) showToast(SEASON_EDITS_CLEARED);
      seasonItems.current = [];
      setSeason([]);
      setSeasonKey((k) => k + 1);
    }
    wasSwitched.current = r.seasonChanged;
    setField(r);
  }, []);
  const switched = field.seasonChanged;

  const items = [...field.items, ...(switched ? [] : season)];
  const steps = savePlan({
    farm: registering ? field.ready : field.ready && field.items.length > 0,
    crop: season.length > 0,
    seasonChanged: switched,
  });
  const canSave = !locked && !saving && steps.length > 0;

  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    const results: Partial<Record<SaveStep, StepResult>> = {};
    for (const step of steps) {
      const handle = (step === "farm" ? fieldRef : seasonRef).current;
      const result = handle ? await handle.submit() : "failed";
      results[step] = result;
      if (result === "failed") break; // 첫 번째가 실패하면 두 번째를 부르지 않는다
    }
    const outcome = saveOutcome(results, registering);
    if (outcome.toast) showToast(outcome.toast);
    setSaving(false);
    router.refresh(); // 저장된 값을 다시 읽는다 — 화면은 옮기지 않는다 (11/30 시연 버그 1)
  };

  const pending = !registering && farm.calcPending;
  const text = saving
    ? "저장하고 있어요"
    : items.length === 0 && pending
      ? `계산 반영 중 · ${CALC_DURATION}`
      : registering
        ? field.ready
          ? "다 채웠어요"
          : "필수 칸을 채워 주세요"
        : barText(items);

  const showTabs = !registering;
  const fieldDirty = field.items.length > 0;
  const seasonDirty = !switched && season.length > 0;

  return (
    <div className="desktop:max-w-150 mx-auto flex w-full flex-col gap-3 pb-28">
      <h1 className="text-24 m-0 pt-1 font-bold">
        {registering ? "농장 등록" : "내 농장 설정"}
      </h1>
      {showTabs && (
        <div
          role="tablist"
          aria-label="내 농장 설정"
          className="bg-fill/14 flex gap-0.75 rounded-[14px] p-0.75"
        >
          {TABS.map((t) => {
            const on = tab === t.id;
            const dirty = t.id === "field" ? fieldDirty : seasonDirty;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                id={`tab-${t.id}`}
                aria-selected={on}
                aria-controls={`panel-${t.id}`}
                onClick={() => setTab(t.id)}
                className={`text-16 fh-44 flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-[11px] font-bold ${
                  on ? "bg-seg text-ink shadow-segment" : "text-ink-2/80"
                }`}
              >
                {t.label}
                {dirty && (
                  <span
                    data-testid="tab-dot"
                    aria-label="바뀜"
                    className="bg-need-dot size-2 flex-none rounded-full"
                  />
                )}
              </button>
            );
          })}
        </div>
      )}

      <div
        id="panel-field"
        role={showTabs ? "tabpanel" : undefined}
        aria-labelledby={showTabs ? "tab-field" : undefined}
        hidden={tab !== "field"}
      >
        <FieldPanel
          view={farm}
          onReport={onField}
          onOpenSeason={() => setTab("season")}
          handleRef={fieldRef}
        />
      </div>
      {showTabs && (
        <div
          id="panel-season"
          role="tabpanel"
          aria-labelledby="tab-season"
          hidden={tab !== "season"}
        >
          <SeasonPanel
            key={seasonKey}
            view={crop}
            lockedNote={switched ? SEASON_LOCKED_NOTE : null}
            onReport={onSeason}
            handleRef={seasonRef}
          />
        </div>
      )}

      {!locked && (
        <div
          data-testid="save-bar"
          // 휴대폰은 아래 메뉴(탭바) 바로 위에, 데스크톱은 화면 맨 아래에 붙는다
          className="bg-card border-ink-2/15 desktop:bottom-0 fixed inset-x-0 bottom-[calc(var(--tabbar-h)+var(--tabbar-safe-bottom))] z-20 border-t-(length:--hairline)"
        >
          <div className="desktop:max-w-150 mx-auto flex min-h-21 items-start gap-2.5 px-4 pt-3">
            <span
              role="status"
              className="text-15 min-w-0 flex-1 pt-1.5 leading-snug font-bold"
            >
              {text}
            </span>
            <button
              type="button"
              onClick={() => void save()}
              disabled={!canSave}
              className="bg-brand-ink text-card text-17 fh-52 min-w-28 flex-none cursor-pointer rounded-full px-6 font-bold disabled:cursor-default disabled:opacity-45"
            >
              {registering ? "농장 등록" : "저장"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
