"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import {
  buildCropSave,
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
import type { CropFarmView, CropSettingsView } from "@/services/crop-view";

import { refreshFarmContext } from "../../shell/farm-context-store";
import { useSettingsCalcRefresh } from "../../shell/pending-poll";
import { showToast } from "../../ui/Toast";
import { GuestCard } from "../GuestCard";
import { OptionRow, PickerSheet } from "../settings/PickerSheet";
import { StartSheet } from "./StartSheet";
import { WaterCalendar } from "./WaterCalendar";

const LINK =
  "text-16 text-brand-ink fh-44 flex cursor-pointer items-center self-start font-bold";
const CHIP =
  "fz-cap text-12 rounded-full px-2 py-0.5 font-bold whitespace-nowrap";

/** 작물 설정 화면의 갈래: 미등록 · 작물 공통 · 작물 농장(또는 잠긴 미리보기). */
export function CropSettingsScreen({ view }: { view: CropSettingsView }) {
  if (view.kind === "farm") return <CropForm view={view} />;
  return (
    <Frame>
      {view.kind === "unregistered" ? (
        <div className="rounded-card bg-card flex flex-col gap-3 p-5">
          <p className="text-17 m-0 font-bold">내 농장을 먼저 등록해 주세요</p>
          <Link
            href="/farm/settings?from=%2Ffarm%2Fcrop"
            className="bg-brand-ink text-card text-17 fh-52 flex items-center justify-center rounded-full font-bold"
          >
            농장 등록하기
          </Link>
        </div>
      ) : (
        <>
          {view.lock && (
            <GuestCard
              consent={view.lock === "consent"}
              note={view.guestNote ?? null}
              next="/farm/crop"
            />
          )}
          <p className="rounded-card bg-card text-17 m-0 p-5">
            작물 공통 농장은 작기 없이 1년 내내 계산해요
          </p>
        </>
      )}
    </Frame>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="desktop:max-w-150 mx-auto flex w-full flex-col gap-3">
      <h1 className="text-24 m-0 pt-1 font-bold">작물 설정</h1>
      {children}
    </div>
  );
}

function CropForm({ view }: { view: CropFarmView }) {
  const router = useRouter();
  const locked = view.lock !== null;
  const { season, kcSets, saved, current } = view;
  const defaultSet = kcSets.find((k) => k.isDefault) ?? kcSets[0];
  const setOf = (id: string | null) =>
    kcSets.find((k) => k.kcSetId === id) ?? defaultSet;

  const savedDays = saved.stageDays ?? season.days;
  const [kcId, setKcId] = useState(setOf(saved.kcSetId).kcSetId);
  const [days, setDays] = useState<StageDays>(savedDays);
  const [start, setStart] = useState<StartChoice | null>(null);
  const [sheet, setSheet] = useState<
    { kind: "start"; scope: StartChoice["scope"] } | { kind: "kc" } | null
  >(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useSettingsCalcRefresh(view.calcPhase, view.curve !== null);

  const picked = setOf(kcId);
  const input: CropInput = {
    kcSetId: picked.isDefault ? null : picked.kcSetId,
    stageDays: sameDays(days, season.days) ? null : days,
    start,
  };
  const base = current?.start ?? view.today;
  const save = buildCropSave(saved, input, base);
  const dirty = save.farm !== null || save.thisYear !== null;
  const graphDirty =
    picked.kcSetId !== setOf(saved.kcSetId).kcSetId ||
    !sameDays(days, savedDays);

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

  const yearly = start?.scope === "yearly" ? start.mmdd : saved.yearlyMmdd;
  const headline = startHeadline(season.startEvent, nextStart);
  const source = start
    ? start.scope === "this"
      ? "this_year"
      : "yearly"
    : (current?.source ?? "default");
  const dates = seasonDates(nextStart, days);

  const submit = async () => {
    if (locked || !dirty || saving) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/auth/farm/crop", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(input),
      });
      if (res.status === 204) {
        showToast("저장했어요");
        refreshFarmContext(); // 화면 위 "내 농장" 값을 다시 읽는다 (이슈 #220)
        // 저장 뒤 이 화면에 남아 저장된 값을 다시 읽는다 (11/30 시연 버그: 물 화면으로 넘어가던 것).
        // 시작일 고르기는 저장된 값이 되었으니 비운다. `saving` 도 풀어야 한다 — 화면 상태가 남아 있으면
        // (cacheComponents) 다시 왔을 때 저장 단추가 눌리지 않았다.
        setStart(null);
        setSaving(false);
        router.refresh();
        return;
      }
      const body = (await res.json().catch(() => null)) as {
        savedOther?: boolean;
        startError?: string;
      } | null;
      if (body?.startError) {
        setError(
          `${body.savedOther ? "다른 설정은 저장했어요. " : ""}올해 시작일은 바꾸지 못했어요: ${body.startError}`,
        );
        // 앞의 저장이 남았으면 저장된 값을 다시 읽는다
        if (body.savedOther) {
          refreshFarmContext();
          router.refresh();
        }
      } else {
        setError(SAVE_FAILED_TEXT);
      }
    } catch {
      setError(SAVE_FAILED_TEXT);
    }
    setSaving(false);
  };

  return (
    <Frame>
      {locked && (
        <GuestCard
          consent={view.lock === "consent"}
          note={view.guestNote}
          next="/farm/crop"
        />
      )}
      <div className="flex flex-col px-1">
        <span className="text-19 font-bold">
          {season.name}
          {locked ? ` · ${view.stationLabel} 기본값` : " · 내 농장"}
        </span>
        {locked ? (
          <span className="text-15 text-ink-2/70">
            작목·작형은 농장 설정에서 바꿔요 ›
          </span>
        ) : (
          <Link href="/farm/settings?from=%2Ffarm%2Fcrop" className={LINK}>
            작목·작형은 농장 설정에서 바꿔요 ›
          </Link>
        )}
      </div>

      <fieldset
        disabled={locked}
        className={`m-0 flex min-w-0 flex-col gap-3 border-0 p-0 ${locked ? "opacity-55" : ""}`}
      >
        <section
          aria-label="올해 작기"
          className="rounded-card bg-card flex flex-col gap-3 p-5"
        >
          <div className="flex items-center gap-2">
            <h2 className="text-16 m-0 flex-1 font-bold">올해 작기</h2>
            {start && (
              <span className={`${CHIP} bg-lime/30 text-brand-ink`}>
                아직 저장 전
              </span>
            )}
          </div>
          {current ? (
            <>
              <button
                type="button"
                onClick={() => setSheet({ kind: "start", scope: "this" })}
                className="rounded-box bg-tile flex min-h-18 w-full cursor-pointer items-center gap-2 px-4 py-2.5 text-left disabled:cursor-default"
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <span
                    data-testid="start-headline"
                    className="text-28 leading-tight font-bold"
                  >
                    {headline.title}
                  </span>
                  <span className="text-14 text-ink-2/80">
                    {headline.subPrefix}
                    {startSubline(source, yearly)}
                  </span>
                </span>
                <span className="text-16 text-brand-ink flex-none font-bold">
                  바꾸기
                </span>
              </button>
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
              <button
                type="button"
                onClick={() => setSheet({ kind: "start", scope: "this" })}
                className={LINK}
              >
                올해 실제 {season.startEvent}로 바꾸기 ›
              </button>
            </>
          ) : (
            <p className="text-16 text-ink-2/85 m-0">
              지금 작기 정보가 아직 없어요. 잠시 뒤 다시 확인해 주세요.
            </p>
          )}
        </section>

        <section
          aria-label="물 소비 달력"
          className="rounded-card bg-card flex flex-col gap-3 p-5"
        >
          <div>
            <h2 className="text-17 m-0 font-bold">물 소비 달력</h2>
            <p className="text-14 text-ink-2/80 m-0">
              물 계수가 클수록 같은 날씨에 물을 많이 써요
            </p>
          </div>
          <WaterCalendar
            view={view}
            shown={curve}
            savedSet={savedSet}
            faded={graphDirty}
          />

          <ul className="m-0 list-none p-0">
            {STAGE_FAO.map((fao, i) => (
              <li
                key={fao}
                className="border-ink-2/15 flex min-h-18 items-center gap-2 border-t-(length:--hairline) py-2"
              >
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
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
                </span>
                {season.stageEditable ? (
                  <span className="flex flex-none items-center gap-1.5">
                    <Step
                      label={`${season.stageLabels[i] ?? fao} 하루 줄이기`}
                      sign="−"
                      disabled={!canStep(days, i, -1)}
                      onClick={() => setDays((d) => stepDays(d, i, -1))}
                    />
                    <b className="text-18 min-w-13 text-center tabular-nums">
                      {days[i]}일
                    </b>
                    <Step
                      label={`${season.stageLabels[i] ?? fao} 하루 늘리기`}
                      sign="+"
                      disabled={!canStep(days, i, 1)}
                      onClick={() => setDays((d) => stepDays(d, i, 1))}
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

          <div className="border-ink-2/15 flex flex-col gap-1.5 border-t-(length:--hairline) pt-2">
            <div className="flex min-h-11 items-center gap-2">
              <h2 className="text-17 m-0 flex-1 font-bold">재배 방식</h2>
              {kcSets.length > 1 && (
                <button
                  type="button"
                  onClick={() => setSheet({ kind: "kc" })}
                  className="text-16 text-brand-ink fh-44 cursor-pointer font-bold"
                >
                  바꾸기
                </button>
              )}
            </div>
            <button
              type="button"
              data-testid="kc-box"
              disabled={kcSets.length <= 1}
              onClick={() => setSheet({ kind: "kc" })}
              className="bg-tile flex w-full cursor-pointer flex-col items-start gap-0.5 rounded-[14px] px-3.5 py-3 text-left disabled:cursor-default"
            >
              <span className="flex flex-wrap items-center gap-1.5">
                <b className="text-16">
                  {picked.name}
                  {picked.isDefault && kcSets.length > 1 ? " (기본)" : ""}
                </b>
                {!picked.isDefault && (
                  <span className={`${CHIP} bg-lime/30 text-brand-ink`}>
                    바꿈
                  </span>
                )}
              </span>
              <span className="text-14 text-ink-2/80 leading-snug">
                {kcSetNote(picked.kcSetId, picked.note)}
                {kcSets.length > 1 && " · 대부분 기본값 그대로 써요"}
              </span>
            </button>
          </div>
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
          <button
            type="button"
            onClick={() => void submit()}
            disabled={!dirty || saving}
            className="bg-brand-ink text-card text-18 fh-56 w-full cursor-pointer rounded-full font-bold disabled:cursor-default disabled:opacity-45"
          >
            저장
          </button>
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

      {sheet?.kind === "start" && (
        <StartSheet
          cropName={season.name}
          startEvent={season.startEvent}
          yearlyMmdd={saved.yearlyMmdd}
          initial={{
            month: Number(nextStart.slice(5, 7)),
            scope: sheet.scope,
          }}
          onPick={(choice) => {
            setStart(choice);
            setError(null);
            setSheet(null);
          }}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet?.kind === "kc" && (
        <PickerSheet title="재배 방식" onClose={() => setSheet(null)}>
          <p className="text-14 text-ink-2/85 m-0 mb-1 leading-snug">
            대부분 기본값 그대로 써요. 바꾸면 물 소비 달력이 다시 그려져요
          </p>
          <ul className="m-0 list-none p-0">
            {kcSets.map((k) => (
              <OptionRow
                key={k.kcSetId}
                label={k.isDefault ? `${k.name} (기본)` : k.name}
                note={kcSetNote(k.kcSetId, k.note)}
                selected={picked.kcSetId === k.kcSetId}
                onClick={() => {
                  setKcId(k.kcSetId);
                  setError(null);
                  setSheet(null);
                }}
              />
            ))}
          </ul>
        </PickerSheet>
      )}
    </Frame>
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
