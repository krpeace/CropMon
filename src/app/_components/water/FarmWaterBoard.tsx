"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { Selection } from "@/domain/selection";
import { withWaterQuery, type WaterQuery } from "@/domain/water-outlook";
import type { FarmWaterPayload } from "@/services/farm-water";

import { MetaBox } from "../shell/MetaBox";
import { PageHead } from "../shell/PageHead";
import { setFarmDot } from "../shell/farm-dot-store";
import { useCalcDoneToast, usePendingPoll } from "../shell/pending-poll";
import { ProgressChip, useShownPhase } from "../ui/ProgressChip";
import { Grid } from "../ui/Grid";
import { ConsumptionCardView } from "./ConsumptionCardView";
import { DayNav } from "./DayNav";
import { OffseasonCard, StartChangedCard, StatusLine } from "./FarmStateCards";
import { NowCard } from "./NowCard";
import { OutlookCard } from "./OutlookCard";
import { SeasonCard } from "./SeasonCard";
import { SoilBubble } from "./SoilBubble";
import { StartConfirmLine } from "./StartConfirmLine";

const FAILED_NOTE =
  "내 농장 값을 불러오지 못했어요. 아래는 같은 지역의 값이에요";

type Load =
  | { status: "loading" | "none" | "error" }
  | { status: "ready"; payload: FarmWaterPayload };

const LOADING: Load = { status: "loading" };

function useFarmWater(query: WaterQuery) {
  const params = new URLSearchParams();
  if (query.date) params.set("d", query.date);
  if (query.run) params.set("run", query.run);
  const url = `/auth/farm/water?${params}`;
  const [result, setResult] = useState<{ url: string; load: Load } | null>(
    null,
  );
  const latest = useRef(0);

  const read = useCallback(() => {
    const mine = ++latest.current;
    return fetch(url, { cache: "no-store" })
      .then(async (res): Promise<Load> => {
        if (!res.ok) return { status: "error" };
        const body = (await res.json()) as { farm: FarmWaterPayload | null };
        return body.farm
          ? { status: "ready", payload: body.farm }
          : { status: "none" };
      })
      .catch((): Load => ({ status: "error" }))
      .then((load) => {
        if (mine !== latest.current) return;
        // 다시 읽기가 실패하면 보고 있던 값을 둔다
        setResult((before) =>
          load.status === "error" &&
          before?.url === url &&
          before.load.status === "ready"
            ? before
            : { url, load },
        );
      });
  }, [url]);

  useEffect(() => {
    void read();
  }, [read]);

  const load = result?.url === url ? result.load : LOADING;
  const stalled = usePendingPoll(
    load.status === "ready" && load.payload.pending,
    read,
  );

  // 화면을 떠나면 읽은 값을 버린다 — 화면 상태가 남아 있어도(cacheComponents) 옛 "반영 중" 값에서 이어 가지 않는다
  useEffect(() => () => setResult(null), []);

  return { load, read, stalled };
}

/** 내 농장 물 화면 본문. 값은 서버(`GET /auth/farm/water`)가 정리해 준 그대로 그린다. */
export function FarmWaterBoard({
  selection,
  query,
  fallback,
}: {
  selection: Selection;
  query: WaterQuery;
  /** 서버가 그린 지역 본문 — 내 농장 값을 못 읽거나 내 농장 보기가 없을 때. */
  fallback: React.ReactNode;
}) {
  const { load, read, stalled } = useFarmWater(query);
  const payload = load.status === "ready" ? load.payload : null;
  useCalcDoneToast(payload?.calcPhase ?? null, payload?.soil.basis === "farm");
  const dot = payload?.dot ?? null;
  useEffect(() => {
    setFarmDot(dot);
    return () => setFarmDot(null);
  }, [dot]);

  if (load.status === "none") return <>{fallback}</>;
  if (load.status === "error") {
    return (
      <>
        <StatusLine text={FAILED_NOTE} />
        {fallback}
      </>
    );
  }
  // 받는 동안은 지역 숫자를 내 농장 것처럼 보이지 않는다
  if (load.status !== "ready") {
    return (
      <>
        <PageHead page="water" meta={null} />
        <StatusLine text="내 농장 값을 불러오는 중" spinning />
      </>
    );
  }
  return (
    <FarmWaterBody
      payload={load.payload}
      selection={selection}
      onSaved={read}
      stalled={stalled}
    />
  );
}

function FarmWaterBody({
  payload,
  selection,
  onSaved,
  stalled,
}: {
  payload: FarmWaterPayload;
  selection: Selection;
  onSaved: () => Promise<void>;
  stalled: boolean;
}) {
  const { view, offseason, startChanged, confirm, card, reviewNote } = payload;
  const base = withWaterQuery(selection, {});
  const lookingBack = offseason === null && reviewNote !== null;
  const crop = selection.crop;
  const waiting = offseason !== null || startChanged !== null;
  // 진행 부품 (#239): 판정 카드의 「계산 반영 중」 배지 자리(시작일 바꾼 직후)에, 그 밖에는 회색 줄 자리에 — 한 화면에 하나
  const shown = useShownPhase(payload.calcPhase);
  const progress = shown && (
    <ProgressChip
      size="s"
      phase={shown}
      times={payload.calcTimes}
      stalled={stalled}
    />
  );

  return (
    <>
      <PageHead page="water" meta={view.meta} />
      {view.day && <DayNav day={view.day} base={base} selection={selection} />}
      {(payload.note || (progress && !startChanged)) && (
        <StatusLine
          text={payload.note ?? ""}
          progress={startChanged ? null : progress}
        />
      )}
      {lookingBack && <StatusLine text={reviewNote} />}

      <Grid min="wide">
        <div className="flex flex-col gap-3">
          {confirm && <StartConfirmLine confirm={confirm} onSaved={onSaved} />}
          {startChanged ? (
            <StartChangedCard {...startChanged} progress={progress} />
          ) : offseason ? (
            <OffseasonCard {...offseason} crop={crop} />
          ) : view.now && view.day ? (
            <NowCard now={view.now} dayLabel={view.day.label} />
          ) : (
            <section
              aria-label="지금 토양 상태"
              className="rounded-card bg-card text-17 p-5"
            >
              <span className="fz-cap bg-dormant-bg text-dormant-fg text-15 mr-2 rounded-full px-3 py-1.25 font-bold">
                자료 없음
              </span>
              {view.problem ?? "이 날의 물수지 자료가 없어요."}
            </section>
          )}
          {card && !waiting && <ConsumptionCardView card={card} />}
          <SoilBubble selection={selection} farmSoil={payload.soil} />
        </div>
        <OutlookCard
          outlook={view.outlook}
          selection={selection}
          emptyText={offseason ? "작기 전이라 전망이 없어요" : undefined}
        />
      </Grid>

      {view.day && view.rawMm != null && view.tawMm != null && (
        <>
          {offseason && reviewNote && <StatusLine text={reviewNote} />}
          <SeasonCard
            season={view.season}
            months={view.months}
            raw={view.rawMm}
            taw={view.tawMm}
            selected={view.day.date}
            crop={crop}
            base={base}
            today={view.day.today}
            span={view.seasonSpan}
          />
        </>
      )}

      <MetaBox meta={view.meta} />
    </>
  );
}
