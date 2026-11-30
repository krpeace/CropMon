"use client";

import { useRouter } from "next/navigation";
import {
  type CSSProperties,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import { BAR_RESULT_MS } from "@/domain/calc-progress";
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
import { refreshNotices, useNotices } from "../notifications/notices-store";
import { ProgressChip, useShownPhase } from "../ui/ProgressChip";
import { SettingsRail } from "./SettingsRail";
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
 * 두 칸은 늘 그려 두고 고른 탭만 보인다 — 탭을 오가도 고친 값이 남는다.
 * PC 2단(#236): 1280 이상 왼쪽 레일 + 입력 + 결과 열(따라옴), 1024 ~ 1279 레일 없는 2단, 글씨 130% 이상은 1단 + 탭. 저장 바에 [되돌리기].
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
  // PC 2단 결과 열의 두 자리 (물 소비 달력 · 흙과 뿌리를 각 칸이 옮겨 그린다)
  const [graphEl, setGraphEl] = useState<HTMLElement | null>(null);
  const [bowlEl, setBowlEl] = useState<HTMLElement | null>(null);
  const fieldRef = useRef<PanelHandle>(null);
  const seasonRef = useRef<PanelHandle>(null);
  const seasonItems = useRef<string[]>([]);
  const wasSwitched = useRef(false);

  // 계산 반영 중 자동 갱신 · 끝남 알림은 이 화면에 하나 (두 칸이 따로 부르면 알림이 두 번 뜬다)
  const hasValue =
    tab === "season" && crop.kind === "farm"
      ? crop.curve !== null
      : farm.farmValue !== null;
  const { stalled } = useSettingsCalcRefresh(farm.calcPhase, hasValue);
  // 진행 부품 (#239): 휴대폰은 저장 바 자리(작게), PC 2단은 결과 열(가운데). 화면에 하나만 보이게 CSS 로 가른다
  const shown = useShownPhase(registering ? null : farm.calcPhase);
  const { canPromise } = useNotices();
  const chip = (size: "s" | "m") =>
    shown && (
      <ProgressChip
        size={size}
        phase={shown}
        times={farm.calcTimes}
        stalled={stalled}
        closeHint={canPromise}
      />
    );
  // 저장 바의 끝 · 실패 칩은 잠시 뒤 평소 글로 (PC 결과 열 · 물 화면은 자리를 막지 않아 그대로, #240)
  const resultKey =
    shown === "ok" || shown === "failed"
      ? `${shown}|${farm.calcTimes?.requestedAt ?? ""}`
      : null;
  const [expiredKey, setExpiredKey] = useState<string | null>(null);
  useEffect(() => {
    if (resultKey === null) return;
    const timer = setTimeout(() => setExpiredKey(resultKey), BAR_RESULT_MS);
    return () => clearTimeout(timer);
  }, [resultKey]);
  const barExpired = resultKey !== null && expiredKey === resultKey;

  // PC 2단: 레일 · 결과 열이 붙는 자리 = 화면 위 머리말(높이가 지역 줄 따라 바뀜) 바로 아래
  const [top, setTop] = useState(200);
  useEffect(() => {
    const header = document.querySelector("header");
    if (!header) return;
    const measure = () =>
      setTop(Math.round(header.getBoundingClientRect().height) + 16);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    return () => observer.disconnect();
  }, []);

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
    refreshNotices(); // 벨의 모래시계 · 알림 센터의 진행 카드 (#240)
  };

  const barChip =
    !saving && items.length === 0 && !barExpired ? chip("s") : null;
  const text = saving
    ? "저장하고 있어요"
    : registering
      ? field.ready
        ? "다 채웠어요"
        : "필수 칸을 채워 주세요"
      : barText(items);

  const showTabs = !registering;
  const fieldDirty = field.items.length > 0;
  const seasonDirty = !switched && season.length > 0;
  const canRevert = !locked && !saving && items.length > 0;
  const revert = () => {
    if (!canRevert) return;
    fieldRef.current?.revert();
    seasonRef.current?.revert();
  };
  // PC 레일 · 탭: 2단에서는 두 묶음이 함께 보이므로 그 묶음으로 스크롤한다 (1단은 탭을 바꾼다)
  const go = (t: SettingsTab) => {
    setTab(t);
    document
      .getElementById(`panel-${t}`)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div
      style={{ "--settings-top": `${top}px` } as CSSProperties}
      className="desktop:max-w-150 two-col:max-w-none two-col:grid two-col:grid-cols-[500px_minmax(0,1fr)] two-col:wide:grid-cols-[224px_500px_minmax(0,1fr)] two-col:items-start two-col:gap-7 mx-auto flex w-full flex-col gap-3 pb-28"
    >
      {/* PC 1280 이상: 왼쪽 레일 (#236) */}
      <div className="two-col:wide:block two-col:wide:sticky top-(--settings-top) hidden self-start pt-1">
        <SettingsRail
          dirty={{ field: fieldDirty, season: seasonDirty }}
          showSeason={showTabs}
          onGo={go}
        />
      </div>

      <div className="flex min-w-0 flex-col gap-3">
        <h1 className="text-24 m-0 pt-1 font-bold">
          {registering ? "농장 등록" : "내 농장 설정"}
        </h1>
        {/* 농장이 둘 이상일 때(1/1 뒤) 농장 고르기 칩이 들어갈 자리 — 지금은 비워 둔다 */}
        <div data-slot="farm-switch" hidden />
        {showTabs && (
          <div
            role="tablist"
            aria-label="내 농장 설정"
            className="bg-fill/14 two-col:hidden flex gap-0.75 rounded-[14px] p-0.75"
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

        {/* 1단은 고른 탭만, 2단은 두 묶음을 이어서 보인다 */}
        <div
          id="panel-field"
          role={showTabs ? "tabpanel" : undefined}
          aria-labelledby={showTabs ? "tab-field" : undefined}
          className={`scroll-mt-(--settings-top) ${tab !== "field" ? "one-col:hidden" : ""}`}
        >
          <FieldPanel
            view={farm}
            onReport={onField}
            onOpenSeason={() => go("season")}
            handleRef={fieldRef}
            resultEl={bowlEl}
          />
        </div>
        {showTabs && (
          <div
            id="panel-season"
            role="tabpanel"
            aria-labelledby="tab-season"
            className={`scroll-mt-(--settings-top) ${tab !== "season" ? "one-col:hidden" : ""}`}
          >
            <SeasonPanel
              key={seasonKey}
              view={crop}
              lockedNote={switched ? SEASON_LOCKED_NOTE : null}
              onReport={onSeason}
              handleRef={seasonRef}
              resultEl={graphEl}
            />
          </div>
        )}
      </div>

      {/* PC 2단: 결과 열 — 스크롤을 따라온다. 카드는 각 칸이 옮겨 그린다 (#236) */}
      <aside
        aria-label="설정 결과"
        className="two-col:flex sticky top-(--settings-top) hidden max-h-[calc(100dvh-var(--settings-top)-92px)] min-w-0 flex-col gap-3.5 self-start overflow-y-auto pt-11"
      >
        <div ref={setGraphEl} className="empty:hidden" />
        <div ref={setBowlEl} className="empty:hidden" />
        {chip("m")}
      </aside>

      {!locked && (
        <div
          data-testid="save-bar"
          // 휴대폰은 아래 메뉴(탭바) 바로 위에, 데스크톱은 화면 맨 아래에 붙는다
          className="bg-card border-ink-2/15 desktop:bottom-0 fixed inset-x-0 bottom-[calc(var(--tabbar-h)+var(--tabbar-safe-bottom))] z-20 border-t-(length:--hairline)"
        >
          <div className="desktop:max-w-150 two-col:max-w-(--page-max) two-col:min-h-19 two-col:items-center two-col:px-(--page-gutter) two-col:wide:pl-[calc(var(--page-gutter)+252px)] two-col:pt-0 mx-auto flex min-h-21 items-start gap-2.5 px-4 pt-3">
            {barChip ? (
              <>
                {/* 휴대폰: 저장 바 자리에 진행 부품 · PC 2단: 결과 열에 있으므로 바에는 글자만 */}
                <span className="one-col:flex hidden min-w-0 flex-1 pt-0.5">
                  {barChip}
                </span>
                <span className="text-16 two-col:block hidden min-w-0 flex-1 font-bold">
                  {text}
                </span>
              </>
            ) : (
              <span
                role="status"
                className="text-15 two-col:text-16 two-col:pt-0 min-w-0 flex-1 pt-1.5 leading-snug font-bold"
              >
                {text}
              </span>
            )}
            {/* 되돌리기는 PC 만 (시안 13절) */}
            <button
              type="button"
              onClick={revert}
              disabled={!canRevert}
              className="bg-fill/14 text-ink text-16 fh-48 two-col:inline-flex hidden flex-none cursor-pointer items-center rounded-full px-5.5 font-bold disabled:cursor-default disabled:opacity-45"
            >
              되돌리기
            </button>
            <button
              type="button"
              onClick={() => void save()}
              disabled={!canSave}
              className="bg-brand-ink text-card text-17 fh-52 two-col:fh-48 two-col:min-w-37.5 min-w-28 flex-none cursor-pointer rounded-full px-6 font-bold disabled:cursor-default disabled:opacity-45"
            >
              {registering ? "농장 등록" : "저장"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
