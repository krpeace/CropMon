"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { Selection } from "@/domain/selection";
import { withWaterQuery, type WaterQuery } from "@/domain/water-outlook";
import type { FarmWaterPayload } from "@/services/farm-water";

import { MetaBox } from "../shell/MetaBox";
import { PageHead } from "../shell/PageHead";
import { setFarmDot } from "../shell/farm-dot-store";
import { Grid } from "../ui/Grid";
import { ConsumptionCardView } from "./ConsumptionCardView";
import { DayNav } from "./DayNav";
import { OffseasonCard, StartChangedCard, StatusLine } from "./FarmStateCards";
import { NowCard } from "./NowCard";
import { OutlookCard } from "./OutlookCard";
import { SeasonCard } from "./SeasonCard";
import { SoilBubble } from "./SoilBubble";
import { StartConfirmLine } from "./StartConfirmLine";

/** 계산 반영 중일 때만: 30초마다, 최대 5분(10번). 탭으로 돌아오면 한 번 더 (이슈 #221 승인 8). */
const POLL_MS = 30_000;
const POLL_MAX = 10;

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
  const pending = load.status === "ready" && load.payload.pending;
  useEffect(() => {
    if (!pending) return;
    let count = 0;
    const timer = setInterval(() => {
      count += 1;
      if (count >= POLL_MAX) clearInterval(timer);
      void read();
    }, POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") void read();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [pending, read]);

  return { load, read };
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
  const { load, read } = useFarmWater(query);
  const dot = load.status === "ready" ? load.payload.dot : null;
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
    />
  );
}

function FarmWaterBody({
  payload,
  selection,
  onSaved,
}: {
  payload: FarmWaterPayload;
  selection: Selection;
  onSaved: () => Promise<void>;
}) {
  const { view, offseason, startChanged, confirm, card, reviewNote } = payload;
  const base = withWaterQuery(selection, {});
  const lookingBack = offseason === null && reviewNote !== null;
  const crop = selection.crop;
  const waiting = offseason !== null || startChanged !== null;

  return (
    <>
      <PageHead page="water" meta={view.meta} />
      {view.day && <DayNav day={view.day} base={base} selection={selection} />}
      {payload.note && (
        <StatusLine text={payload.note} spinning={payload.pending} />
      )}
      {lookingBack && <StatusLine text={reviewNote} />}

      <Grid min="wide">
        <div className="flex flex-col gap-3">
          {confirm && <StartConfirmLine confirm={confirm} onSaved={onSaved} />}
          {startChanged ? (
            <StartChangedCard {...startChanged} />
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
