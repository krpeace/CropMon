"use client";

import {
  type Ref,
  useEffect,
  useImperativeHandle,
  useMemo,
  useState,
} from "react";

import {
  canStep,
  type CropInput,
  kcSetNote,
  logsOutside,
  SAVE_FAILED_TEXT,
  sameDays,
  seasonDates,
  seasonLine,
  STAGE_FAO,
  type StageDays,
  type StartChoice,
  startHeadline,
  startInYearOf,
  startSubline,
  stepDays,
  totalDays,
} from "@/domain/crop-settings";
import { monthDay } from "@/domain/datetime";
import type { KcCurve } from "@/domain/kc-curve";
import { changeChips, previewCurve } from "@/domain/kc-preview";
import { cropItems } from "@/domain/my-farm-settings";
import { topicParticle } from "@/domain/selection";
import { initialStage } from "@/domain/stage-guide";
import type { CropFarmView, CropSettingsView } from "@/services/crop-view";

import { refreshFarmContext } from "../../shell/farm-context-store";
import { InfoTip } from "../../ui/InfoTip";
import { CardHead } from "../CardHead";
import type { PanelHandle } from "../settings/FieldPanel";
import { GuestCard } from "../GuestCard";
import { Chooser } from "../inline-open";
import { useTwoColumn } from "../two-column";
import { StageCard, StageLine } from "./StageGuide";
import { StartField } from "./StartField";
import { StartPicker } from "./StartSheet";
import {
  peakCorrection,
  PreviewChip,
  WaterCalendar,
  WaterCalendarNotes,
} from "./WaterCalendar";

const CHIP =
  "fz-cap text-12 rounded-full px-2 py-0.5 font-bold whitespace-nowrap";
const NOTE = "rounded-card bg-card text-17 m-0 p-5";

const SETTINGS = "/farm/settings?tab=season";

/**
 * 「내 농장 설정」의 **올해 작기** 칸 (이슈 #219 · #235, 결정 0079 · 0083): 작물 공통 · 작물 농장(또는 잠긴 미리보기).
 * 작목 · 작형을 바꾼 채(저장 전)면 `lockedNote` 한 줄만 보인다. 미등록은 이 칸이 없다(탭 없이 밭 · 흙만).
 */
export function SeasonPanel({
  view,
  lockedNote,
  onReport,
  handleRef,
}: {
  view: CropSettingsView;
  lockedNote: string | null;
  onReport: (items: string[]) => void;
  handleRef: Ref<PanelHandle>;
}) {
  // PC 2단에서 카드가 하나뿐인 때도 왼쪽 칸 너비를 지킨다
  const narrow = "two-col:max-w-125";
  if (lockedNote) return <p className={`${NOTE} ${narrow}`}>{lockedNote}</p>;
  if (view.kind === "farm") {
    return <CropForm view={view} onReport={onReport} handleRef={handleRef} />;
  }
  return (
    <div className={`flex flex-col gap-3 ${narrow}`}>
      {view.kind === "common" && view.lock && (
        // PC 2단은 윗줄 위의 권하기 카드 한 장만 (#252)
        <div className="two-col:hidden">
          <GuestCard
            consent={view.lock === "consent"}
            note={view.guestNote ?? null}
            next={SETTINGS}
          />
        </div>
      )}
      <p className={NOTE}>
        {view.kind === "common"
          ? "작물 공통 농장은 작기 없이 1년 내내 계산해요"
          : "내 농장을 먼저 등록해 주세요"}
      </p>
    </div>
  );
}

function CropForm({
  view,
  onReport,
  handleRef,
}: {
  view: CropFarmView;
  onReport: (items: string[]) => void;
  handleRef: Ref<PanelHandle>;
}) {
  const locked = view.lock !== null;
  const twoCol = useTwoColumn();
  const { season, kcSets, saved, current } = view;
  const defaultSet = kcSets.find((k) => k.isDefault) ?? kcSets[0];
  const setOf = (id: string | null) =>
    kcSets.find((k) => k.kcSetId === id) ?? defaultSet;

  const savedDays = saved.stageDays ?? season.days;
  const [kcId, setKcId] = useState(setOf(saved.kcSetId).kcSetId);
  const [days, setDays] = useState<StageDays>(savedDays);
  const [start, setStart] = useState<StartChoice | null>(null);
  const [error, setError] = useState<string | null>(null);

  const picked = setOf(kcId);
  const input = useMemo<CropInput>(
    () => ({
      kcSetId: picked.isDefault ? null : picked.kcSetId,
      stageDays: sameDays(days, season.days) ? null : days,
      start,
    }),
    [picked, days, start, season.days],
  );
  const base = current?.start ?? view.today;
  // 방금 일수를 바꾼 단계 (그래프 띠가 한 번 반짝, #237)
  const [flashStage, setFlashStage] = useState<number | null>(null);
  const itemsKey = locked
    ? ""
    : cropItems({
        start: start !== null,
        days: !sameDays(days, savedDays),
        kc: picked.kcSetId !== setOf(saved.kcSetId).kcSetId,
      }).join("|");
  useEffect(() => {
    onReport(itemsKey ? itemsKey.split("|") : []);
  }, [itemsKey, onReport]);

  // 저장하면 될 작기(날짜 더하기만). 바꾼 것이 없으면 DB 의 지금 작기 줄 그대로
  const nextStart = start ? startInYearOf(start.mmdd, base) : base;
  const preview = start !== null || !sameDays(days, savedDays);
  const nextWindow = {
    start: nextStart,
    end: !preview && current ? current.end : seasonDates(nextStart, days).end,
  };
  const line = current ? seasonLine(nextWindow, view.today) : null;
  const dropped =
    current && preview
      ? logsOutside(view.irrigationDates, current, nextWindow)
      : 0;

  // 그래프는 **저장된** 설정으로 그린다: DB 꼭짓점이 있으면 그것, 없으면 저장된 재배 방식 표값
  const savedSet = setOf(saved.kcSetId);
  const table = (): KcCurve => {
    const d = seasonDates(base, savedDays);
    return {
      ini: savedSet.ini,
      mid: savedSet.mid,
      end: savedSet.end,
      dates: {
        start: base,
        dev: d.stageStarts[1],
        mid: d.stageStarts[2],
        late: d.stageStarts[3],
        end: d.end,
      },
    };
  };
  const curve: KcCurve = view.curve ?? table();

  // 고른 단계 (#254): 처음은 오늘이 속한 단계, 작기 밖이면 중기. 그래프 단추 · ‹ › · 아래 「단계 일수」 줄이 같이 고른다
  const [stage, setStage] = useState(() =>
    initialStage(view.today, curve.dates),
  );

  // 저장 전 미리보기 (#237): 같은 꼭짓점을 새 날짜 경계에. 재배 방식을 바꿨으면 그 방식의 표값. 물 계수 값은 만들지 않는다
  const kcChanged = picked.kcSetId !== savedSet.kcSetId;
  const datesChanged = start !== null || !sameDays(days, savedDays);
  const isPreview = !locked && (kcChanged || datesChanged);
  const shownCurve = previewCurve({
    saved: curve,
    kc: kcChanged ? picked : null,
    start: datesChanged ? nextStart : null,
    days: datesChanged ? days : null,
  });
  const ghost = isPreview ? curve : null;
  const chips = isPreview
    ? changeChips({
        savedStart: base,
        start: nextStart,
        savedDays,
        days,
        stageNames: STAGE_FAO.map((fao, i) => season.stageLabels[i] ?? fao),
        kcName: kcChanged ? picked.name : null,
      })
    : [];
  const kcNote = kcChanged
    ? `미리보기는 표준값으로 먼저 그려요. 저장하면 ${view.stationLabel} 날씨로 다시 계산해요`
    : null;
  const graphProps = {
    view,
    shown: shownCurve,
    savedSet,
    ghost,
    preview: isPreview,
    flashStage,
    stage,
    onStage: setStage,
  };
  const stageProps = {
    curve: shownCurve,
    labels: season.stageLabels,
    stage,
  };
  const notesProps = { view, savedSet, preview: isPreview, chips, kcNote };

  const yearly = start?.scope === "yearly" ? start.mmdd : saved.yearlyMmdd;
  const headline = startHeadline(season.startEvent, nextStart);
  const source = start
    ? start.scope === "this"
      ? "this_year"
      : "yearly"
    : (current?.source ?? "default");
  const dates = seasonDates(nextStart, days);
  const savedYearly = saved.yearlyMmdd
    ? monthDay(`2000-${saved.yearlyMmdd}`)
    : null;
  const startIntro = `${season.name}${topicParticle(season.name)} ${season.startEvent}부터 작기를 세요${savedYearly ? ` · 매년 기본 ${savedYearly}` : ""}`;
  const kcLabel = (k: (typeof kcSets)[number]) =>
    k.isDefault && kcSets.length > 1 ? `${k.name} (기본)` : k.name;

  // 저장 바가 부른다 (이슈 #235). 화면을 다시 읽는 것(router.refresh)은 저장 바가 한 번에 한다.
  useImperativeHandle(
    handleRef,
    () => ({
      submit: async () => {
        setError(null);
        try {
          const res = await fetch("/auth/farm/crop", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(input),
          });
          if (res.status === 204) {
            refreshFarmContext(); // 화면 위 "내 농장" 값을 다시 읽는다 (이슈 #220)
            // 시작일 고르기는 저장된 값이 되었으니 비운다 (11/30 시연 버그: 저장 뒤 이 화면에 남는다)
            setStart(null);
            return "ok";
          }
          const body = (await res.json().catch(() => null)) as {
            savedOther?: boolean;
            startError?: string;
          } | null;
          if (body?.startError) {
            setError(
              `${body.savedOther ? "다른 설정은 저장했어요. " : ""}올해 시작일은 바꾸지 못했어요: ${body.startError}`,
            );
            if (body.savedOther) refreshFarmContext();
          } else {
            setError(SAVE_FAILED_TEXT);
          }
        } catch {
          setError(SAVE_FAILED_TEXT);
        }
        return "failed";
      },
      revert: () => {
        setKcId(setOf(saved.kcSetId).kcSetId);
        setDays(savedDays);
        setStart(null);
        setError(null);
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setOf 는 kcSets 로 정해진다
    [input, saved, savedDays, kcSets],
  );

  const graphHead = (
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="text-17 m-0 flex-1 font-bold">물 소비 달력</h2>
      {twoCol && isPreview && <PreviewChip />}
      <span className="text-14 text-ink-2/80">
        {season.name}
        {locked ? ` · ${view.stationLabel} 기본값` : " · 내 농장"}
      </span>
    </div>
  );
  return (
    // PC 2단에서는 이 칸이 격자의 아랫줄이다: 올해 작기 | 물 소비 달력, 위 끝을 맞추고 달력만 따라온다 (#252)
    <div className="two-col:grid two-col:grid-cols-[500px_minmax(0,1fr)] two-col:items-start two-col:gap-x-7 flex flex-col gap-3">
      {locked && (
        // PC 2단은 윗줄 위의 권하기 카드 한 장만
        <div className="two-col:hidden">
          <GuestCard
            consent={view.lock === "consent"}
            note={view.guestNote}
            next={SETTINGS}
          />
        </div>
      )}
      {!twoCol && (
        // 휴대폰: 탭 아래에 붙어 있는 작은 물 소비 달력 (시안 13절 「결과 고정」). 2단 화면의 첫 그림에서는 CSS 가 숨긴다
        <section
          aria-label="물 소비 달력"
          data-reveal-top
          className={`rounded-card bg-card max-desktop:sticky max-desktop:top-13 two-col:hidden z-10 flex flex-col gap-1.5 px-3.5 py-3 shadow-[0_6px_16px_-12px_rgb(0_0_0/0.4)] ${locked ? "opacity-55" : ""}`}
        >
          {graphHead}
          <WaterCalendar {...graphProps} compact />
          <StageLine {...stageProps} />
        </section>
      )}

      <div className="two-col:col-start-1 two-col:row-start-1 flex min-w-0 flex-col gap-3">
        <fieldset
          disabled={locked}
          className={`m-0 flex min-w-0 flex-col border-0 p-0 ${locked ? "opacity-55" : ""}`}
        >
          <section
            aria-label="올해 작기"
            className="rounded-card bg-card flex flex-col gap-3 p-5"
          >
            <CardHead
              title="올해 작기"
              unsaved={itemsKey !== ""}
              aside={<InfoTip k="season" />}
            />
            {current ? (
              <>
                <StartField
                  title={headline.title}
                  sub={`${headline.subPrefix}${startSubline(source, yearly)}`}
                  intro={startIntro}
                >
                  <StartPicker
                    yearlyMmdd={saved.yearlyMmdd}
                    initial={{
                      month: Number(nextStart.slice(5, 7)),
                      day: Number(nextStart.slice(8, 10)),
                      scope: start?.scope ?? "this",
                    }}
                    yearOf={base}
                    mode="live"
                    onPick={(choice) => {
                      setStart(choice);
                      setError(null);
                    }}
                  />
                </StartField>
                {line && (
                  <div
                    data-testid="season-line"
                    className="rounded-box bg-tile flex flex-col items-start gap-1 px-3.5 py-3"
                  >
                    <span className="text-14 text-ink-2/80 font-bold">
                      {preview ? "저장하면 이렇게 돼요" : "지금 작기"}
                    </span>
                    <span className={`${CHIP} bg-emerald/15 text-brand-ink`}>
                      {line.badge}
                    </span>
                    <span className="text-16">{line.text}</span>
                  </div>
                )}
              </>
            ) : (
              <p className="text-16 text-ink-2/85 m-0">
                지금 작기 정보가 아직 없어요. 잠시 뒤 다시 확인해 주세요.
              </p>
            )}

            <div className="pt-1">
              <h3 className="text-17 m-0 font-bold">단계 일수</h3>
              <p className="text-14 text-ink-2/80 m-0">
                물 계수가 클수록 같은 날씨에 물을 많이 써요
              </p>
            </div>

            <ul className="m-0 list-none p-0">
              {STAGE_FAO.map((fao, i) => (
                <li
                  key={fao}
                  className="border-ink-2/15 flex min-h-18 items-center gap-2 border-t-(length:--hairline) py-2"
                >
                  {/* 줄의 이름 자리를 누르면 물 소비 달력의 그 단계를 고른다 (#254) */}
                  <button
                    type="button"
                    aria-label={`${season.stageLabels[i] ?? fao} 단계 보기`}
                    aria-pressed={stage === i}
                    onClick={() => setStage(i)}
                    className={`-ml-2.5 flex min-h-14 min-w-0 flex-1 cursor-pointer flex-col justify-center gap-0.5 rounded-[12px] px-2.5 py-1 text-left disabled:cursor-default ${
                      stage === i ? "bg-lime/15" : ""
                    }`}
                  >
                    <span className="flex flex-wrap items-center gap-1.5">
                      <b className="text-17">{season.stageLabels[i] ?? fao}</b>
                      <span className={`${CHIP} bg-fill/14 text-gray-ink`}>
                        {fao}
                      </span>
                      {days[i] !== season.days[i] && (
                        <span className={`${CHIP} bg-lime/30 text-brand-ink`}>
                          바꿈
                        </span>
                      )}
                    </span>
                    <span className="text-14 text-ink-2/80">
                      {monthDay(dates.stageStarts[i])}부터
                    </span>
                  </button>
                  {season.stageEditable ? (
                    <span className="flex flex-none items-center gap-1.5">
                      <Step
                        label={`${season.stageLabels[i] ?? fao} 하루 줄이기`}
                        sign="−"
                        disabled={!canStep(days, i, -1)}
                        onClick={() => {
                          setDays((d) => stepDays(d, i, -1));
                          setFlashStage(i);
                          setStage(i);
                        }}
                      />
                      <b className="text-18 min-w-13 text-center tabular-nums">
                        {days[i]}일
                      </b>
                      <Step
                        label={`${season.stageLabels[i] ?? fao} 하루 늘리기`}
                        sign="+"
                        disabled={!canStep(days, i, 1)}
                        onClick={() => {
                          setDays((d) => stepDays(d, i, 1));
                          setFlashStage(i);
                          setStage(i);
                        }}
                      />
                    </span>
                  ) : (
                    <span className="text-17 text-gray-ink flex-none tabular-nums">
                      {days[i]}일
                    </span>
                  )}
                </li>
              ))}
            </ul>
            {!season.stageEditable && (
              <p className="text-14 text-ink-2/80 m-0">
                배추 단계 일수는 실측으로 다듬는 중이에요
              </p>
            )}
            <div className="border-ink-2/15 flex min-h-13 flex-wrap items-center gap-2 border-t-(length:--hairline) pt-2">
              <b className="text-16 flex-1">
                작기 끝 {monthDay(dates.end)} · 모두 {totalDays(days)}일
              </b>
              {season.stageEditable && (
                <button
                  type="button"
                  disabled={sameDays(days, season.days)}
                  onClick={() => setDays(season.days)}
                  className="text-16 text-brand-ink fh-44 cursor-pointer font-bold disabled:cursor-default disabled:opacity-45"
                >
                  기본값으로
                </button>
              )}
            </div>

            <div
              data-testid="kc-row"
              className="border-ink-2/15 flex flex-col gap-1.5 border-t-(length:--hairline) pt-2"
            >
              <div className="flex min-h-11 flex-wrap items-center gap-2">
                <h3 className="text-17 m-0 font-bold">재배 방식</h3>
                {!picked.isDefault ? (
                  <span className={`${CHIP} bg-lime/30 text-brand-ink`}>
                    바꿈
                  </span>
                ) : (
                  kcSets.length > 1 && (
                    <span className="text-14 text-ink-2/80">
                      대부분 기본값 그대로 써요
                    </span>
                  )
                )}
              </div>
              {kcSets.length > 1 ? (
                <Chooser
                  name="재배 방식"
                  testId="kc-box"
                  value={kcLabel(picked)}
                  guide="바꾸면 물 소비 달력이 다시 그려져요"
                  options={kcSets.map((k) => ({
                    key: k.kcSetId,
                    label: kcLabel(k),
                    note: kcSetNote(k.kcSetId, k.note),
                    selected: picked.kcSetId === k.kcSetId,
                  }))}
                  onPick={(id) => {
                    setKcId(id);
                    setError(null);
                  }}
                />
              ) : (
                // 방식이 하나뿐인 작물: 고를 것이 없어 눌리지 않는 글 칸
                <button
                  type="button"
                  data-testid="kc-box"
                  disabled
                  className="bg-tile flex w-full flex-col items-start gap-0.5 rounded-[14px] px-3.5 py-3 text-left"
                >
                  <b className="text-16">{picked.name}</b>
                  <span className="text-14 text-ink-2/80 leading-snug">
                    {kcSetNote(picked.kcSetId, picked.note)}
                  </span>
                </button>
              )}
            </div>
            {!twoCol && (
              <div className="border-ink-2/15 two-col:hidden border-t-(length:--hairline) pt-3">
                <WaterCalendarNotes {...notesProps} />
              </div>
            )}
          </section>
        </fieldset>

        {!locked && (
          <>
            {dropped > 0 && (
              <div className="rounded-box bg-warn/10 flex flex-col gap-0.5 px-3.5 py-3">
                <b className="text-17">
                  작기 밖이 되는 관수 기록 {dropped}건은 계산에서 빠져요
                </b>
                <span className="text-14 text-ink-2/85">
                  기록은 지우지 않아요. 시작일을 되돌리면 다시 계산에 들어가요.
                </span>
              </div>
            )}
            <p role="alert" className="text-15 text-warn m-0 px-1 empty:hidden">
              {error}
            </p>
          </>
        )}

        <div className="flex flex-col gap-1.5">
          <span className="text-14 text-ink-2/80 px-1 font-bold">
            더 맞출 수 있는 값
          </span>
          <div className="rounded-box bg-card flex min-h-13 items-center gap-2 px-4">
            <span className="text-17 text-gray-ink flex-1">기준 온도</span>
            <span className={`${CHIP} bg-fill/14 text-gray-ink`}>준비 중</span>
          </div>
        </div>
      </div>

      {twoCol && (
        // PC: 물 소비 달력 전체 (그래프 · 가장 많이 쓰는 때 · 범례 · 말풍선 · 출처). 이 카드만 스크롤을 따라온다
        <section
          aria-label="물 소비 달력"
          className={`rounded-card bg-card two-col:col-start-2 two-col:row-start-1 sticky top-(--settings-top) flex min-w-0 flex-col gap-2 px-5 py-3.5 ${locked ? "opacity-55" : ""}`}
        >
          {graphHead}
          <WaterCalendar {...graphProps} fit chip={false} />
          <StageCard
            {...stageProps}
            onSelect={setStage}
            correction={peakCorrection(view, savedSet, isPreview && kcChanged)}
          />
          <WaterCalendarNotes {...notesProps} dense />
        </section>
      )}
    </div>
  );
}

function Step({
  label,
  sign,
  disabled,
  onClick,
}: {
  label: string;
  sign: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="bg-fill/12 text-22 flex size-11 cursor-pointer items-center justify-center rounded-full font-bold disabled:cursor-default disabled:opacity-35"
    >
      {sign}
    </button>
  );
}
